import type { VercelRequest, VercelResponse } from '@vercel/node';
import app from '../src/index';

export default function handler(req: VercelRequest, res: VercelResponse) {
  try {
    return app(req, res);
  } catch (err: any) {
    console.error('Unhandled Vercel serverless function exception:', err);
    return res.status(500).json({
      message: 'Internal Serverless Error',
      error: err?.message || 'Unknown server error',
    });
  }
}

