import { Router } from 'express';
import { jwtAuth } from '../middleware/jwtAuth';
import { loginRateLimiter, registerRateLimiter } from '../middleware/rateLimiter';
import * as authController from '../controllers/authController';

const router = Router();

router.post('/register', registerRateLimiter, authController.register);
router.post('/login', loginRateLimiter, authController.login);
router.post('/logout', authController.logout);
router.get('/me', jwtAuth, authController.me);

export default router;
