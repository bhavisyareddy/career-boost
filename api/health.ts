import type { IncomingMessage, ServerResponse } from 'node:http';
import { getHealthStatus } from '../server/aiService.ts';

interface VercelResponseLike extends ServerResponse {
  status?: (code: number) => VercelResponseLike;
  json?: (body: unknown) => void;
}

export default function handler(_req: IncomingMessage, res: VercelResponseLike) {
  const payload = getHealthStatus();
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    const nextRes = res.status(200);
    if (typeof nextRes.json === 'function') {
      nextRes.json(payload);
      return;
    }
  }
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}
