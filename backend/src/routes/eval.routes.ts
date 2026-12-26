import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { evalService } from '../services/eval.service.js';

export const evalRouter = Router();

const startEvalSchema = z.object({
  awb: z.string().min(1),
  tms_api_key: z.string().min(1),
});

const evalMessageSchema = z.object({
  text: z.string().min(1),
});

evalRouter.get('/eval/summary', async (_req, res, next) => {
  try {
    const payload = await evalService.getLatestEvalSummary();
    res.json(payload);
  } catch (err) {
    next(err);
  }
});

evalRouter.post('/eval/run', async (req, res, next) => {
  try {
    const limit = typeof req.body?.limit === 'number' ? req.body.limit : undefined;
    const report = await evalService.triggerEvalHarness(limit);
    res.json(report);
  } catch (err) {
    next(err);
  }
});

function ensureEvalEnabled(res: import('express').Response): boolean {
  if (!env.ENABLE_EVAL_ENDPOINTS) {
    res.status(403).json({ error: 'Evaluation endpoints are disabled via ENABLE_EVAL_ENDPOINTS' });
    return false;
  }
  return true;
}

evalRouter.post('/eval/conversations', async (req, res, next) => {
  if (!ensureEvalEnabled(res)) return;
  try {
    const parsed = startEvalSchema.parse(req.body);
    const result = await evalService.startEvalConversation({
      awb: parsed.awb,
      tmsApiKey: parsed.tms_api_key,
    });
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});

evalRouter.post('/eval/conversations/:id/messages', async (req, res, next) => {
  if (!ensureEvalEnabled(res)) return;
  try {
    const parsed = evalMessageSchema.parse(req.body);
    const result = await evalService.processEvalMessage({
      conversationId: req.params.id,
      text: parsed.text,
    });
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});
