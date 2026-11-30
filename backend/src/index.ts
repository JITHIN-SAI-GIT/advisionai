import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import authRoutes from './routes/auth';
import analyzeRoutes from './routes/analyze';
import chatRoutes from './routes/chat';

dotenv.config();

const app = express();
const PORT = process.env.PORT ?? 4000;
const MONGODB_URI = process.env.MONGODB_URI ?? 'mongodb://localhost:27017/advision';

// ---------------------------------------------------------------------------
// Middleware
// ---------------------------------------------------------------------------

app.use(
  cors({
    origin: [
      'http://localhost:5173',
      'http://127.0.0.1:5173',
      // Allow any local vite port just in case
      /^http:\/\/localhost:\d+$/,
    ],
    credentials: true,
  }),
);

app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: true }));

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

app.use('/api/auth', authRoutes);
app.use('/api/analyze', analyzeRoutes);
app.use('/api/chat', chatRoutes);

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// 404 handler
app.use((_req, res) => {
  res.status(404).json({ message: 'Route not found' });
});

// ---------------------------------------------------------------------------
// Database + Server Start
// ---------------------------------------------------------------------------

function sanitizeMongoUri(uri: string): string {
  try {
    return uri.replace(/:([^@]+)@/, ':****@');
  } catch {
    return '***';
  }
}

mongoose
  .connect(MONGODB_URI)
  .then((conn) => {
    const dbName = conn.connection.name;
    const host = conn.connection.host;
    console.log(`✅  MongoDB connected successfully to [${dbName}] at ${host}`);
    console.log(`📡  Target URI: ${sanitizeMongoUri(MONGODB_URI)}`);
    app.listen(PORT, () => {
      console.log(`🚀  AdVision AI server running on http://localhost:${PORT}`);
      if (!process.env.LLM_API_KEY || process.env.LLM_API_KEY === 'your_anthropic_api_key_here') {
        console.warn('⚠️   WARNING: LLM_API_KEY is not set — /suggest endpoints will fail.');
      }
    });
  })
  .catch((err) => {
    console.error('❌  MongoDB connection error:', err?.message || err);
    process.exit(1);
  });

export default app;
