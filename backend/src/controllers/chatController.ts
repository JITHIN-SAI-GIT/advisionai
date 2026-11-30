import { Request, Response } from 'express';
import { GoogleGenerativeAI } from '@google/generative-ai';

const SYSTEM_PERSONA =
  'You are an expert digital marketing assistant for AdVision AI. ' +
  'Help users optimize their ad creatives for better CTR, engagement, and conversion. ' +
  'Be concise, direct, and data-driven. Reference specific numbers when the user provides them.';

export const chat = async (req: Request, res: Response): Promise<void> => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    const { message, history } = req.body;
    if (!message) {
      res.status(400).json({ error: 'Message is required.' });
      return;
    }

    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({ model: 'gemini-3.5-flash-lite' });

    // Build a clean history array.
    // Rules:
    //   1. History must alternate user → model → user → model ...
    //   2. First item must always be role='user'
    //   3. We inject the system persona as the FIRST user turn so the model
    //      knows its role, followed by a model acknowledgement.
    const builtHistory: { role: 'user' | 'model'; parts: { text: string }[] }[] = [
      { role: 'user',  parts: [{ text: `[System] ${SYSTEM_PERSONA}` }] },
      { role: 'model', parts: [{ text: 'Understood. Ready to help optimize your ads.' }] },
    ];

    // Append prior conversation turns, filtering out any leading model turns
    // (e.g. the seeded first AI message from InlineChat) to keep the pattern valid
    if (Array.isArray(history) && history.length > 0) {
      let firstUserSeen = false;
      for (const msg of history) {
        if (!firstUserSeen && msg.role !== 'user') continue; // skip leading model messages
        firstUserSeen = true;
        builtHistory.push({
          role: msg.role === 'user' ? 'user' : 'model',
          parts: [{ text: String(msg.text) }],
        });
      }
    }

    const chatSession = model.startChat({ history: builtHistory });
    const result = await chatSession.sendMessage(String(message));
    const text = result.response.text();

    res.json({ text });
  } catch (error: any) {
    const msg = error?.message ?? String(error);

    if (msg.includes('429') || msg.includes('Too Many Requests') || msg.includes('quota')) {
      console.warn('[chatController] Gemini quota exceeded');
      res.status(429).json({
        error: 'Gemini API quota exceeded (20 requests/day). Please try again later or upgrade your key.',
      });
      return;
    }

    console.error('[chatController] Error:', msg);
    res.status(500).json({ error: msg });
  }
};
