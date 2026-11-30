import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface IFix {
  problem: string;
  fix: string;
}

export interface IPlatformScores {
  ctrScore: number;
  engagementScore: number;
  conversionScore: number;
}

export interface IActualPerformance {
  day?: number;
  actual_ctr: number;
  actual_engagement: number;
  actual_conversion: number;
  reported_at: Date;
}

export interface IFatigueCurve {
  curve: {
    day3: number;
    day7: number;
    day14: number;
    day30: number;
  };
  refresh_by_day: number;
  confidence: string;
  basis: string;
}

export interface IComplianceFlag {
  severity: 'info' | 'warning' | 'likely-issue';
  platforms: string[];
  message: string;
  fix: string;
}

export interface IAnalysis extends Document {
  userId: Types.ObjectId;
  fileName: string;
  fileType: string;
  platforms: string[];
  platform_scores: Record<string, IPlatformScores>;
  confidence: string;
  hashtags: string[];
  whatsWorking: string[];
  whatsWrong: IFix[];
  actual_performance?: IActualPerformance[];
  ai_suggestion?: string;
  ai_edit_prompt?: string;
  evaluation_metrics?: Record<string, unknown>;
  model_version?: string;
  ml_request_id?: string | null;
  // A/B Compare fields (optional — only set for compare-mode variants)
  variantGroupId?: string;
  variantLabel?: string;   // 'A' | 'B' | 'C'
  isCompareVariant?: boolean;
  compliance_flags?: IComplianceFlag[];
  fatigue_curve?: IFatigueCurve;
  createdAt: Date;
}

const FixSchema = new Schema<IFix>(
  {
    problem: { type: String, required: true },
    fix: { type: String, required: true },
  },
  { _id: false },
);

const PlatformScoresSchema = new Schema<IPlatformScores>(
  {
    ctrScore: { type: Number, required: true },
    engagementScore: { type: Number, required: true },
    conversionScore: { type: Number, required: true },
  },
  { _id: false },
);

const ActualPerformanceSchema = new Schema<IActualPerformance>(
  {
    day: { type: Number, required: false },
    actual_ctr: { type: Number, required: true },
    actual_engagement: { type: Number, required: true },
    actual_conversion: { type: Number, required: true },
    reported_at: { type: Date, required: true },
  },
  { _id: false },
);

const FatigueCurveSchema = new Schema<IFatigueCurve>(
  {
    curve: {
      day3: { type: Number, required: true },
      day7: { type: Number, required: true },
      day14: { type: Number, required: true },
      day30: { type: Number, required: true },
    },
    refresh_by_day: { type: Number, required: true },
    confidence: { type: String, required: true },
    basis: { type: String, required: true },
  },
  { _id: false },
);

const ComplianceFlagSchema = new Schema<IComplianceFlag>(
  {
    severity: { type: String, required: true, enum: ['info', 'warning', 'likely-issue'] },
    platforms: [{ type: String, required: true }],
    message: { type: String, required: true },
    fix: { type: String, required: true },
  },
  { _id: false },
);


const AnalysisSchema = new Schema<IAnalysis>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    fileName: { type: String, required: true },
    fileType: { type: String, required: true },
    platforms: [{ type: String, required: true }],
    platform_scores: {
      type: Map,
      of: PlatformScoresSchema,
      required: true,
    },
    confidence: { type: String, required: true, default: 'Low' },
    hashtags: [{ type: String }],
    whatsWorking: [{ type: String }],
    whatsWrong: [FixSchema],
    actual_performance: [ActualPerformanceSchema],
    ai_suggestion: { type: String, required: false },
    ai_edit_prompt: { type: String, required: false },
    // A/B Compare fields
    variantGroupId: { type: String, required: false, index: true },
    variantLabel: { type: String, required: false },
    isCompareVariant: { type: Boolean, required: false, default: false },
    // Compliance check
    compliance_flags: [ComplianceFlagSchema],
    // Fatigue prediction
    fatigue_curve: { type: FatigueCurveSchema, required: false },
  },
  {
    timestamps: true,
  },
);

export const Analysis = mongoose.model<IAnalysis>('Analysis', AnalysisSchema);
