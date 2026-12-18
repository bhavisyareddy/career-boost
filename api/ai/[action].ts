import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleAiAction } from '../../server/aiService.ts';

interface VercelRequestLike extends IncomingMessage {
  query?: Record<string, string | string[] | undefined>;
  body?: unknown;
}

interface VercelResponseLike extends ServerResponse {
  status?: (code: number) => VercelResponseLike;
  json?: (body: unknown) => void;
}

function sendJson(res: VercelResponseLike, statusCode: number, payload: unknown) {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    const nextRes = res.status(statusCode);
    if (typeof nextRes.json === 'function') {
      nextRes.json(payload);
      return;
    }
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req: VercelRequestLike): Promise<Record<string, unknown>> {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      return req.body ? (JSON.parse(req.body) as Record<string, unknown>) : {};
    }
    if (typeof req.body === 'object') {
      return req.body as Record<string, unknown>;
    }
  }

  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw) as Record<string, unknown>;
}

export default async function handler(req: VercelRequestLike, res: VercelResponseLike) {
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    sendJson(res, 200, { ok: true });
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed. Use POST.' });
    return;
  }

  const queryAction = req.query?.action;
  let action = Array.isArray(queryAction) ? queryAction[0] : queryAction || '';
  if (!action && req.url) {
    const pathname = req.url.split('?')[0];
    action = pathname.replace(/^\/api\/ai\/?/, '').split('/')[0] || '';
  }
  try {
    action = decodeURIComponent(action).trim();
  } catch {
    action = action.trim();
  }

  if (!action) {
    sendJson(res, 400, { error: 'Missing AI action route.' });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const forwarded = req.headers['x-forwarded-for'];
    const rawIp = Array.isArray(forwarded) ? forwarded[0] : forwarded || req.socket?.remoteAddress || 'vercel';
    const clientKey = String(rawIp).split(',')[0].trim();
    const result = await handleAiAction(action, body, clientKey);
    sendJson(res, result.status, result.data);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid request payload.';
    sendJson(res, 400, { error: message });
  }
}
