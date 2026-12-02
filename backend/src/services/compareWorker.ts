import fs from 'fs';
import mongoose from 'mongoose';
import axios from 'axios';
import FormData from 'form-data';
import { CompareJob } from '../models/CompareJob';
import { Analysis } from '../models/Analysis';

const SCORE_WEIGHTS = { ctr: 0.40, engagement: 0.35, conversion: 0.25 } as const;

function compositeScore(scores: { ctrScore: number; engagementScore: number; conversionScore: number }): number {
  return (
    scores.ctrScore * SCORE_WEIGHTS.ctr +
    scores.engagementScore * SCORE_WEIGHTS.engagement +
    scores.conversionScore * SCORE_WEIGHTS.conversion
  );
}

function getBucket(): mongoose.mongo.GridFSBucket {
  const db = mongoose.connection.db;
  if (!db) throw new Error('MongoDB connection is not ready');
  return new mongoose.mongo.GridFSBucket(db, { bucketName: 'compare_uploads' });
}

export async function uploadFileToGridFS(
  filePath: string,
  filename: string,
  contentType: string,
): Promise<mongoose.Types.ObjectId> {
  const bucket = getBucket();
  return new Promise((resolve, reject) => {
    const uploadStream = bucket.openUploadStream(filename, { contentType });
    const readStream = fs.createReadStream(filePath);
    readStream
      .pipe(uploadStream)
      .on('error', (err) => {
        fs.unlink(filePath, () => {});
        reject(err);
      })
      .on('finish', () => {
        fs.unlink(filePath, () => {});
        resolve(uploadStream.id as mongoose.Types.ObjectId);
      });
  });
}

async function deleteFromGridFS(fileId?: mongoose.Types.ObjectId | null): Promise<void> {
  if (!fileId) return;
  try {
    const bucket = getBucket();
    await bucket.delete(new mongoose.Types.ObjectId(fileId));
  } catch (err: any) {
    console.warn(`[compareWorker] Failed to delete GridFS file ${fileId}:`, err?.message || err);
  }
}

let isWorkerRunning = false;

export function triggerCompareWorker(): void {
  if (isWorkerRunning) return;
  void runWorkerLoop();
}

export async function recoverCompareJobs(): Promise<void> {
  try {
    const res = await CompareJob.updateMany(
      { status: 'processing' },
      { $set: { status: 'queued', lockedAt: null } },
    );
    if (res.modifiedCount > 0) {
      console.log(`[compareWorker] Recovered ${res.modifiedCount} interrupted job(s) to queued.`);
    }
    const pending = await CompareJob.countDocuments({ status: 'queued' });
    if (pending > 0) {
      triggerCompareWorker();
    }
  } catch (err: any) {
    console.error('[compareWorker] Job recovery error:', err?.message || err);
  }
}

async function runWorkerLoop(): Promise<void> {
  if (isWorkerRunning) return;
  isWorkerRunning = true;
  console.log('[compareWorker] Worker started.');
  try {
    while (true) {
      const job = await CompareJob.findOneAndUpdate(
        { status: 'queued' },
        { $set: { status: 'processing', lockedAt: new Date() } },
        { sort: { createdAt: 1 }, new: true },
      );
      if (!job) break;
      await processJob(job);
    }
  } finally {
    isWorkerRunning = false;
  }
}

async function processJob(job: InstanceType<typeof CompareJob>): Promise<void> {
  const mlUrl = process.env.ML_SERVICE_URL || 'http://localhost:8000';
  const bucket = getBucket();

  try {
    for (let i = 0; i < job.variants.length; i++) {
      const variant = job.variants[i];
      if (variant.mlResult) continue; // Already processed before a restart

      if (!variant.gridFsId) {
        throw new Error(`Missing stored file for ${variant.originalname}`);
      }

      const fileStart = Date.now();
      console.log(
        `[compareWorker] Job ${job._id} ML request ${i + 1}/${job.variants.length} started: ${variant.originalname} (${variant.size} bytes, ${variant.mimetype})`,
      );

      const downloadStream = bucket.openDownloadStream(new mongoose.Types.ObjectId(variant.gridFsId));
      const fd = new FormData();
      fd.append('file', downloadStream, {
        filename: variant.originalname,
        contentType: variant.mimetype,
        knownLength: variant.size,
      });
      fd.append('platforms', job.platforms.join(','));
      if (job.caption) {
        fd.append('caption', job.caption);
      }

      try {
        const r = await axios.post(`${mlUrl}/predict`, fd, {
          headers: fd.getHeaders(),
          timeout: 120000,
          maxContentLength: Infinity,
          maxBodyLength: Infinity,
        });
        variant.mlResult = r.data;
        job.completedFiles += 1;
        await job.save();
        console.log(
          `[compareWorker] Job ${job._id} ML request ${i + 1}/${job.variants.length} completed in ${Date.now() - fileStart}ms`,
        );
      } finally {
        await deleteFromGridFS(variant.gridFsId);
        variant.gridFsId = null;
        await job.save();
      }
    }

    // All variants processed — compute winner, deltas, verdict, and save Analysis docs
    const mlResults = job.variants.map((v) => v.mlResult as any);
    const platforms = job.platforms;
    const variantLabels = job.variants.map((v) => v.variantLabel);

    const winner: Record<string, string> = {};
    for (const platform of platforms) {
      let bestLabel = variantLabels[0];
      let bestScore = -Infinity;
      mlResults.forEach((r, idx) => {
        const s = r.platform_scores?.[platform];
        if (!s) return;
        const cs = compositeScore(s);
        if (cs > bestScore) {
          bestScore = cs;
          bestLabel = variantLabels[idx];
        }
      });
      winner[platform] = bestLabel;
    }

    const primaryPlatform = platforms[0];
    const winnerIdx = variantLabels.indexOf(winner[primaryPlatform] ?? 'A');
    const winnerMetrics: Record<string, any> = mlResults[winnerIdx]?.evaluation_metrics ?? {};

    const deltas: { label: string; delta: number; text: string }[] = [];
    for (const [key, metric] of Object.entries(winnerMetrics) as [string, any][]) {
      const winnerVal = parseFloat(metric.value);
      if (isNaN(winnerVal)) continue;
      for (let idx = 0; idx < mlResults.length; idx++) {
        if (idx === winnerIdx) continue;
        const otherLabel = variantLabels[idx];
        const otherVal = parseFloat(mlResults[idx]?.evaluation_metrics?.[key]?.value ?? '');
        if (isNaN(otherVal) || otherVal === 0) continue;
        const pctDelta = ((winnerVal - otherVal) / Math.abs(otherVal)) * 100;
        if (Math.abs(pctDelta) < 1) continue;
        deltas.push({
          label: metric.label ?? key,
          delta: Math.abs(pctDelta),
          text: `${metric.label ?? key}: Variant ${winner[primaryPlatform]} scores ${Math.abs(pctDelta).toFixed(0)}% ${pctDelta > 0 ? 'higher' : 'lower'} than Variant ${otherLabel} (+${Math.abs(pctDelta).toFixed(0)}% predicted ${pctDelta > 0 ? 'improvement' : 'gap'})`,
        });
      }
    }
    deltas.sort((a, b) => b.delta - a.delta);
    const decisiveDifferences = deltas.slice(0, 3).map((d) => d.text);

    const verdict: Record<string, string> = {};
    for (const platform of platforms) {
      const wLabel = winner[platform];
      const wIdx = variantLabels.indexOf(wLabel);
      const ws = mlResults[wIdx]?.platform_scores?.[platform];
      if (!ws) continue;
      const losers = variantLabels.filter((l) => l !== wLabel);
      const engDiffs = losers
        .map((l) => {
          const li = variantLabels.indexOf(l);
          const ls = mlResults[li]?.platform_scores?.[platform];
          if (!ls) return null;
          const pct = ((ws.engagementScore - ls.engagementScore) / Math.max(ls.engagementScore, 1)) * 100;
          return `${Math.abs(pct).toFixed(0)}% ${pct > 0 ? 'higher' : 'lower'} engagement than Variant ${l}`;
        })
        .filter(Boolean)
        .join(', ');
      const topReason = deltas[0]?.label ?? 'creative quality';
      verdict[platform] = `On ${platform.charAt(0).toUpperCase() + platform.slice(1)}, Variant ${wLabel} is predicted to outperform (${engDiffs}), primarily due to ${topReason}.`;
    }

    const groupId = new mongoose.Types.ObjectId().toHexString();
    const savedVariants = await Promise.all(
      mlResults.map((r, idx) =>
        Analysis.create({
          userId: job.userId,
          fileName: job.variants[idx].originalname,
          fileType: job.variants[idx].mimetype,
          platforms,
          platform_scores: r.platform_scores,
          confidence: r.confidence,
          hashtags: r.suggested_hashtags ?? [],
          whatsWorking: r.explanations?.positive ?? [],
          whatsWrong: r.explanations?.negative ?? [],
          evaluation_metrics: r.evaluation_metrics ?? {},
          compliance_flags: r.compliance_flags ?? [],
          model_version: r.model_version ?? 'unknown',
          ml_request_id: r.request_id ?? null,
          variantGroupId: groupId,
          variantLabel: variantLabels[idx],
          isCompareVariant: true,
        }),
      ),
    );

    job.status = 'completed';
    job.lockedAt = null;
    job.result = {
      groupId,
      variants: savedVariants,
      winner,
      decisiveDifferences,
      verdict,
    };
    await job.save();
    console.log(`[compareWorker] Job ${job._id} completed successfully.`);
  } catch (err: any) {
    const detail = err?.response?.data?.detail || err?.response?.data?.message || err?.message || 'Comparison failed';
    console.error(`[compareWorker] Job ${job._id} failed:`, detail);
    for (const v of job.variants) {
      if (v.gridFsId) {
        await deleteFromGridFS(v.gridFsId);
        v.gridFsId = null;
      }
    }
    job.status = 'failed';
    job.lockedAt = null;
    job.error = detail;
    await job.save();
  }
}
