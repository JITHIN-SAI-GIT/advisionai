import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface ICompareJobVariant {
  originalname: string;
  mimetype: string;
  size: number;
  gridFsId?: Types.ObjectId | null;
  variantLabel: string;
  analysisId?: Types.ObjectId | null;
  mlResult?: Record<string, unknown> | null;
  error?: string | null;
}

export interface ICompareJob extends Document {
  userId: Types.ObjectId;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  platforms: string[];
  caption?: string;
  totalFiles: number;
  completedFiles: number;
  variants: ICompareJobVariant[];
  result?: Record<string, unknown> | null;
  error?: string | null;
  lockedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const CompareJobVariantSchema = new Schema<ICompareJobVariant>(
  {
    originalname: { type: String, required: true },
    mimetype: { type: String, required: true },
    size: { type: Number, required: true },
    gridFsId: { type: Schema.Types.ObjectId, required: false, default: null },
    variantLabel: { type: String, required: true },
    analysisId: { type: Schema.Types.ObjectId, ref: 'Analysis', required: false, default: null },
    mlResult: { type: Schema.Types.Mixed, required: false, default: null },
    error: { type: String, required: false, default: null },
  },
  { _id: false },
);

const CompareJobSchema = new Schema<ICompareJob>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    status: {
      type: String,
      enum: ['queued', 'processing', 'completed', 'failed'],
      default: 'queued',
      index: true,
    },
    platforms: [{ type: String, required: true }],
    caption: { type: String, required: false },
    totalFiles: { type: Number, required: true },
    completedFiles: { type: Number, default: 0 },
    variants: [CompareJobVariantSchema],
    result: { type: Schema.Types.Mixed, required: false, default: null },
    error: { type: String, required: false, default: null },
    lockedAt: { type: Date, required: false, default: null },
  },
  { timestamps: true },
);

export const CompareJob = mongoose.model<ICompareJob>('CompareJob', CompareJobSchema);
