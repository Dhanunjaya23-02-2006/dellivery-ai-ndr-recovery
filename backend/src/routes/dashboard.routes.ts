import { Router } from 'express';
import { analyticsService } from '../services/analytics.service.js';

export const dashboardRouter = Router();

dashboardRouter.get('/dashboard/metrics', async (_req, res, next) => {
  try {
    const metrics = await analyticsService.getDashboardMetrics();
    res.json(metrics);
  } catch (err) {
    next(err);
  }
});

dashboardRouter.get('/analytics/recovery', async (req, res, next) => {
  try {
    const days = req.query.days ? Number(req.query.days) : undefined;
    const analytics = await analyticsService.getRecoveryAnalytics(days);
    res.json(analytics);
  } catch (err) {
    next(err);
  }
});
