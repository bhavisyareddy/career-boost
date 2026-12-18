import { getFriendlyFirebaseMessage, logSanitizedError } from './monitoring';
import { recordAiQuotaHit, recordAiRequest } from './usageMonitor';

export async function postAiJson<T>(url: string, body: unknown): Promise<T> {
  recordAiRequest();
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch (networkErr) {
    logSanitizedError('network', networkErr, 'AI_NETWORK');
    throw new Error(
      'Unable to reach the AI study service right now. Please check your internet connection and try again.'
    );
  }

  const rawText = await res.text();
  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : null;
  } catch {
    parsed = null;
  }

  if (!res.ok) {
    const parsedErr =
      parsed && typeof parsed.error === 'string' && parsed.error.trim()
        ? parsed.error.trim()
        : '';
    const snippet = rawText
      ? rawText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 220)
      : '';
    const serverMessage =
      parsedErr ||
      (snippet ? `Request failed (HTTP ${res.status}): ${snippet}` : `Request failed with HTTP ${res.status}.`);

    if (res.status === 429 || /quota|rate limit|resource_exhausted/i.test(serverMessage)) {
      recordAiQuotaHit();
      logSanitizedError('ai', serverMessage, 'AI_QUOTA_429');
    } else {
      logSanitizedError('ai', serverMessage, `AI_HTTP_${res.status}`);
    }

    throw new Error(serverMessage);
  }

  if (!parsed) {
    logSanitizedError('ai', 'Non-JSON AI response returned', 'AI_INVALID_JSON');
    throw new Error('The study service returned an unexpected response. Please try again.');
  }

  return parsed as T;
}

export function formatUiError(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  if (!raw) return fallback;

  if (raw.startsWith('{') && raw.endsWith('}')) {
    try {
      const parsed = JSON.parse(raw) as { error?: unknown };
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        return getFriendlyFirebaseMessage(parsed.error);
      }
    } catch {
      // Fall through to sanitized message
    }
  }

  if (/permission-denied|resource-exhausted|unauthenticated|requires-recent-login/i.test(raw)) {
    return getFriendlyFirebaseMessage(raw);
  }

  return raw;
}
