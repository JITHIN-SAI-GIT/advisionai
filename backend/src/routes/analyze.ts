import { Router } from 'express';
import { requireAuth } from '../middleware/auth';
import {
  analyzeAd,
  compareAds,
  compareDownloadReport,
  getHistory,
  upload,
  submitFeedback,
  downloadReport,
  generateSuggestion,
} from '../controllers/analyzeController';

const router = Router();

// Single-ad flow (unchanged)
router.post('/', requireAuth, upload.single('file'), analyzeAd);
router.get('/history', requireAuth, getHistory);
router.post('/:id/feedback', requireAuth, submitFeedback);
router.get('/:id/report', requireAuth, downloadReport);
router.post('/:id/suggest', requireAuth, generateSuggestion);

// A/B Compare flow
router.post('/compare', requireAuth, upload.array('files', 3), compareAds);
router.get('/compare/:groupId/report', requireAuth, compareDownloadReport);

export default router;
