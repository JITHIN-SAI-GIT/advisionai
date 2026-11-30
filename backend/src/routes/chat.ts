import { Router } from 'express';
import { chat } from '../controllers/chatController';
import { requireAuth } from '../middleware/auth';

const router = Router();

// Protect the chat route if you want only logged-in users to use it.
router.post('/', requireAuth, chat);

export default router;
