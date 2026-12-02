import { Request, Response } from 'express';
import multer from 'multer';
import axios from 'axios';
import FormData from 'form-data';
import { Analysis } from '../models/Analysis';
import puppeteer from 'puppeteer';
import { GoogleGenerativeAI } from '@google/generative-ai';

// ---------------------------------------------------------------------------
// Multer — in-memory storage, 100MB limit, video/image only
// ---------------------------------------------------------------------------
export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 100 * 1024 * 1024 }, // 100 MB
  fileFilter(_req, file, cb) {
    const allowed = ['video/mp4', 'video/quicktime', 'image/jpeg', 'image/png', 'image/jpg'];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only MP4, MOV, JPG, and PNG files are accepted'));
    }
  },
});

// ---------------------------------------------------------------------------
// POST /api/analyze  (protected, multipart/form-data)
// ---------------------------------------------------------------------------
export async function analyzeAd(req: Request, res: Response): Promise<void> {
  try {
    if (!req.file) {
      res.status(400).json({ message: 'No file uploaded' });
      return;
    }

    const { originalname, mimetype, buffer } = req.file;
    const platformsStr = req.body.platforms || 'instagram';

    const mlUrl = process.env.ML_SERVICE_URL || 'http://localhost:8000';

    const formData = new FormData();
    formData.append('file', buffer, {
      filename: originalname,
      contentType: mimetype,
    });
    formData.append('platforms', platformsStr);
    if (req.body.caption) {
      formData.append('caption', req.body.caption);
    }

    let mlResponse;
    try {
      mlResponse = await axios.post(`${mlUrl}/predict`, formData, {
        headers: {
          ...formData.getHeaders(),
        },
      });
    } catch (mlErr: any) {
      console.error('[analyzeAd] ML Service Error:', mlErr.message);
      res.status(502).json({ message: 'ML Service failed to process the request.' });
      return;
    }

    const {
      platform_scores,
      explanations,
      suggested_hashtags,
      confidence,
      evaluation_metrics,
      compliance_flags,
      model_version,
      request_id,
    } = mlResponse.data;

    const analysis = await Analysis.create({
      userId: req.userId,
      fileName: originalname,
      fileType: mimetype,
      platforms: platformsStr.split(',').map((p: string) => p.trim()),
      platform_scores,
      confidence,
      hashtags: suggested_hashtags,
      whatsWorking: explanations.positive,
      whatsWrong: explanations.negative,
      evaluation_metrics: evaluation_metrics ?? {},
      compliance_flags: compliance_flags ?? [],
      model_version: model_version ?? 'unknown',
      ml_request_id: request_id ?? null,
    });

    res.status(201).json({ analysis });
  } catch (err) {
    console.error('[analyzeAd]', err);
    res.status(500).json({ message: 'Internal server error' });
  }
}

// ---------------------------------------------------------------------------
// GET /api/analyze/history  (protected)
// ---------------------------------------------------------------------------
export async function getHistory(req: Request, res: Response): Promise<void> {
  try {
    const analyses = await Analysis.find({ userId: req.userId })
      .sort({ createdAt: -1 })
      .lean();

    res.json({ analyses });
  } catch (err) {
    console.error('[getHistory]', err);
    res.status(500).json({ message: 'Internal server error' });
  }
}

// ---------------------------------------------------------------------------
// POST /api/analyze/:id/feedback (protected)
// ---------------------------------------------------------------------------
export async function submitFeedback(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const { actual_ctr, actual_engagement, actual_conversion } = req.body;

    if (actual_ctr === undefined || actual_engagement === undefined || actual_conversion === undefined) {
      res.status(400).json({ message: 'Missing feedback fields' });
      return;
    }

    const analysis = await Analysis.findOneAndUpdate(
      { _id: id, userId: req.userId },
      {
        $set: {
          actual_performance: {
            actual_ctr,
            actual_engagement,
            actual_conversion,
            reported_at: new Date()
          }
        }
      },
      { new: true }
    );

    if (!analysis) {
      res.status(404).json({ message: 'Analysis not found' });
      return;
    }

    res.json({ message: 'Feedback saved successfully', analysis });
  } catch (err) {
    console.error('[submitFeedback]', err);
    res.status(500).json({ message: 'Internal server error' });
  }
}

// ---------------------------------------------------------------------------
// GET /api/analyze/:id/report (protected)
// ---------------------------------------------------------------------------
export async function downloadReport(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const analysis = await Analysis.findOne({ _id: id, userId: req.userId }).lean();

    if (!analysis) {
      res.status(404).json({ message: 'Analysis not found' });
      return;
    }

    const htmlTemplate = `
      <!DOCTYPE html>
      <html lang="en">
      <head>
        <meta charset="UTF-8">
        <title>AdVision AI Report</title>
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; margin: 0; padding: 40px; background-color: #f7f7f7; color: #1a1a1a; }
          .header { margin-bottom: 40px; padding-bottom: 20px; border-bottom: 2px solid #e5e5e5; }
          .header h1 { font-size: 32px; font-weight: 800; text-transform: uppercase; margin: 0 0 10px 0; color: #1a1a1a; }
          .header p { font-size: 14px; color: #666; margin: 5px 0; }
          .section-title { font-size: 24px; font-weight: 700; text-transform: uppercase; margin: 30px 0 15px 0; padding-bottom: 10px; border-bottom: 1px solid #e5e5e5; color: #1a1a1a; }
          .scores { display: flex; gap: 20px; margin-bottom: 30px; }
          .score-card { flex: 1; background: #fff; border: 1px solid #e5e5e5; border-radius: 8px; padding: 20px; text-align: center; }
          .score-label { font-size: 12px; text-transform: uppercase; color: #666; font-weight: 600; margin-bottom: 10px; }
          .score-value { font-size: 32px; font-weight: 800; }
          .value-coral { color: #f4805a; }
          .value-mustard { color: #eebb4d; }
          .value-mint { color: #84d4b4; }
          .table-wrapper { background: #fff; border: 1px solid #e5e5e5; border-radius: 8px; padding: 20px; }
          table { width: 100%; border-collapse: collapse; }
          th, td { text-align: left; padding: 12px; border-bottom: 1px solid #eee; }
          th { font-size: 12px; text-transform: uppercase; color: #666; font-weight: 600; }
          .status-good { color: #84d4b4; font-weight: bold; }
          .status-warn { color: #f4805a; font-weight: bold; }
          .list-item { background: #fff; border: 1px solid #e5e5e5; border-radius: 8px; padding: 15px; margin-bottom: 10px; }
          .list-item-title { font-weight: 600; font-size: 14px; margin-bottom: 5px; }
          .list-item-desc { font-size: 12px; color: #666; }
          .impact-badge { display: inline-block; background: #f4805a; color: #fff; font-size: 10px; padding: 2px 6px; border-radius: 10px; text-transform: uppercase; font-weight: bold; margin-left: 10px; }
          .ai-box { background: #1a1a1a; color: #f7f7f7; border-radius: 8px; padding: 20px; margin-top: 30px; }
          .ai-title { color: #84d4b4; font-size: 16px; font-weight: bold; text-transform: uppercase; margin-top: 0; margin-bottom: 15px; }
          .ai-prompt { background: rgba(255,255,255,0.1); padding: 15px; border-radius: 6px; font-family: monospace; font-size: 12px; margin-top: 15px; white-space: pre-wrap; }
          .footer { margin-top: 50px; padding-top: 20px; border-top: 1px solid #e5e5e5; font-size: 10px; color: #999; text-align: center; }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>AdVision AI Report</h1>
          <p><strong>File:</strong> ${analysis.fileName}</p>
          <p><strong>Platforms:</strong> ${analysis.platforms.join(', ')}</p>
          <p><strong>Confidence:</strong> ${analysis.confidence}</p>
          <p><strong>Generated:</strong> ${new Date().toLocaleDateString()}</p>
        </div>

        <div class="section-title">01 Performance Forecast</div>
        <div class="scores">
          ${(analysis.platforms || []).map(p => {
            const s = (analysis.platform_scores as any)?.[p];
            if (!s) return '';
            return `
              <div class="score-card">
                <div class="score-label">${p.toUpperCase()} CTR</div>
                <div class="score-value value-coral">${s.ctrScore.toFixed(1)}%</div>
              </div>
              <div class="score-card">
                <div class="score-label">${p.toUpperCase()} ENGAGEMENT</div>
                <div class="score-value value-mustard">${s.engagementScore.toFixed(0)}</div>
              </div>
              <div class="score-card">
                <div class="score-label">${p.toUpperCase()} CONVERSION</div>
                <div class="score-value value-mint">${s.conversionScore.toFixed(1)}%</div>
              </div>
            `;
          }).join('')}
        </div>

        <div class="section-title">02 Creative Metrics</div>
        <div class="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>Metric</th>
                <th>Value</th>
              </tr>
            </thead>
            <tbody>
              ${Object.entries(analysis.evaluation_metrics || {})
                .filter(([_, m]: any) => m.value !== 'N/A (image)')
                .map(([_, m]: any) => `
                <tr>
                  <td>${m.label}</td>
                  <td class="${m.status === 'good' ? 'status-good' : m.status.includes('warn') ? 'status-warn' : ''}">${m.value}</td>
                </tr>
              `).join('')}
            </tbody>
            </tbody>
          </table>
        </div>

        ${(analysis as any).compliance_flags?.length ? `
        <div class="section-title">03 Compliance Check</div>
        ${(analysis as any).compliance_flags.map((c: any) => `
          <div class="list-item" style="border-left: 4px solid ${c.severity === 'likely-issue' ? '#f4805a' : c.severity === 'warning' ? '#eebb4d' : '#84d4b4'}">
            <div class="list-item-title">${c.message} <span class="impact-badge" style="background: ${c.severity === 'likely-issue' ? '#f4805a' : c.severity === 'warning' ? '#eebb4d' : '#84d4b4'}">${c.severity}</span></div>
            <div class="list-item-desc">${c.fix} <br><small style="color: #999">Platforms: ${c.platforms.join(', ')}</small></div>
          </div>
        `).join('')}
        ` : ''}

        <div class="section-title">${(analysis as any).compliance_flags?.length ? '04' : '03'} What's Working</div>
        ${(analysis.whatsWorking || []).map((w: string) => `<div class="list-item">${w}</div>`).join('')}

        <div class="section-title">${(analysis as any).compliance_flags?.length ? '05' : '04'} What To Fix</div>
        ${(analysis.whatsWrong || []).map((f: any, idx: number) => `
          <div class="list-item">
            <div class="list-item-title">${f.problem} ${idx === 0 ? '<span class="impact-badge">Highest Impact</span>' : ''}</div>
            <div class="list-item-desc">${f.fix}</div>
          </div>
        `).join('')}

        ${analysis.ai_suggestion ? `
        <div class="ai-box">
          <h3 class="ai-title">05 Improve Your Reach (AI Suggestion)</h3>
          <p style="font-size: 14px; line-height: 1.5; margin: 0;">${analysis.ai_suggestion}</p>
          <div class="ai-prompt">${analysis.ai_edit_prompt}</div>
        </div>
        ` : ''}

        <div class="footer">
          Disclaimer: Predictions are model-estimated. Confidence level reflects available real-world training data, not a guarantee of actual performance.
        </div>
      </body>
      </html>
    `;

    const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
    const page = await browser.newPage();
    await page.setContent(htmlTemplate, { waitUntil: 'domcontentloaded' });
    const pdfBuffer = await page.pdf({ format: 'A4', printBackground: true });
    await browser.close();

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="AdVision-Report-${analysis.fileName}-${Date.now()}.pdf"`);
    res.send(Buffer.from(pdfBuffer));
  } catch (err: any) {
    console.error('[downloadReport] Failed to generate PDF:', err);
    res.status(500).json({ message: err?.message || 'Failed to generate report' });
  }
}

// ---------------------------------------------------------------------------
// POST /api/analyze/:id/suggest (protected)
// ---------------------------------------------------------------------------
export async function generateSuggestion(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const forceRegenerate = req.body.force === true;

    const analysis = await Analysis.findOne({ _id: id, userId: req.userId });
    if (!analysis) {
      res.status(404).json({ message: 'Analysis not found' });
      return;
    }

    // Return cached suggestion if available and not forcing regeneration
    if (analysis.ai_suggestion && analysis.ai_edit_prompt && !forceRegenerate) {
      res.json({
        suggestion: analysis.ai_suggestion,
        prompt: analysis.ai_edit_prompt,
      });
      return;
    }

    const geminiApiKey = process.env.GEMINI_API_KEY;
    if (!geminiApiKey) {
      console.error('[generateSuggestion] GEMINI_API_KEY is not configured in .env');
      res.status(500).json({ message: 'Server configuration error: GEMINI_API_KEY is missing' });
      return;
    }

    const genAI = new GoogleGenerativeAI(geminiApiKey);
    const model = genAI.getGenerativeModel({ model: 'gemini-3.5-flash-lite' });

    const metricsStr = Object.entries(analysis.evaluation_metrics || {})
      .map(([_k, m]: any) => `${m.label}: ${m.value} (${m.status})`)
      .join('\n');

    const fixesStr = analysis.whatsWrong
      .map((f) => `Problem: ${f.problem}\nFix: ${f.fix}`)
      .join('\n\n');

    const promptText = `You are an expert ad performance consultant. I have an ad (${analysis.fileType}) targeted for ${analysis.platforms.join(', ')}.

Here are its measured creative metrics:
${metricsStr}

Here are the top things to fix:
${fixesStr}

Please provide exactly two things in JSON format:
1. "suggestion": A short paragraph (3-5 sentences) giving the single best, most specific suggestion to increase this ad's reach on the selected platform(s), written in plain actionable language.
2. "prompt": A ready-to-use copyable prompt that describes exactly how to revise the ad based on the analysis data.

Return ONLY a valid JSON object with keys "suggestion" and "prompt". No markdown, just raw JSON.`;

    const result = await model.generateContent(promptText);
    const responseText = result.response.text().trim();

    let parsed: any;
    try {
      const cleanJson = responseText
        .replace(/^\s*```(?:json)?/m, '')
        .replace(/```\s*$/m, '')
        .trim();
      parsed = JSON.parse(cleanJson);
    } catch (e) {
      console.error('[generateSuggestion] Failed to parse Gemini response:', responseText);
      res.status(500).json({ message: 'Failed to generate valid suggestion from AI.' });
      return;
    }

    if (!parsed.suggestion || !parsed.prompt) {
      res.status(500).json({ message: 'AI returned invalid structure.' });
      return;
    }

    analysis.ai_suggestion = parsed.suggestion;
    analysis.ai_edit_prompt = parsed.prompt;
    await analysis.save();

    res.json(parsed);
  } catch (err: any) {
    const msg: string = err?.message ?? String(err);

    if (msg.includes('429') || msg.includes('Too Many Requests') || msg.includes('quota')) {
      console.warn('[generateSuggestion] Gemini quota exceeded');
      res.status(429).json({
        message: 'Gemini API quota exceeded for today. The free tier allows 20 requests/day. Please try again tomorrow or upgrade your API key at https://ai.dev/rate-limit.',
      });
      return;
    }

    console.error('[generateSuggestion] Gemini call failed:', msg);
    res.status(500).json({ message: msg || 'Failed to generate AI suggestion' });
  }
}

// ---------------------------------------------------------------------------
// Score weights for compare mode — easy to tune without hunting for magic numbers
// ---------------------------------------------------------------------------
const SCORE_WEIGHTS = { ctr: 0.40, engagement: 0.35, conversion: 0.25 } as const;

function compositeScore(scores: { ctrScore: number; engagementScore: number; conversionScore: number }): number {
  return (
    scores.ctrScore     * SCORE_WEIGHTS.ctr +
    scores.engagementScore * SCORE_WEIGHTS.engagement +
    scores.conversionScore  * SCORE_WEIGHTS.conversion
  );
}

// ---------------------------------------------------------------------------
// POST /api/analyze/compare  (protected, multipart/form-data, field: files[])
// ---------------------------------------------------------------------------
export async function compareAds(req: Request, res: Response): Promise<void> {
  try {
    const files = req.files as Express.Multer.File[];
    if (!files || files.length < 2 || files.length > 3) {
      res.status(400).json({ message: 'Please upload 2 or 3 ad variants.' });
      return;
    }

    const platformsStr: string = req.body.platforms || 'instagram';
    const platforms: string[] = platformsStr.split(',').map((p: string) => p.trim());
    const mlUrl = process.env.ML_SERVICE_URL || 'http://localhost:8000';
    const variantLabels = ['A', 'B', 'C'];

    // ── Run ML predictions in parallel ──────────────────────────────────────
    const mlResults: any[] = [];
    for (const file of files) {
      const fd = new FormData();
      fd.append('file', file.buffer, { filename: file.originalname, contentType: file.mimetype });
      fd.append('platforms', platformsStr);
      if (req.body.caption) {
        fd.append('caption', req.body.caption);
      }
      try {
        const r = await axios.post(`${mlUrl}/predict`, fd, {
          headers: fd.getHeaders(),
          timeout: 120000,
          maxContentLength: Infinity,
          maxBodyLength: Infinity,
        });
        mlResults.push(r.data);
      } catch (e: any) {
        const status = e?.response?.status;
        const detail = e?.response?.data?.detail || e?.response?.data?.message;
        console.error(`[compareAds] ML Service error for ${file.originalname}:`, status || e.code || e.message, detail || "");
        if (status && status >= 400 && status < 500 && detail) {
          res.status(status).json({ message: `${file.originalname}: ${detail}` });
          return;
        }
        if (e?.code === 'ECONNABORTED' || e?.message?.includes('timeout')) {
          res.status(504).json({ message: `ML Service timed out while processing ${file.originalname}.` });
          return;
        }
        res.status(502).json({ message: detail || `ML Service error for ${file.originalname}: ${e.message}` });
        return;
      }
    }

    const winner: Record<string, string> = {};
    for (const platform of platforms) {
      let bestLabel = variantLabels[0];
      let bestScore = -Infinity;
      mlResults.forEach((r, idx) => {
        const s = r.platform_scores?.[platform];
        if (!s) return;
        const cs = compositeScore(s);
        if (cs > bestScore) { bestScore = cs; bestLabel = variantLabels[idx]; }
      });
      winner[platform] = bestLabel;
    }

    // ── Compute top-3 decisive metric differences ───────────────────────────
    // Compare each variant's evaluation_metrics numerically against the first platform's winner
    const primaryPlatform = platforms[0];
    const winnerIdx = variantLabels.indexOf(winner[primaryPlatform] ?? 'A');
    const winnerMetrics: Record<string, any> = mlResults[winnerIdx]?.evaluation_metrics ?? {};

    const deltas: { label: string; delta: number; text: string }[] = [];
    for (const [key, metric] of Object.entries(winnerMetrics) as [string, any][]) {
      const winnerVal = parseFloat(metric.value);
      if (isNaN(winnerVal)) continue;
      // Find the worst non-winner variant for this metric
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

    // ── Build per-platform verdicts locally (no Gemini call = quota-safe) ───
    const verdict: Record<string, string> = {};
    for (const platform of platforms) {
      const wLabel = winner[platform];
      const wIdx = variantLabels.indexOf(wLabel);
      const ws = mlResults[wIdx]?.platform_scores?.[platform];
      if (!ws) continue;
      const losers = variantLabels.slice(0, files.length).filter((l) => l !== wLabel);
      const engDiffs = losers.map((l) => {
        const li = variantLabels.indexOf(l);
        const ls = mlResults[li]?.platform_scores?.[platform];
        if (!ls) return null;
        const pct = ((ws.engagementScore - ls.engagementScore) / Math.max(ls.engagementScore, 1)) * 100;
        return `${Math.abs(pct).toFixed(0)}% ${pct > 0 ? 'higher' : 'lower'} engagement than Variant ${l}`;
      }).filter(Boolean).join(', ');
      const topReason = deltas[0]?.label ?? 'creative quality';
      verdict[platform] = `On ${platform.charAt(0).toUpperCase() + platform.slice(1)}, Variant ${wLabel} is predicted to outperform (${engDiffs}), primarily due to ${topReason}.`;
    }

    // ── Save each variant as an individual Analysis doc ──────────────────────
    const groupId = new (require('mongoose').Types.ObjectId)().toHexString();
    const savedVariants = await Promise.all(
      mlResults.map((r, idx) =>
        Analysis.create({
          userId: req.userId,
          fileName: files[idx].originalname,
          fileType: files[idx].mimetype,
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

    res.status(201).json({
      groupId,
      variants: savedVariants,
      winner,
      decisiveDifferences,
      verdict,
    });
  } catch (err: any) {
    console.error('[compareAds]', err);
    res.status(500).json({ message: err?.message || 'Internal server error' });
  }
}

// ---------------------------------------------------------------------------
// GET /api/analyze/compare/:groupId/report  (protected)
// ---------------------------------------------------------------------------
export async function compareDownloadReport(req: Request, res: Response): Promise<void> {
  try {
    const { groupId } = req.params;
    const variants = await Analysis.find({ variantGroupId: groupId, userId: req.userId })
      .sort({ variantLabel: 1 })
      .lean();

    if (!variants || variants.length === 0) {
      res.status(404).json({ message: 'No variants found for this group' });
      return;
    }

    const variantHtml = variants.map((v) => {
      const scoreSections = (v.platforms || []).map((p) => {
        const s = (v.platform_scores as any)?.[p];
        if (!s) return '';
        return `
          <div class="score-card"><div class="score-label">${p.toUpperCase()} CTR</div><div class="score-value value-gold">${s.ctrScore.toFixed(1)}%</div></div>
          <div class="score-card"><div class="score-label">${p.toUpperCase()} ENGAGEMENT</div><div class="score-value">${s.engagementScore.toFixed(0)}</div></div>
          <div class="score-card"><div class="score-label">${p.toUpperCase()} CONVERSION</div><div class="score-value">${s.conversionScore.toFixed(1)}%</div></div>`;
      }).join('');
      return `
        <div class="variant-header">Variant ${v.variantLabel}: ${v.fileName}</div>
        <div class="sub-label">Confidence: ${v.confidence} · Platforms: ${v.platforms.join(', ')}</div>
        <div class="scores">${scoreSections}</div>
        <div class="section-title">What's Working</div>
        ${(v.whatsWorking || []).map((w: string) => `<div class="list-item">${w}</div>`).join('')}
        
        ${(v as any).compliance_flags?.length ? `
        <div class="section-title">Compliance Check</div>
        ${(v as any).compliance_flags.map((c: any) => `
          <div class="list-item" style="border-left: 4px solid ${c.severity === 'likely-issue' ? '#f4805a' : c.severity === 'warning' ? '#eebb4d' : '#84d4b4'}">
            <div class="list-item-title">${c.message} <span class="impact-badge" style="background: ${c.severity === 'likely-issue' ? '#f4805a' : c.severity === 'warning' ? '#eebb4d' : '#84d4b4'}">${c.severity}</span></div>
            <div class="list-item-desc">${c.fix} <br><small style="color: #999">Platforms: ${c.platforms.join(', ')}</small></div>
          </div>
        `).join('')}
        ` : ''}

        <div class="section-title">What To Fix</div>
        ${(v.whatsWrong || []).map((f: any) => `<div class="list-item"><strong>${f.problem}</strong><br/><span style="color:#666">${f.fix}</span></div>`).join('')}
        <hr class="variant-divider"/>`;
    }).join('');

    const htmlTemplate = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><title>AdVision AI — Compare Report</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; margin:0; padding:40px; background:#f7f7f7; color:#1a1a1a; }
  .header { margin-bottom:32px; padding-bottom:16px; border-bottom:2px solid #D4A84F; }
  .header h1 { font-size:28px; font-weight:800; text-transform:uppercase; margin:0 0 8px 0; }
  .header p { font-size:13px; color:#666; margin:3px 0; }
  .section-title { font-size:20px; font-weight:700; text-transform:uppercase; margin:24px 0 12px 0; padding-bottom:8px; border-bottom:1px solid #e5e5e5; }
  .scores { display:flex; gap:16px; margin-bottom:24px; flex-wrap:wrap; }
  .score-card { flex:1; min-width:120px; background:#fff; border:1px solid #e5e5e5; border-radius:8px; padding:16px; text-align:center; }
  .score-label { font-size:11px; text-transform:uppercase; color:#666; font-weight:600; margin-bottom:8px; }
  .score-value { font-size:28px; font-weight:800; color:#1a1a1a; }
  .value-gold { color:#D4A84F; }
  .list-item { background:#fff; border:1px solid #e5e5e5; border-radius:8px; padding:12px 16px; margin-bottom:8px; font-size:13px; }
  .variant-header { font-size:22px; font-weight:700; color:#D4A84F; margin:32px 0 4px 0; text-transform:uppercase; }
  .sub-label { font-size:12px; color:#888; margin-bottom:16px; }
  .variant-divider { border:none; border-top:2px dashed #e5e5e5; margin:32px 0; }
  .summary-box { background:#1a1a1a; color:#f7f7f7; border-radius:10px; padding:24px; margin-top:40px; }
  .summary-title { color:#D4A84F; font-size:18px; font-weight:700; text-transform:uppercase; margin:0 0 16px 0; }
  .winner-badge { display:inline-block; background:#D4A84F; color:#1a1a1a; font-size:11px; padding:3px 10px; border-radius:20px; font-weight:700; text-transform:uppercase; margin-right:6px; }
  .decisive { font-size:13px; line-height:1.8; }
  .footer { margin-top:48px; padding-top:16px; border-top:1px solid #e5e5e5; font-size:10px; color:#999; text-align:center; }
</style></head><body>
  <div class="header">
    <h1>AdVision AI — A/B Compare Report</h1>
    <p><strong>Variants:</strong> ${variants.map((v) => `Variant ${v.variantLabel} (${v.fileName})`).join(', ')}</p>
    <p><strong>Generated:</strong> ${new Date().toLocaleDateString()}</p>
  </div>
  ${variantHtml}
  <div class="section-title">Comparison Summary</div>
  <div class="summary-box">
    <div class="summary-title">Recommendation</div>
    <div class="decisive">
      ${variants.map((v) => `<div style="margin-bottom:6px"><span class="winner-badge">Variant ${v.variantLabel}</span>${v.fileName}</div>`).join('')}
    </div>
  </div>
  <div class="footer">AdVision AI · Predictions are model-estimated and not a guarantee of actual performance.</div>
</body></html>`;

    const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
    const page = await browser.newPage();
    await page.setContent(htmlTemplate, { waitUntil: 'domcontentloaded' });
    const pdfBuffer = await page.pdf({ format: 'A4', printBackground: true });
    await browser.close();

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="AdVision-Compare-Report-${Date.now()}.pdf"`);
    res.send(Buffer.from(pdfBuffer));
  } catch (err: any) {
    console.error('[compareDownloadReport]', err);
    res.status(500).json({ message: err?.message || 'Failed to generate report' });
  }
}
