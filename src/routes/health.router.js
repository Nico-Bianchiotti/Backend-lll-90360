import { Router } from 'express';
import { createHealthController } from '../controllers/health.controller.js';

export const createHealthRouter = (appConfig) => {
  const router = Router();
  const healthController = createHealthController(appConfig);
  router.get('/', healthController.check);
  return router;
};
