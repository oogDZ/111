import { Router } from 'express';
import { internalAuth } from '../middleware/internalAuth';
import * as internalController from '../controllers/internalController';

const router = Router();

router.post('/match-result', internalAuth, internalController.matchResult);

export default router;
