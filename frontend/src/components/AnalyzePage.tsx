import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion, type Variants } from 'framer-motion';
import {
  UploadCloud,
  FileVideo,
  FileImage,
  X,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Check,
  Download,
  RotateCcw,
  ArrowRight,
  Sparkles,
  Send,
  Bot,
  MessageSquare,
} from 'lucide-react';
import { OutlineNumber } from '@/components/OutlineNumber';
import { Reveal } from '@/components/anim/Reveal';
import { useCountUp } from '@/hooks/useCountUp';
import { apiFetch, getToken, API_BASE } from '@/lib/api';

const EASE = [0.25, 0.1, 0.25, 1] as const;

type Phase = 'upload' | 'analyzing' | 'results';

interface UploadedFile {
  name: string;
  size: number;
  type: string;
  url: string;
  raw: File;
}

interface AnalysisFix {
  problem: string;
  fix: string;
  impact_score?: number;
  feature?: string;
}

interface PlatformScores {
  ctrScore: number;
  engagementScore: number;
  conversionScore: number;
}

interface EvaluationMetric {
  value: string;
  status: 'good' | 'warn_low' | 'warn_high' | 'ok';
  label: string;
}

interface ComplianceFlag {
  severity: 'info' | 'warning' | 'likely-issue';
  platforms: string[];
  message: string;
  fix: string;
}

interface AnalysisResult {
  _id: string;
  fileName?: string;
  variantLabel?: string;
  variantGroupId?: string;
  platform_scores: Record<string, PlatformScores>;
  confidence: string;
  hashtags: string[];
  whatsWorking: string[];
  whatsWrong: AnalysisFix[];
  evaluation_metrics?: Record<string, EvaluationMetric>;
  compliance_flags?: ComplianceFlag[];
  ai_suggestion?: string;
  ai_edit_prompt?: string;
}

interface CompareResult {
  groupId: string;
  variants: AnalysisResult[];
  winner: Record<string, string>; // platform -> variantLabel
  decisiveDifferences: string[];
  verdict: Record<string, string>; // platform -> text
}

const ANALYSIS_STEPS = [
  'Extracting visual & audio features...',
  'Processing text embeddings...',
  'Scoring via ML models...',
  'Generating SHAP explanations...',
];

const PLATFORMS = [
  { id: 'instagram', label: 'Instagram' },
  { id: 'tiktok', label: 'TikTok' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'facebook', label: 'Facebook' },
];

export function AnalyzePage() {
  const [phase, setPhase] = useState<Phase>('upload');
  const [file, setFile] = useState<UploadedFile | null>(null);
  const [dragging, setDragging] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [analysisResult, setAnalysisResult] = useState<AnalysisResult | null>(null);
  const [analyzeError, setAnalyzeError] = useState('');
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>(['instagram']);

  // A/B Compare mode state
  const [compareMode, setCompareMode] = useState(false);
  const [compareFiles, setCompareFiles] = useState<(UploadedFile | null)[]>([null, null]);
  const [compareResult, setCompareResult] = useState<CompareResult | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const timeoutsRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clearAllTimeouts = () => {
    timeoutsRef.current.forEach(clearTimeout);
    timeoutsRef.current = [];
  };

  useEffect(() => () => clearAllTimeouts(), []);

  const handleFile = useCallback((selected: File) => {
    const validTypes = ['video/mp4', 'video/quicktime', 'image/jpeg', 'image/jpg', 'image/png'];
    const ext = selected.name.split('.').pop()?.toLowerCase();
    const isValid =
      validTypes.includes(selected.type) ||
      ['mp4', 'mov', 'jpg', 'jpeg', 'png'].includes(ext ?? '');

    if (!isValid) {
      return;
    }
    if (selected.size > 100 * 1024 * 1024) {
      return;
    }

    const url = URL.createObjectURL(selected);
    setFile({
      name: selected.name,
      size: selected.size,
      type: selected.type || (ext === 'mp4' ? 'video/mp4' : ext === 'mov' ? 'video/quicktime' : `image/${ext}`),
      url,
      raw: selected,
    });
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragging(false);
      const dropped = e.dataTransfer.files[0];
      if (dropped) handleFile(dropped);
    },
    [handleFile],
  );

  const togglePlatform = (id: string) => {
    setSelectedPlatforms(prev => 
      prev.includes(id) 
        ? prev.filter(p => p !== id)
        : [...prev, id]
    );
  };

  const handleAnalyze = async () => {
    if (!file) return;
    if (selectedPlatforms.length === 0) {
      setAnalyzeError('Please select at least one platform.');
      return;
    }
    
    setPhase('analyzing');
    setStepIndex(0);
    setAnalyzeError('');
    clearAllTimeouts();

    // Step through the animation labels while the real request is in-flight
    ANALYSIS_STEPS.forEach((_, i) => {
      if (i === 0) return;
      timeoutsRef.current.push(
        setTimeout(() => setStepIndex(i), i * 1200),
      );
    });

    try {
      const formData = new FormData();
      formData.append('file', file.raw);
      formData.append('platforms', selectedPlatforms.join(','));

      const data = await apiFetch<{ analysis: AnalysisResult }>('/api/analyze', {
        method: 'POST',
        body: formData,
      });

      // Ensure animation plays for at least ~4 seconds before showing results
      const minDelay = 4800;
      timeoutsRef.current.push(
        setTimeout(() => {
          setAnalysisResult(data.analysis);
          setPhase('results');
        }, minDelay),
      );
    } catch (err) {
      clearAllTimeouts();
      setAnalyzeError(err instanceof Error ? err.message : 'Analysis failed. Please try again.');
      setPhase('upload');
    }
  };

  const handleReset = () => {
    if (file) URL.revokeObjectURL(file.url);
    clearAllTimeouts();
    setFile(null);
    setStepIndex(0);
    setAnalysisResult(null);
    setCompareResult(null);
    setAnalyzeError('');
    setPhase('upload');
    compareFiles.forEach(f => f && URL.revokeObjectURL(f.url));
    setCompareFiles([null, null]);
  };

  // ── Compare mode helpers ──────────────────────────────────────────────────
  const handleCompareFile = useCallback((index: number, selected: File) => {
    const validTypes = ['video/mp4', 'video/quicktime', 'image/jpeg', 'image/jpg', 'image/png'];
    const ext = selected.name.split('.').pop()?.toLowerCase();
    const isValid = validTypes.includes(selected.type) || ['mp4','mov','jpg','jpeg','png'].includes(ext ?? '');
    if (!isValid || selected.size > 100 * 1024 * 1024) return;
    const url = URL.createObjectURL(selected);
    setCompareFiles(prev => {
      const next = [...prev];
      if (prev[index]?.url) URL.revokeObjectURL(prev[index]!.url);
      next[index] = {
        name: selected.name, size: selected.size,
        type: selected.type || `image/${ext}`, url, raw: selected,
      };
      return next;
    });
  }, [compareFiles]);

  const handleAddVariant = () => {
    if (compareFiles.length < 3) setCompareFiles(prev => [...prev, null]);
  };

  const handleRemoveCompareFile = (index: number) => {
    setCompareFiles(prev => {
      const next = [...prev];
      if (next[index]?.url) URL.revokeObjectURL(next[index]!.url);
      next[index] = null;
      return next;
    });
  };

  const handleCompareAnalyze = async () => {
    const validFiles = compareFiles.filter(Boolean) as UploadedFile[];
    if (validFiles.length < 2) {
      setAnalyzeError('Please upload at least 2 variants to compare.');
      return;
    }
    if (selectedPlatforms.length === 0) {
      setAnalyzeError('Please select at least one platform.');
      return;
    }
    setPhase('analyzing');
    setStepIndex(0);
    setAnalyzeError('');
    clearAllTimeouts();
    ANALYSIS_STEPS.forEach((_, i) => {
      if (i === 0) return;
      timeoutsRef.current.push(setTimeout(() => setStepIndex(i), i * 1400));
    });
    try {
      const formData = new FormData();
      validFiles.forEach(f => formData.append('files', f.raw));
      formData.append('platforms', selectedPlatforms.join(','));
      const job = await apiFetch<{ jobId: string; status: string; totalFiles: number; completedFiles: number }>(
        '/api/analyze/compare',
        { method: 'POST', body: formData },
      );

      // Poll job status every 2.5s until completed or failed
      let data: CompareResult | null = null;
      while (!data) {
        await new Promise((r) => setTimeout(r, 2500));
        const statusRes = await apiFetch<{
          jobId: string;
          status: 'queued' | 'processing' | 'completed' | 'failed';
          totalFiles: number;
          completedFiles: number;
          result: CompareResult | null;
          error: string | null;
        }>(`/api/analyze/compare/status/${job.jobId}`);

        if (statusRes.totalFiles > 0) {
          const progressIdx = Math.min(
            ANALYSIS_STEPS.length - 1,
            Math.floor((statusRes.completedFiles / statusRes.totalFiles) * (ANALYSIS_STEPS.length - 1)) + 1,
          );
          setStepIndex(progressIdx);
        }

        if (statusRes.status === 'completed' && statusRes.result) {
          data = statusRes.result;
          break;
        }
        if (statusRes.status === 'failed') {
          throw new Error(statusRes.error || 'Compare analysis failed. Please try again.');
        }
      }

      clearAllTimeouts();
      setCompareResult(data);
      setPhase('results');
    } catch (err) {
      clearAllTimeouts();
      setAnalyzeError(err instanceof Error ? err.message : 'Compare analysis failed. Please try again.');
      setPhase('upload');
    }
  };

  const formatSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const isVideo = file?.type.startsWith('video/');

  return (
    <div className="min-h-screen bg-ink">
      {/* Section 1 + 2: Upload / Analyzing (black background) */}
      {(phase === 'upload' || phase === 'analyzing') && (
        <section className="relative overflow-hidden bg-ink px-6 pb-24 pt-36 lg:px-10 lg:pb-32 lg:pt-44">
          <OutlineNumber dark className="absolute -top-4 right-6 text-[180px] lg:text-[280px] opacity-[0.07]">
            01
          </OutlineNumber>

          <div className="mx-auto max-w-3xl">
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, ease: EASE, delay: 0.15 }}
            >
              <div className="mb-6 flex items-center gap-3">
                <span className="h-2 w-2 rounded-full bg-coral" />
                <span className="font-display text-xs font-semibold uppercase tracking-[0.25em] text-coral">
                  Ad performance checker
                </span>
              </div>
              <h1 className="font-display text-4xl font-bold uppercase leading-[0.95] tracking-tight text-paper sm:text-5xl lg:text-6xl">
                Upload your ad.<br />
                Know before<br />
                <span className="text-coral">you post.</span>
              </h1>
              <p className="mt-6 max-w-lg font-body text-base leading-relaxed text-paper/60 lg:text-lg">
                Drop a video or image ad below. AdVision AI will score its predicted performance and
                give you actionable feedback — all before you hit publish.
              </p>
            </motion.div>

            {/* Upload / Analyzing content */}
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, ease: EASE, delay: 0.3 }}
              className="mt-10"
            >
              {phase === 'upload' && (
                <>
                  {/* Mode toggle */}
                  <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="mb-3 font-display text-sm font-semibold uppercase tracking-wide text-paper">
                        Select Target Platforms
                      </p>
                      <div className="flex flex-wrap gap-3">
                        {PLATFORMS.map(p => (
                          <button
                            key={p.id}
                            onClick={() => togglePlatform(p.id)}
                            className={`btn-micro rounded-full border-2 px-5 py-2 font-display text-xs font-semibold uppercase tracking-wide transition-colors ${
                              selectedPlatforms.includes(p.id)
                                ? 'border-gold bg-gold text-ink'
                                : 'border-paper/20 bg-transparent text-paper/60 hover:border-paper/40'
                            }`}
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <button
                      onClick={() => { setCompareMode(m => !m); setAnalyzeError(''); }}
                      className={`btn-micro flex items-center gap-2 rounded-full border-2 px-5 py-2.5 font-display text-xs font-semibold uppercase tracking-wide transition-all ${
                        compareMode
                          ? 'border-gold bg-gold text-ink'
                          : 'border-paper/30 bg-transparent text-paper/50 hover:border-gold/50 hover:text-gold'
                      }`}
                    >
                      <span className="text-base leading-none">{compareMode ? '✕' : '⊕'}</span>
                      {compareMode ? 'Single Ad Mode' : 'Compare Multiple Versions'}
                    </button>
                  </div>

                  {/* Single upload zone */}
                  {!compareMode && (
                    <UploadZone
                      file={file}
                      dragging={dragging}
                      inputRef={inputRef}
                      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                      onDragLeave={() => setDragging(false)}
                      onDrop={handleDrop}
                      onSelect={handleFile}
                      onRemove={() => { if (file) URL.revokeObjectURL(file.url); setFile(null); }}
                      onAnalyze={handleAnalyze}
                      formatSize={formatSize}
                      isVideo={isVideo ?? false}
                    />
                  )}

                  {/* Multi-variant compare zones */}
                  {compareMode && (
                    <div className="space-y-4">
                      <div className={`grid gap-4 ${
                        compareFiles.length === 3 ? 'md:grid-cols-3' : 'md:grid-cols-2'
                      }`}>
                        {compareFiles.map((cf, idx) => (
                          <CompareDropZone
                            key={idx}
                            label={['A', 'B', 'C'][idx]}
                            file={cf}
                            onSelect={(f) => handleCompareFile(idx, f)}
                            onRemove={() => handleRemoveCompareFile(idx)}
                            formatSize={formatSize}
                          />
                        ))}
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        {compareFiles.length < 3 && (
                          <button
                            onClick={handleAddVariant}
                            className="flex items-center gap-2 rounded-full border-2 border-dashed border-paper/25 px-5 py-2.5 font-display text-xs font-semibold uppercase tracking-wide text-paper/40 transition-colors hover:border-gold/40 hover:text-gold"
                          >
                            + Add Variant C
                          </button>
                        )}
                        <button
                          onClick={handleCompareAnalyze}
                          disabled={compareFiles.filter(Boolean).length < 2}
                          className="btn-micro flex items-center gap-2 rounded-full border-2 border-gold bg-gold px-7 py-3 font-display text-sm font-semibold uppercase tracking-wide text-ink transition-all hover:border-champagne hover:bg-champagne disabled:opacity-40"
                        >
                          <Sparkles className="h-4 w-4" />
                          Compare Ads
                        </button>
                      </div>
                    </div>
                  )}

                  {analyzeError && (
                    <motion.p
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="mt-4 rounded-lg border border-coral/30 bg-coral/10 px-4 py-3 font-body text-sm text-coral"
                    >
                      {analyzeError}
                    </motion.p>
                  )}
                </>
              )}

              {phase === 'analyzing' && (file || compareFiles.filter(Boolean)[0]) && (
                <AnalyzingState
                  file={(file ?? compareFiles.filter(Boolean)[0])!}
                  stepIndex={stepIndex}
                  isVideo={(file ?? compareFiles.filter(Boolean)[0])?.type?.startsWith('video/') ?? false}
                />
              )}
            </motion.div>
          </div>
        </section>
      )}

      {/* Section 3: Results */}
      {phase === 'results' && compareResult && (
        <CompareResultsSection
          compareResult={compareResult}
          selectedPlatforms={selectedPlatforms}
          onReset={handleReset}
        />
      )}
      {phase === 'results' && analysisResult && !compareResult && (
        <ResultsSection
          file={file}
          formatSize={formatSize}
          isVideo={isVideo ?? false}
          onReset={handleReset}
          result={analysisResult}
          selectedPlatforms={selectedPlatforms}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Compare Drop Zone — mini version of UploadZone, labeled A/B/C
// ---------------------------------------------------------------------------

function CompareDropZone({
  label,
  file,
  onSelect,
  onRemove,
  formatSize,
}: {
  label: string;
  file: UploadedFile | null;
  onSelect: (f: File) => void;
  onRemove: () => void;
  formatSize: (b: number) => string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const isVideo = file?.type.startsWith('video/');

  return (
    <div>
      <input
        ref={inputRef}
        type="file"
        accept="video/mp4,video/quicktime,image/jpeg,image/png,.mp4,.mov,.jpg,.jpeg,.png"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onSelect(f);
          e.target.value = '';
        }}
      />
      <p className="mb-2 font-display text-xs font-bold uppercase tracking-widest" style={{ color: '#D4A84F' }}>
        Variant {label}
      </p>
      {!file ? (
        <div
          role="button"
          tabIndex={0}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click(); }}
          className="flex min-h-[160px] cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-paper/20 px-4 py-8 text-center transition-colors hover:border-gold/40 hover:bg-white/[0.02]"
        >
          <UploadCloud className="mb-2 h-7 w-7 text-paper/30" strokeWidth={1.8} />
          <p className="font-display text-xs font-semibold uppercase tracking-wide text-paper/50">Drop or click</p>
          <p className="mt-1 font-body text-xs text-paper/30">MP4, MOV, JPG, PNG · max 100MB</p>
        </div>
      ) : (
        <div className="relative rounded-xl border border-gold/20 bg-white/[0.03] p-3">
          <div className="relative mb-3 h-28 overflow-hidden rounded-lg bg-ink">
            {isVideo ? (
              <video src={file.url} className="h-full w-full object-cover opacity-70" />
            ) : (
              <img src={file.url} alt={file.name} className="h-full w-full object-cover" />
            )}
          </div>
          <p className="truncate font-body text-xs text-paper/60">{file.name}</p>
          <p className="font-body text-xs text-paper/30">{formatSize(file.size)}</p>
          <button
            onClick={onRemove}
            className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-ink/80 text-paper/50 hover:text-coral"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Compare Results Section
// ---------------------------------------------------------------------------

function CompareResultsSection({
  compareResult,
  selectedPlatforms,
  onReset,
}: {
  compareResult: CompareResult;
  selectedPlatforms: string[];
  onReset: () => void;
}) {
  const { variants, winner, decisiveDifferences, verdict, groupId } = compareResult;
  const [isDownloading, setIsDownloading] = useState(false);
  const reduce = useReducedMotion();

  const handleDownloadReport = async () => {
    try {
      setIsDownloading(true);
      const token = getToken();
      const res = await fetch(`${API_BASE}/api/analyze/compare/${groupId}/report`, {
        headers: { 'Authorization': token ? `Bearer ${token}` : '' },
      });
      if (!res.ok) throw new Error('Failed to generate report');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `AdVision-Compare-Report-${new Date().toISOString().split('T')[0]}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error(e);
    } finally {
      setIsDownloading(false);
    }
  };

  const primaryPlatform = selectedPlatforms[0] ?? Object.keys(winner)[0] ?? '';
  const winnerLabel = winner[primaryPlatform];

  const containerVariants: Variants = {
    hidden: {},
    visible: { transition: { staggerChildren: reduce ? 0 : 0.1 } },
  };
  const itemVariants: Variants = {
    hidden: { opacity: 0, y: 20 },
    visible: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE } },
  };

  return (
    <section className="min-h-screen bg-paper px-6 py-20 lg:px-10">
      <div className="mx-auto max-w-7xl">
        <motion.div variants={containerVariants} initial="hidden" animate="visible">
          {/* Header */}
          <motion.div variants={itemVariants} className="mb-12">
            <div className="mb-4 flex items-center gap-3">
              <span className="h-2 w-2 rounded-full bg-gold" />
              <span className="font-display text-xs font-semibold uppercase tracking-[0.25em] text-gold">
                A/B Compare Results
              </span>
            </div>
            <h2 className="font-display text-4xl font-bold uppercase leading-tight text-ink sm:text-5xl">
              Variant{' '}
              <span style={{ background: 'linear-gradient(135deg,#F2D38A,#D4A84F)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', backgroundClip: 'text' }}>
                {winnerLabel}
              </span>{' '}
              Wins
            </h2>
            <p className="mt-3 max-w-xl font-body text-base text-ink/50">
              Side-by-side prediction across {variants.length} variants on {selectedPlatforms.join(', ')}.
            </p>
          </motion.div>

          {/* 01 — Side-by-side score cards */}
          <motion.div variants={itemVariants}>
            <Reveal>
              <div className="flex items-center gap-4 mb-6">
                <OutlineNumber className="text-[48px] leading-none">01</OutlineNumber>
                <h3 className="font-display text-2xl font-bold uppercase tracking-tight text-ink">Performance Forecast</h3>
              </div>
            </Reveal>
            <div className={`grid gap-6 ${variants.length === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-2'}`}>
              {variants.map((variant, idx) => {
                const varLabel = ['A','B','C'][idx];
                const isWinner = winnerLabel === varLabel;
                return (
                  <motion.div
                    key={variant._id}
                    variants={itemVariants}
                    className={`relative rounded-2xl border-2 p-6 ${
                      isWinner
                        ? 'border-gold bg-ink text-paper shadow-[0_0_32px_rgba(212,168,79,0.18)]'
                        : 'border-ink/10 bg-white'
                    }`}
                  >
                    {isWinner && (
                      <span className="absolute -top-3 left-6 rounded-full bg-gold px-3 py-1 font-display text-xs font-bold uppercase tracking-wide text-ink">
                        ✦ Recommended
                      </span>
                    )}
                    <p className={`mb-1 font-display text-xs font-bold uppercase tracking-widest ${isWinner ? 'text-gold' : 'text-ink/40'}`}>
                      Variant {varLabel}
                    </p>
                    <p className={`mb-5 truncate font-body text-xs ${isWinner ? 'text-paper/50' : 'text-ink/40'}`}>
                      {variant.fileName ?? `Variant ${varLabel}`}
                    </p>
                    {selectedPlatforms.map(p => {
                      const s = variant.platform_scores[p];
                      if (!s) return null;
                      return (
                        <div key={p} className="mb-4">
                          <p className={`mb-2 font-display text-xs uppercase tracking-wider ${isWinner ? 'text-paper/40' : 'text-ink/40'}`}>{p}</p>
                          <div className="grid grid-cols-3 gap-2 text-center">
                            {([['CTR', `${s.ctrScore.toFixed(1)}%`], ['Engagement', `${s.engagementScore.toFixed(0)}`], ['Conversion', `${s.conversionScore.toFixed(1)}%`]] as [string,string][]).map(([label, val]) => (
                              <div key={label} className={`rounded-lg p-2 ${isWinner ? 'bg-white/10' : 'bg-ink/5'}`}>
                                <p className={`font-body text-xs ${isWinner ? 'text-paper/50' : 'text-ink/40'}`}>{label}</p>
                                <p className={`font-display text-lg font-bold ${isWinner ? 'text-gold' : 'text-ink'}`}>{val}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                    <div className="mt-3">
                      <p className={`font-body text-xs ${isWinner ? 'text-paper/40' : 'text-ink/40'}`}>
                        Confidence: <span className={`font-semibold ${isWinner ? 'text-paper' : 'text-ink'}`}>{variant.confidence}</span>
                      </p>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </motion.div>

          {/* 02 — Compliance Check */}
          <div className="mt-20">
            <Reveal>
              <div className="flex items-center gap-4 mb-6">
                <OutlineNumber className="text-[48px] leading-none">02</OutlineNumber>
                <h3 className="font-display text-2xl font-bold uppercase tracking-tight text-ink">
                  Compliance Check
                </h3>
              </div>
            </Reveal>
            <div className={`grid gap-6 ${variants.length === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-2'}`}>
              {variants.map((variant, idx) => {
                const varLabel = ['A','B','C'][idx];
                const isWinner = winnerLabel === varLabel;
                return (
                  <motion.div key={variant._id} variants={itemVariants} className="space-y-4">
                    <h4 className={`font-display text-lg font-bold uppercase tracking-wide ${isWinner ? 'text-gold' : 'text-ink'}`}>Variant {varLabel}</h4>
                    {!variant.compliance_flags || variant.compliance_flags.length === 0 ? (
                      <div className="rounded-xl border-2 border-mint/40 bg-mint/5 p-4">
                        <div className="flex items-center gap-2">
                          <CheckCircle2 className="h-4 w-4 text-mint" />
                          <p className="font-body text-xs font-semibold text-ink/70">No major risks</p>
                        </div>
                      </div>
                    ) : (
                      variant.compliance_flags.map((flag, fIdx) => {
                        const colors = {
                          'info': 'border-mint/40 bg-mint/5 text-mint',
                          'warning': 'border-mustard/40 bg-mustard/5 text-mustard',
                          'likely-issue': 'border-coral/40 bg-coral/5 text-coral'
                        };
                        const Icon = flag.severity === 'info' ? CheckCircle2 : AlertTriangle;
                        return (
                          <div key={fIdx} className={`rounded-xl border-2 p-4 ${colors[flag.severity].split(' ').slice(0,2).join(' ')}`}>
                            <div className="flex items-start gap-2">
                              <Icon className={`mt-0.5 h-4 w-4 flex-shrink-0 ${colors[flag.severity].split(' ')[2]}`} />
                              <div>
                                <span className={`inline-block mb-1 rounded-full px-2 py-0.5 font-display text-[9px] font-bold uppercase tracking-wider ${colors[flag.severity].replace('border-','bg-').replace('/40','/20').split(' ').slice(0,1)[0]} ${colors[flag.severity].split(' ')[2]}`}>
                                  {flag.severity.replace('-', ' ')}
                                </span>
                                <p className="font-body text-xs font-semibold text-ink leading-snug">{flag.message}</p>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </motion.div>
                );
              })}
            </div>
          </div>

          {/* 03 — Why the winner wins */}
          {decisiveDifferences.length > 0 && (
            <div className="mt-20">
              <Reveal>
                <div className="flex items-center gap-4 mb-6">
                  <OutlineNumber className="text-[48px] leading-none">03</OutlineNumber>
                  <h3 className="font-display text-2xl font-bold uppercase tracking-tight text-ink">
                    Why Variant {winnerLabel} Wins
                  </h3>
                </div>
              </Reveal>
              <div className="space-y-3">
                {decisiveDifferences.map((diff, i) => (
                  <Reveal key={i} delay={i * 0.08}>
                    <div className="flex gap-4 rounded-xl border border-ink/10 bg-white p-5">
                      <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-gold font-display text-xs font-bold text-ink">
                        {i + 1}
                      </span>
                      <p className="font-body text-sm leading-relaxed text-ink/70">{diff}</p>
                    </div>
                  </Reveal>
                ))}
              </div>
            </div>
          )}

          {/* 04 — Verdicts per platform */}
          {Object.keys(verdict).length > 0 && (
            <div className="mt-20">
              <Reveal>
                <div className="flex items-center gap-4 mb-6">
                  <OutlineNumber className="text-[48px] leading-none">04</OutlineNumber>
                  <h3 className="font-display text-2xl font-bold uppercase tracking-tight text-ink">Platform Verdict</h3>
                </div>
              </Reveal>
              <div className="grid gap-4 md:grid-cols-2">
                {Object.entries(verdict).map(([platform, text]) => (
                  <Reveal key={platform}>
                    <div className="rounded-xl border border-ink/10 bg-white p-6">
                      <p className="mb-2 font-display text-xs font-bold uppercase tracking-widest text-gold">{platform}</p>
                      <p className="font-body text-sm leading-relaxed text-ink/70">{text}</p>
                    </div>
                  </Reveal>
                ))}
              </div>
            </div>
          )}

          {/* Actions */}
          <Reveal delay={0.15}>
            <div className="mt-16 flex flex-wrap items-center gap-4">
              <button
                onClick={handleDownloadReport}
                disabled={isDownloading}
                className="inline-flex items-center gap-2 rounded-full border-2 border-gold bg-gold px-7 py-3.5 font-display text-sm font-semibold uppercase tracking-wide text-ink transition-all hover:bg-champagne disabled:opacity-50"
              >
                {isDownloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                {isDownloading ? 'Generating...' : 'Download Compare Report'}
              </button>
              <button
                onClick={onReset}
                className="btn-micro inline-flex items-center gap-2 rounded-full border-2 border-ink bg-ink px-7 py-3.5 font-display text-sm font-semibold uppercase tracking-wide text-paper transition-colors hover:bg-transparent hover:text-ink"
              >
                <RotateCcw className="h-4 w-4" />
                New Comparison
              </button>
            </div>
          </Reveal>
        </motion.div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Upload Zone
// ---------------------------------------------------------------------------

interface UploadZoneProps {
  file: UploadedFile | null;
  dragging: boolean;
  inputRef: React.RefObject<HTMLInputElement>;
  onDragOver: (e: React.DragEvent) => void;
  onDragLeave: () => void;
  onDrop: (e: React.DragEvent) => void;
  onSelect: (f: File) => void;
  onRemove: () => void;
  onAnalyze: () => void;
  formatSize: (b: number) => string;
  isVideo: boolean;
}

function UploadZone({
  file,
  dragging,
  inputRef,
  onDragOver,
  onDragLeave,
  onDrop,
  onSelect,
  onRemove,
  onAnalyze,
  formatSize,
  isVideo,
}: UploadZoneProps) {
  return (
    <div>
      <input
        ref={inputRef}
        type="file"
        accept="video/mp4,video/quicktime,image/jpeg,image/png,.mp4,.mov,.jpg,.jpeg,.png"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onSelect(f);
          e.target.value = '';
        }}
      />

      {!file ? (
        <div
          role="button"
          tabIndex={0}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click(); }}
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
          className={`flex min-h-[280px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-12 text-center transition-colors duration-200 ${
            dragging
              ? 'border-coral bg-coral/5'
              : 'border-paper/20 hover:border-paper/40 bg-white/[0.02]'
          }`}
        >
          <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full border-2 border-paper/20">
            <UploadCloud className="h-8 w-8 text-coral" strokeWidth={1.8} />
          </div>
          <p className="font-display text-lg font-semibold uppercase tracking-wide text-paper">
            Drop your ad here
          </p>
          <p className="mt-2 font-body text-sm text-paper/40">
            or <span className="text-coral underline underline-offset-2">browse files</span>
          </p>
          <p className="mt-6 font-body text-xs text-paper/30">
            MP4, MOV, JPG or PNG — max 100MB
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border-2 border-paper/20 bg-white/[0.03] p-6">
          <div className="flex items-start gap-4">
            {/* Thumbnail */}
            <div className="relative h-24 w-32 flex-shrink-0 overflow-hidden rounded-lg border border-paper/10 bg-ink">
              {isVideo ? (
                <>
                  <video src={file.url} className="h-full w-full object-cover" />
                  <div className="absolute inset-0 flex items-center justify-center bg-ink/40">
                    <FileVideo className="h-8 w-8 text-paper/60" />
                  </div>
                </>
              ) : (
                <img src={file.url} alt={file.name} className="h-full w-full object-cover" />
              )}
            </div>

            {/* File info */}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                {isVideo ? (
                  <FileVideo className="h-4 w-4 flex-shrink-0 text-coral" />
                ) : (
                  <FileImage className="h-4 w-4 flex-shrink-0 text-mint" />
                )}
                <p className="truncate font-body text-sm font-medium text-paper">{file.name}</p>
              </div>
              <p className="mt-1 font-body text-xs text-paper/40">{formatSize(file.size)}</p>
              <p className="mt-0.5 font-body text-xs text-paper/30 capitalize">
                {isVideo ? 'Video file' : 'Image file'}
              </p>
            </div>

            {/* Remove */}
            <button
              onClick={onRemove}
              className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full border border-paper/20 text-paper/50 transition-colors hover:border-coral hover:text-coral"
              aria-label="Remove file"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Analyze button */}
          <button
            onClick={onAnalyze}
            className="btn-micro mt-6 flex w-full items-center justify-center gap-2 rounded-full border-2 border-coral bg-coral px-7 py-4 font-display text-sm font-semibold uppercase tracking-wide text-ink transition-colors hover:bg-transparent hover:text-coral"
          >
            <Sparkles className="h-4 w-4" />
            Analyze Ad
          </button>
        </div>
      )}

      {!file && (
        <p className="mt-4 text-center font-body text-xs text-paper/30">
          MP4, MOV, JPG or PNG — max 100MB
        </p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Analyzing State
// ---------------------------------------------------------------------------

function AnalyzingState({ file, stepIndex, isVideo }: { file: UploadedFile; stepIndex: number; isVideo: boolean }) {
  const reduce = useReducedMotion();

  return (
    <div className="rounded-2xl border-2 border-paper/20 bg-white/[0.03] p-6">
      {/* Scanning preview */}
      <div className="relative h-48 overflow-hidden rounded-xl border border-paper/10 bg-ink">
        {isVideo ? (
          <video src={file.url} className="h-full w-full object-cover opacity-60" muted loop autoPlay playsInline />
        ) : (
          <img src={file.url} alt={file.name} className="h-full w-full object-cover opacity-60" />
        )}

        {/* Scan line */}
        {!reduce && (
          <motion.div
            className="absolute left-0 right-0 h-1 bg-coral"
            style={{ boxShadow: '0 0 20px 4px rgba(244,128,90,0.6)' }}
            initial={{ top: '0%' }}
            animate={{ top: ['0%', '100%', '0%'] }}
            transition={{ duration: 2, repeat: Infinity, ease: 'linear' }}
          />
        )}

        {/* Overlay grid */}
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-ink/60" />

        {/* Status */}
        <div className="absolute bottom-4 left-4 flex items-center gap-3">
          <Loader2 className="h-5 w-5 animate-spin text-coral" />
          <div>
            <p className="font-display text-xs font-semibold uppercase tracking-wide text-paper">
              Analyzing
            </p>
            <motion.p
              key={stepIndex}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, ease: EASE }}
              className="font-body text-sm text-paper/60"
            >
              {ANALYSIS_STEPS[stepIndex]}
            </motion.p>
          </div>
        </div>
      </div>

      {/* Progress dots */}
      <div className="mt-5 flex items-center justify-center gap-2">
        {ANALYSIS_STEPS.map((_, i) => (
          <div
            key={i}
            className={`h-2 rounded-full transition-colors duration-300 ${
              i <= stepIndex ? 'bg-coral w-8' : 'bg-paper/15 w-2'
            }`}
          />
        ))}
      </div>

      <p className="mt-4 text-center font-body text-xs text-paper/30">
        AdVision AI is processing your creative. This takes a few seconds.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Results Section
// ---------------------------------------------------------------------------

function ResultsSection({
  file,
  formatSize,
  isVideo,
  onReset,
  result,
  selectedPlatforms,
}: {
  file: UploadedFile | null;
  formatSize: (b: number) => string;
  isVideo: boolean;
  onReset: () => void;
  result: AnalysisResult;
  selectedPlatforms: string[];
}) {
  const reduce = useReducedMotion();
  const [showScores, setShowScores] = useState(false);
  const [activeTab, setActiveTab] = useState(selectedPlatforms[0]);
  const [isDownloading, setIsDownloading] = useState(false);

  // AI Suggestion states
  const [isGeneratingSuggestion, setIsGeneratingSuggestion] = useState(!result.ai_suggestion);
  const [suggestionError, setSuggestionError] = useState('');
  const [aiSuggestion, setAiSuggestion] = useState(result.ai_suggestion || '');
  const [aiPrompt, setAiPrompt] = useState(result.ai_edit_prompt || '');
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setShowScores(true), 100);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!aiSuggestion && !aiPrompt) {
      generateSuggestion(false);
    }
  }, [result._id]);

  const generateSuggestion = async (force: boolean) => {
    setIsGeneratingSuggestion(true);
    setSuggestionError('');
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 90000); // 90s — Gemini can be slow
    try {
      const data = await apiFetch<{ suggestion: string; prompt: string }>(`/api/analyze/${result._id}/suggest`, {
        method: 'POST',
        body: { force },
        // Pass signal via fetch's RequestInit (apiFetch spreads 'rest' into the fetch call)
        signal: controller.signal as AbortSignal,
      } as any);
      clearTimeout(timeoutId);
      setAiSuggestion(data.suggestion);
      setAiPrompt(data.prompt);
    } catch (err: any) {
      clearTimeout(timeoutId);
      console.error('AI Suggestion error:', err);
      if (err.name === 'AbortError' || err.message?.includes('aborted') || err.message?.includes('abort')) {
        setSuggestionError('Timed out — Gemini is busy. Click "Try Again" to retry.');
      } else {
        setSuggestionError(`Failed: ${err.message || 'Unknown error'}`);
      }
    } finally {
      setIsGeneratingSuggestion(false);
    }
  };

  const handleDownloadReport = async () => {
    try {
      setIsDownloading(true);
      const token = getToken();
      const res = await fetch(`${API_BASE}/api/analyze/${result._id}/report`, {
        headers: {
          'Authorization': token ? `Bearer ${token}` : ''
        }
      });
      
      const contentType = res.headers.get('content-type');
      if (!res.ok || contentType?.includes('application/json')) {
        let msg = res.statusText;
        try {
          const json = await res.json();
          if (json.message) msg = json.message;
        } catch (e) {
          // ignore
        }
        throw new Error(`${res.status === 401 ? '401 Unauthorized' : res.status} — ${msg}`);
      }
      
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.style.display = 'none';
      a.href = url;
      const nameParts = file?.name.split('.') || ['ad'];
      if (nameParts.length > 1) nameParts.pop();
      const baseName = nameParts.join('.');
      
      a.download = `AdVision-Report-${baseName}-${new Date().toISOString().split('T')[0]}.pdf`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err: any) {
      console.error('Download report error:', err);
      alert(`Failed to download report: ${err.message}`);
    } finally {
      setIsDownloading(false);
    }
  };

  const container: Variants = {
    hidden: {},
    visible: { transition: { staggerChildren: reduce ? 0 : 0.12, delayChildren: 0.1 } },
  };

  const item: Variants = {
    hidden: { opacity: 0, y: 30 },
    visible: { opacity: 1, y: 0, transition: { duration: 0.45, ease: EASE } },
  };

  const activeScores = result.platform_scores[activeTab] || { ctrScore: 0, engagementScore: 0, conversionScore: 0 };

  return (
    <div>
      {/* Score cards — still on black for transition, then white section below */}
      <section className="relative overflow-hidden bg-ink px-6 pb-16 pt-36 lg:px-10 lg:pb-20 lg:pt-44">
        <div className="mx-auto max-w-7xl">
          <Reveal>
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 mb-8">
              <div>
                <div className="mb-4 flex items-center gap-3">
                  <span className="h-2 w-2 rounded-full bg-mint" />
                  <span className="font-display text-xs font-semibold uppercase tracking-[0.25em] text-mint">
                    Analysis complete
                  </span>
                </div>
                <h2 className="font-display text-3xl font-bold uppercase leading-[0.95] tracking-tight text-paper sm:text-4xl lg:text-5xl">
                  Here's your forecast
                </h2>
              </div>
              <div className="bg-white/5 px-4 py-2 rounded-full border border-white/10">
                <p className="font-body text-xs text-paper/70">
                  Prediction confidence: <span className="font-semibold text-paper capitalize">{result.confidence}</span>
                </p>
              </div>
            </div>

            {selectedPlatforms.length > 1 && (
              <div className="flex flex-wrap gap-2 mb-8">
                {selectedPlatforms.map(p => (
                  <button
                    key={p}
                    onClick={() => {
                      setShowScores(false);
                      setActiveTab(p);
                      setTimeout(() => setShowScores(true), 50);
                    }}
                    className={`btn-micro rounded-full border-2 px-5 py-2 font-display text-xs font-semibold uppercase tracking-wide transition-colors ${
                      activeTab === p
                        ? 'border-mint bg-mint text-ink'
                        : 'border-paper/20 bg-transparent text-paper/60 hover:border-paper/40'
                    }`}
                  >
                    {PLATFORMS.find(plat => plat.id === p)?.label || p}
                  </button>
                ))}
              </div>
            )}
          </Reveal>

          {/* Score cards */}
          <motion.div
            key={activeTab} // Force re-animation on tab change
            className="grid gap-6 md:grid-cols-3"
            variants={container}
            initial="hidden"
            animate="visible"
          >
            <motion.div variants={item}>
              <ScoreCard
                label="Predicted CTR"
                value={activeScores.ctrScore}
                suffix="%"
                color="coral"
                decimals={1}
                start={showScores}
              />
            </motion.div>
            <motion.div variants={item}>
              <ScoreCard
                label="Engagement Score"
                value={activeScores.engagementScore}
                suffix="%"
                color="mustard"
                decimals={0}
                start={showScores}
              />
            </motion.div>
            <motion.div variants={item}>
              <ScoreCard
                label="Conversion Probability"
                value={activeScores.conversionScore}
                suffix="%"
                color="mint"
                decimals={1}
                start={showScores}
              />
            </motion.div>
          </motion.div>
        </div>
      </section>

      {/* White results detail section */}
      <section className="relative overflow-hidden bg-paper px-6 py-24 lg:px-10 lg:py-32">
        <div className="mx-auto max-w-7xl">
          {/* 01 — Suggested Hashtags */}
          <div>
            <Reveal>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-5">
                <OutlineNumber className="text-[40px] leading-none sm:text-[64px] lg:text-[72px]">
                  01
                </OutlineNumber>
                <div>
                  <h3 className="font-display text-2xl font-bold uppercase tracking-tight text-ink sm:text-3xl lg:text-4xl">
                    Suggested hashtags
                  </h3>
                  <p className="mt-2 max-w-xl font-body text-sm text-ink/50">
                    AI-generated tags tuned to your creative and target audience.
                  </p>
                </div>
              </div>
            </Reveal>

            <HashtagRow hashtags={result.hashtags} />
          </div>

          {/* 02 — Compliance Check */}
          <div className="mt-20">
            <Reveal>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-5">
                <OutlineNumber className="text-[40px] leading-none sm:text-[64px] lg:text-[72px]">
                  02
                </OutlineNumber>
                <div>
                  <h3 className="font-display text-2xl font-bold uppercase tracking-tight text-ink sm:text-3xl lg:text-4xl">
                    Compliance Check
                  </h3>
                  <p className="mt-2 max-w-xl font-body text-sm text-ink/50">
                    Platform policy and approval risk assessment.
                  </p>
                </div>
              </div>
            </Reveal>

            <motion.div
              className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3"
              variants={container}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, margin: '0px 0px -10% 0px' }}
            >
              {!result.compliance_flags || result.compliance_flags.length === 0 ? (
                <motion.div variants={item} className="rounded-xl border-2 border-mint/40 bg-mint/5 p-5 md:col-span-2 lg:col-span-3">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="mt-0.5 h-5 w-5 flex-shrink-0 text-mint" />
                    <p className="font-body text-sm leading-relaxed text-ink/70 font-semibold">No major compliance risks detected.</p>
                  </div>
                </motion.div>
              ) : (
                result.compliance_flags.map((flag, idx) => {
                  const colors = {
                    'info': 'border-mint/40 bg-mint/5 text-mint',
                    'warning': 'border-mustard/40 bg-mustard/5 text-mustard',
                    'likely-issue': 'border-coral/40 bg-coral/5 text-coral'
                  };
                  const Icon = flag.severity === 'info' ? CheckCircle2 : AlertTriangle;
                  return (
                    <motion.div
                      key={idx}
                      variants={item}
                      className={`rounded-xl border-2 p-5 ${colors[flag.severity].split(' ').slice(0,2).join(' ')}`}
                    >
                      <div className="flex items-start gap-3">
                        <Icon className={`mt-0.5 h-5 w-5 flex-shrink-0 ${colors[flag.severity].split(' ')[2]}`} />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap mb-1">
                            <span className={`inline-flex items-center rounded-full px-2 py-0.5 font-display text-[10px] font-bold uppercase tracking-wider ${colors[flag.severity].replace('border-','bg-').replace('/40','/20').split(' ').slice(0,1)[0]} ${colors[flag.severity].split(' ')[2]}`}>
                              {flag.severity.replace('-', ' ')}
                            </span>
                            <span className="font-mono text-[10px] text-ink/40 uppercase">
                              {flag.platforms.join(', ')}
                            </span>
                          </div>
                          <p className="font-body text-sm font-semibold text-ink leading-snug">{flag.message}</p>
                          <p className="mt-2 font-body text-xs leading-relaxed text-ink/60 border-t border-ink/10 pt-2">
                            <span className="font-semibold text-ink/80">Fix:</span> {flag.fix}
                          </p>
                        </div>
                      </div>
                    </motion.div>
                  );
                })
              )}
            </motion.div>
          </div>

          {/* 03 — What's Working */}
          <div className="mt-20">
            <Reveal>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-5">
                <OutlineNumber className="text-[40px] leading-none sm:text-[64px] lg:text-[72px]">
                  03
                </OutlineNumber>
                <div>
                  <h3 className="font-display text-2xl font-bold uppercase tracking-tight text-ink sm:text-3xl lg:text-4xl">
                    What's working
                  </h3>
                  <p className="mt-2 max-w-xl font-body text-sm text-ink/50">
                    Creative strengths the model detected in your ad.
                  </p>
                </div>
              </div>
            </Reveal>

            <motion.div
              className="mt-8 grid gap-4 md:grid-cols-3"
              variants={container}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, margin: '0px 0px -10% 0px' }}
            >
              {result.whatsWorking.map((strength) => (
                <motion.div
                  key={strength}
                  variants={item}
                  className="rounded-xl border-2 border-mint/40 bg-mint/5 p-5"
                >
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="mt-0.5 h-5 w-5 flex-shrink-0 text-mint" />
                    <p className="font-body text-sm leading-relaxed text-ink/70">{strength}</p>
                  </div>
                </motion.div>
              ))}
            </motion.div>
          </div>

          {/* 04 — What to Fix */}
          <div className="mt-20">
            <Reveal>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-5">
                <OutlineNumber className="text-[40px] leading-none sm:text-[64px] lg:text-[72px]">
                  04
                </OutlineNumber>
                <div>
                  <h3 className="font-display text-2xl font-bold uppercase tracking-tight text-ink sm:text-3xl lg:text-4xl">
                    What to fix
                  </h3>
                  <p className="mt-2 max-w-xl font-body text-sm text-ink/50">
                    Issues to address before launch, with actionable suggestions.
                  </p>
                </div>
              </div>
            </Reveal>

            <motion.div
              className="mt-8 grid gap-4 md:grid-cols-3"
              variants={container}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, margin: '0px 0px -10% 0px' }}
            >
              {result.whatsWrong.map((fix, idx) => (
                <motion.div
                  key={fix.problem}
                  variants={item}
                  className="rounded-xl border-2 border-coral/40 bg-coral/5 p-5"
                >
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="mt-0.5 h-5 w-5 flex-shrink-0 text-coral" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-body text-sm font-semibold text-ink">{fix.problem}</p>
                        {idx === 0 && (
                          <span className="inline-flex items-center rounded-full bg-coral/20 px-2 py-0.5 font-display text-[10px] font-bold uppercase tracking-wider text-coral">
                            Highest Impact
                          </span>
                        )}
                      </div>
                      <p className="mt-1 font-body text-xs leading-relaxed text-ink/50">
                        <ArrowRight className="mr-1 inline h-3 w-3 text-coral" />
                        {fix.fix}
                      </p>
                      {fix.impact_score != null && fix.impact_score > 0 && (
                        <div className="mt-2 flex items-center gap-1.5">
                          <span className="font-body text-[10px] text-ink/30">Impact</span>
                          <div className="h-1 w-16 overflow-hidden rounded-full bg-ink/10">
                            <div
                              className="h-full rounded-full bg-coral"
                              style={{ width: `${Math.min(fix.impact_score * 3.5, 100)}%` }}
                            />
                          </div>
                          <span className="font-mono text-[10px] text-coral">{fix.impact_score.toFixed(1)}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </motion.div>
              ))}
            </motion.div>
          </div>

          {/* 05 — Improve Your Reach (AI) */}
          <div className="mt-20">
            <Reveal>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center justify-between sm:gap-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-5">
                  <OutlineNumber className="text-[40px] leading-none sm:text-[64px] lg:text-[72px]">
                    05
                  </OutlineNumber>
                  <div>
                    <h3 className="flex items-center gap-2 font-display text-2xl font-bold uppercase tracking-tight text-ink sm:text-3xl lg:text-4xl">
                      <Sparkles className="h-6 w-6 text-mint" />
                      Improve Your Reach
                    </h3>
                    <p className="mt-2 max-w-xl font-body text-sm text-ink/50">
                      AI-generated editing instructions based on your specific creative metrics.
                    </p>
                  </div>
                </div>
                {aiSuggestion && (
                  <button
                    onClick={() => generateSuggestion(true)}
                    disabled={isGeneratingSuggestion}
                    className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink/40 transition-colors hover:text-ink disabled:opacity-50"
                  >
                    <RotateCcw className={`h-3.5 w-3.5 ${isGeneratingSuggestion ? 'animate-spin' : ''}`} />
                    Regenerate
                  </button>
                )}
              </div>
            </Reveal>

            <motion.div
              className="mt-8 rounded-xl border-2 border-mint/20 bg-ink p-6 lg:p-8"
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '0px 0px -10% 0px' }}
              transition={{ duration: 0.5, ease: EASE }}
            >
              {isGeneratingSuggestion && !aiSuggestion ? (
                <div className="animate-pulse space-y-4">
                  <div className="h-4 w-3/4 rounded bg-white/10" />
                  <div className="h-4 w-5/6 rounded bg-white/10" />
                  <div className="h-4 w-2/3 rounded bg-white/10" />
                  <div className="mt-6 h-24 w-full rounded bg-white/5" />
                </div>
              ) : suggestionError ? (
                <div className="flex flex-col items-center justify-center py-6">
                  <AlertTriangle className="mb-2 h-8 w-8 text-coral/50" />
                  <p className="font-body text-sm text-paper/60">{suggestionError}</p>
                  <button
                    onClick={() => generateSuggestion(true)}
                    className="mt-4 text-xs font-semibold uppercase tracking-wider text-coral hover:underline"
                  >
                    Try Again
                  </button>
                </div>
              ) : (
                <>
                  <p className="font-body text-sm leading-relaxed text-paper/80 sm:text-base">
                    {aiSuggestion}
                  </p>
                  
                  {aiPrompt && (
                    <div className="relative mt-6 rounded-lg border border-white/10 bg-white/5 p-4 pl-12">
                      <Sparkles className="absolute left-4 top-4 h-5 w-5 text-mint/60" />
                      <p className="font-mono text-sm leading-relaxed text-paper/70 whitespace-pre-wrap">
                        {aiPrompt}
                      </p>
                      
                      <div className="mt-4 flex justify-end">
                        <button
                          onClick={() => {
                            navigator.clipboard?.writeText(aiPrompt).catch(() => {});
                            setCopiedPrompt(true);
                            setTimeout(() => setCopiedPrompt(false), 2000);
                          }}
                          className="group flex items-center gap-2 rounded-full border border-white/20 bg-white/10 py-1.5 pl-3 pr-1.5 transition-colors hover:bg-white/20"
                        >
                          <span className="font-body text-xs font-medium text-paper">
                            {copiedPrompt ? 'Copied!' : 'Copy prompt'}
                          </span>
                          <div className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-black/20 text-paper transition-colors group-hover:bg-black/40">
                            {copiedPrompt ? (
                              <Check className="h-3 w-3 text-mint" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                          </div>
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </motion.div>
          </div>

          {/* 06 — Ask the AI (Inline Chat) */}
          <div className="mt-20">
            <Reveal>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-5">
                <OutlineNumber className="text-[40px] leading-none sm:text-[64px] lg:text-[72px]">
                  06
                </OutlineNumber>
                <div>
                  <h3 className="flex items-center gap-2 font-display text-2xl font-bold uppercase tracking-tight text-ink sm:text-3xl lg:text-4xl">
                    <MessageSquare className="h-6 w-6 text-coral" />
                    Ask the AI
                  </h3>
                  <p className="mt-2 max-w-xl font-body text-sm text-ink/50">
                    Chat with Gemini about your ad results — get deeper insights and specific advice.
                  </p>
                </div>
              </div>
            </Reveal>
            <InlineChat result={result} />
          </div>

          {/* 07 — Creative Metrics */}
          {result.evaluation_metrics && Object.keys(result.evaluation_metrics).length > 0 && (
            <div className="mt-20">
              <Reveal>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-5">
                  <OutlineNumber className="text-[40px] leading-none sm:text-[64px] lg:text-[72px]">
                    07
                  </OutlineNumber>
                  <div>
                    <h3 className="font-display text-2xl font-bold uppercase tracking-tight text-ink sm:text-3xl lg:text-4xl">
                      Creative Metrics
                    </h3>
                    <p className="mt-2 max-w-xl font-body text-sm text-ink/50">
                      Actual measured attributes of your creative — the numbers behind the prediction.
                    </p>
                  </div>
                </div>
              </Reveal>

              <motion.div
                className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
                variants={container}
                initial="hidden"
                whileInView="visible"
                viewport={{ once: true, margin: '0px 0px -10% 0px' }}
              >
                {Object.entries(result.evaluation_metrics)
                  .filter(([, m]) => m.value !== 'N/A (image)')
                  .map(([key, metric]) => (
                    <motion.div
                      key={key}
                      variants={item}
                      className={`rounded-xl border-2 p-4 ${
                        metric.status === 'good'
                          ? 'border-mint/40 bg-mint/5'
                          : metric.status === 'warn_low' || metric.status === 'warn_high'
                          ? 'border-coral/30 bg-coral/5'
                          : 'border-ink/10 bg-white'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-body text-xs text-ink/40 uppercase tracking-wide">{metric.label}</p>
                        <span className={`h-2 w-2 mt-0.5 flex-shrink-0 rounded-full ${
                          metric.status === 'good' ? 'bg-mint'
                          : metric.status === 'warn_low' || metric.status === 'warn_high' ? 'bg-coral'
                          : 'bg-ink/20'
                        }`} />
                      </div>
                      <p className={`mt-1.5 font-display text-base font-bold ${
                        metric.status === 'good' ? 'text-mint'
                        : metric.status === 'warn_low' || metric.status === 'warn_high' ? 'text-coral'
                        : 'text-ink'
                      }`}>
                        {metric.value}
                      </p>
                    </motion.div>
                  ))}
              </motion.div>
            </div>
          )}

          {/* Closing buttons */}
          <Reveal delay={0.15}>
            <div className="mt-16 flex flex-wrap items-center gap-4">
              <button
                onClick={handleDownloadReport}
                disabled={isDownloading}
                className="inline-flex items-center gap-2 rounded-full border-2 border-ink bg-transparent px-7 py-3.5 font-display text-sm font-semibold uppercase tracking-wide text-ink transition-colors hover:bg-ink hover:text-paper disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isDownloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                {isDownloading ? 'Generating...' : 'Download Full Report'}
              </button>
              <button
                onClick={onReset}
                className="btn-micro inline-flex items-center gap-2 rounded-full border-2 border-ink bg-ink px-7 py-3.5 font-display text-sm font-semibold uppercase tracking-wide text-paper transition-colors hover:bg-transparent hover:text-ink"
              >
                <RotateCcw className="h-4 w-4" />
                Analyze Another Ad
              </button>
            </div>
          </Reveal>

          {/* File preview strip */}
          {file && (
            <Reveal delay={0.2}>
              <div className="mt-12 flex items-center gap-3 rounded-xl border border-ink/10 bg-white p-3">
                <div className="h-12 w-16 flex-shrink-0 overflow-hidden rounded-md bg-paper">
                  {isVideo ? (
                    <video src={file.url} className="h-full w-full object-cover" muted />
                  ) : (
                    <img src={file.url} alt={file.name} className="h-full w-full object-cover" />
                  )}
                </div>
                <p className="truncate font-body text-xs text-ink/50">
                  {file.name} · {formatSize(file.size)}
                </p>
              </div>
            </Reveal>
          )}
        </div>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Inline Chat (embedded in results page, pre-seeded with analysis context)
// ---------------------------------------------------------------------------

interface InlineChatMessage {
  role: 'user' | 'model';
  text: string;
}

function InlineChat({ result }: { result: AnalysisResult }) {
  const [messages, setMessages] = useState<InlineChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSeeding, setIsSeeding] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Build a rich context summary from the analysis to send as first message
  const buildContextSummary = () => {
    const platformSummary = Object.entries(result.platform_scores)
      .map(([p, s]) => `${p}: CTR ${s.ctrScore}%, Engagement ${s.engagementScore}%, Conversion ${s.conversionScore}%`)
      .join(' | ');

    const fixes = result.whatsWrong.slice(0, 3).map((f) => `- ${f.problem}: ${f.fix}`).join('\n');
    const strengths = result.whatsWorking.slice(0, 3).join(', ');

    return `Here is an AdVision AI analysis for an ad with ${result.confidence} confidence.\n\nPlatform Scores: ${platformSummary}\n\nTop Strengths: ${strengths}\n\nTop Issues:\n${fixes}\n\nBased on this specific analysis, give a 2-3 sentence summary of the most important insight and one concrete next step the advertiser should take. Be direct and specific.`;
  };

  const startChat = async () => {
    setHasStarted(true);
    setIsSeeding(true);
    try {
      const data = await apiFetch<{ text: string }>('/api/chat', {
        method: 'POST',
        body: {
          message: buildContextSummary(),
          history: [],
        } as Record<string, unknown>,
      });
      setMessages([{ role: 'model', text: data.text }]);
    } catch {
      setMessages([{ role: 'model', text: "Hi! I've reviewed your ad analysis. Ask me anything about your results or how to improve your ad's performance." }]);
    } finally {
      setIsSeeding(false);
    }
  };

  useEffect(() => {
    // Reset state if the result ID changes
    setHasStarted(false);
    setMessages([]);
    setInput('');
  }, [result._id]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isLoading) return;

    const userMsg: InlineChatMessage = { role: 'user', text: input.trim() };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setIsLoading(true);

    try {
      // Only pass turns that start from the first user message
      // (skip any leading model-only seeded messages to keep history valid)
      const allMsgs = [...messages, userMsg];
      const firstUserIdx = allMsgs.findIndex((m) => m.role === 'user');
      const historyToSend = firstUserIdx > 0
        ? allMsgs.slice(firstUserIdx, -1) // exclude the current message, it's sent separately
        : allMsgs.slice(0, -1);

      const data = await apiFetch<{ text: string }>('/api/chat', {
        method: 'POST',
        body: {
          message: userMsg.text,
          history: historyToSend,
        } as Record<string, unknown>,
      });
      setMessages((prev) => [...prev, { role: 'model', text: data.text }]);
    } catch (err: any) {
      const errMsg = err?.message ?? 'Unknown error';
      setMessages((prev) => [...prev, { role: 'model', text: `Sorry, something went wrong: ${errMsg}` }]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <motion.div
      className="mt-8 overflow-hidden rounded-2xl border-2 border-ink/10 bg-white"
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.5, ease: EASE }}
    >
      {/* Chat header */}
      <div className="flex items-center gap-3 border-b border-ink/8 bg-ink px-6 py-4">
        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-coral text-ink">
          <Bot className="h-4 w-4" />
        </div>
        <div>
          <p className="font-display text-sm font-semibold text-paper">Gemini AI Assistant</p>
          <p className="font-body text-xs text-paper/50">Powered by your analysis results</p>
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-mint animate-pulse" />
          <span className="font-body text-xs text-paper/50">Live</span>
        </div>
      </div>

      {/* Messages */}
      <div className="flex h-80 flex-col overflow-y-auto bg-ink/[0.02]">
        {!hasStarted ? (
          <div className="flex h-full flex-col items-center justify-center p-6 text-center">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-coral/10 text-coral">
              <Bot className="h-6 w-6" />
            </div>
            <h4 className="mb-2 font-display text-lg font-bold text-ink">Ready to dive deeper?</h4>
            <p className="mb-6 max-w-sm font-body text-sm text-ink/60">
              Start a conversation with Gemini to get personalized advice based on this ad's creative metrics.
            </p>
            <button
              onClick={startChat}
              className="rounded-full bg-coral px-6 py-2.5 font-display text-sm font-bold tracking-wide text-ink transition-transform hover:scale-105 active:scale-95"
            >
              Start Chat with AI
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-4 p-6">
            {isSeeding ? (
              <div className="flex items-start gap-3">
                <div className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-ink text-paper">
                  <Bot className="h-3.5 w-3.5" />
                </div>
                <div className="animate-pulse space-y-2 pt-1">
                  <div className="h-3 w-64 rounded bg-ink/10" />
                  <div className="h-3 w-48 rounded bg-ink/10" />
                  <div className="h-3 w-56 rounded bg-ink/10" />
                </div>
              </div>
            ) : (
              messages.map((msg, idx) => (
                <div key={idx} className={`flex gap-3 ${msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'}`}>
                  <div
                    className={`flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-sm ${
                      msg.role === 'user' ? 'bg-coral text-ink' : 'bg-ink text-paper'
                    }`}
                  >
                    {msg.role === 'user' ? '✦' : <Bot className="h-3.5 w-3.5" />}
                  </div>
                  <div
                    className={`max-w-[80%] rounded-2xl px-4 py-3 font-body text-sm leading-relaxed whitespace-pre-wrap ${
                      msg.role === 'user'
                        ? 'rounded-tr-sm bg-coral/10 text-ink'
                        : 'rounded-tl-sm bg-ink/5 text-ink'
                    }`}
                  >
                    {msg.text}
                  </div>
                </div>
              ))
            )}
            {isLoading && (
              <div className="flex gap-3">
                <div className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-ink text-paper">
                  <Bot className="h-3.5 w-3.5" />
                </div>
                <div className="flex items-center gap-1 rounded-2xl rounded-tl-sm bg-ink/5 px-4 py-3">
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-ink/40 [animation-delay:0ms]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-ink/40 [animation-delay:150ms]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-ink/40 [animation-delay:300ms]" />
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>
        )}
      </div>

      {/* Suggested questions */}
      {hasStarted && messages.length <= 1 && !isSeeding && (
        <div className="flex flex-wrap gap-2 border-t border-ink/8 px-6 py-3">
          {[
            'How can I boost CTR?',
            'What platform should I focus on?',
            'Write a better caption for this ad',
          ].map((q) => (
            <button
              key={q}
              onClick={() => {
                setInput(q);
              }}
              className="rounded-full border border-ink/15 bg-white px-3 py-1.5 font-body text-xs text-ink/60 transition-colors hover:border-coral hover:text-coral"
            >
              {q}
            </button>
          ))}
        </div>
      )}

      {/* Input */}
      <form onSubmit={handleSubmit} className="flex items-center gap-3 border-t border-ink/8 bg-ink/[0.02] px-6 py-4">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask a follow-up question about your ad..."
          disabled={isLoading || isSeeding}
          className="flex-1 rounded-full border border-ink/15 bg-white px-4 py-2.5 font-body text-sm text-ink placeholder:text-ink/30 focus:border-coral focus:outline-none focus:ring-1 focus:ring-coral disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={!input.trim() || isLoading || isSeeding}
          className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-coral text-ink transition-colors hover:bg-coral/90 disabled:opacity-40"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </motion.div>
  );
}

// ---------------------------------------------------------------------------
// Score Card
// ---------------------------------------------------------------------------

const scoreColors = {
  coral: { text: 'text-coral', bar: 'bg-coral' },
  mustard: { text: 'text-mustard', bar: 'bg-mustard' },
  mint: { text: 'text-mint', bar: 'bg-mint' },
};

function ScoreCard({
  label,
  value,
  suffix,
  color,
  decimals,
  start,
}: {
  label: string;
  value: number;
  suffix: string;
  color: 'coral' | 'mustard' | 'mint';
  decimals: number;
  start: boolean;
}) {
  const counted = useCountUp(value, 1000, start, decimals);
  const c = scoreColors[color];
  const pct = Math.min((counted / value) * 100, 100);

  return (
    <div className="rounded-2xl border-2 border-paper/15 bg-white/[0.03] p-6">
      <p className="font-body text-xs uppercase tracking-wider text-paper/40">{label}</p>
      <p className={`mt-2 font-display text-5xl font-bold ${c.text}`}>
        {counted.toFixed(decimals)}
        <span className="text-2xl">{suffix}</span>
      </p>
      {/* Progress bar */}
      <div className="mt-5 h-2 w-full overflow-hidden rounded-full bg-paper/10">
        <motion.div
          className={`h-full rounded-full ${c.bar}`}
          initial={{ width: '0%' }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 1, ease: EASE }}
        />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Hashtag Row
// ---------------------------------------------------------------------------

function HashtagRow({ hashtags }: { hashtags: string[] }) {
  const reduce = useReducedMotion();
  const [copied, setCopied] = useState<string | null>(null);

  const handleCopy = (tag: string) => {
    navigator.clipboard?.writeText(tag).catch(() => {});
    setCopied(tag);
    setTimeout(() => setCopied((prev) => (prev === tag ? null : prev)), 2000);
  };

  const container: Variants = {
    hidden: {},
    visible: { transition: { staggerChildren: reduce ? 0 : 0.06, delayChildren: 0.05 } },
  };

  const item: Variants = {
    hidden: { opacity: 0, y: 16 },
    visible: { opacity: 1, y: 0, transition: { duration: 0.35, ease: EASE } },
  };

  return (
    <motion.div
      className="mt-8 flex flex-wrap gap-3"
      variants={container}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, margin: '0px 0px -10% 0px' }}
    >
      {hashtags.map((tag) => (
        <motion.div
          key={tag}
          variants={item}
          className="group flex items-center gap-2 rounded-full border-2 border-ink bg-white py-2 pl-4 pr-2"
        >
          <span className="font-body text-sm font-medium text-ink">{tag}</span>
          <button
            onClick={() => handleCopy(tag)}
            className="flex h-7 w-7 items-center justify-center rounded-full text-ink/40 transition-colors hover:bg-ink hover:text-paper"
            aria-label={`Copy ${tag}`}
          >
            {copied === tag ? (
              <Check className="h-3.5 w-3.5 text-mint" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
          </button>
        </motion.div>
      ))}
    </motion.div>
  );
}
