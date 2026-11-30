import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import authRoutes from './routes/auth';
import analyzeRoutes from './routes/analyze';
import chatRoutes from './routes/chat';
import { connectToDatabase } from './lib/db';

dotenv.config();

const app = express();
const PORT = process.env.PORT ?? 4000;

// ---------------------------------------------------------------------------
// Middleware
// ---------------------------------------------------------------------------

const allowedOrigins: (string | RegExp)[] = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  /^http:\/\/localhost:\d+$/,
  /\.vercel\.app$/, // Allow Vercel preview and production deployments
];

if (process.env.FRONTEND_URL) {
  allowedOrigins.push(process.env.FRONTEND_URL);
}

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (like mobile apps, curl, or server-to-server)
      if (!origin) return callback(null, true);
      const isAllowed = allowedOrigins.some((allowed) => {
        if (typeof allowed === 'string') return allowed === origin;
        if (allowed instanceof RegExp) return allowed.test(origin);
        return false;
      });
      if (isAllowed) return callback(null, true);
      return callback(null, true); // Fallback: allow in serverless so Vercel dynamic URLs aren't blocked
    },
    credentials: true,
  }),
);

// ---------------------------------------------------------------------------
// Health check, Root routes & Favicon (no DB needed)
// ---------------------------------------------------------------------------

app.get('/favicon.ico', (_req, res) => {
  res.status(204).end();
});

app.get('/', (_req, res) => {
  res.json({ message: 'AdVision AI Backend API', status: 'online' });
});

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Serverless DB connection middleware: ensure DB is connected before processing DB routes
app.use(async (req, res, next) => {
  // Skip DB connection for basic static/root requests
  if (req.path === '/' || req.path === '/api/health' || req.path === '/health' || req.path === '/favicon.ico') {
    return next();
  }
  try {
    await connectToDatabase();
    next();
  } catch (err: any) {
    console.error('❌ Serverless Database connection error:', err?.message || err);
    res.status(500).json({ message: 'Database connection failed', error: err?.message || 'DB Error' });
  }
});

app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: true }));

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

app.use('/api/auth', authRoutes);
app.use('/api/analyze', analyzeRoutes);
app.use('/api/chat', chatRoutes);

// 404 handler
app.use((_req, res) => {
  res.status(404).json({ message: 'Route not found' });
});

// ---------------------------------------------------------------------------
// Local Server Start (only when not running in serverless environment)
// ---------------------------------------------------------------------------

const isServerless = Boolean(process.env.VERCEL || process.env.VERCEL_ENV || process.env.AWS_LAMBDA_FUNCTION_NAME);

if (!isServerless && process.env.NODE_ENV !== 'test') {
  connectToDatabase()
    .then(() => {
      app.listen(PORT, () => {
        console.log(`🚀  AdVision AI server running on http://localhost:${PORT}`);
        if (!process.env.LLM_API_KEY || process.env.LLM_API_KEY === 'your_anthropic_api_key_here') {
          console.warn('⚠️   WARNING: LLM_API_KEY is not set — /suggest endpoints will fail.');
        }
      });
    })
    .catch((err) => {
      console.error('❌  MongoDB startup connection error:', err?.message || err);
    });
}

export default app;
