export async function postAiJson<T>(url: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch (networkErr) {
    const msg = networkErr instanceof Error ? networkErr.message : String(networkErr);
    throw new Error(
      `Network error reaching AI backend (${msg}). Make sure the server is running and try again.`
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
      (snippet ? `API ${url} error (HTTP ${res.status}): ${snippet}` : `Request failed with HTTP ${res.status}`);
    throw new Error(serverMessage);
  }

  if (!parsed) {
    throw new Error('Server returned an unexpected empty or non-JSON response.');
  }

  return parsed as T;
}

export function formatUiError(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  if (!raw) return fallback;

  if (raw.startsWith('{') && raw.endsWith('}')) {
    try {
      const parsed = JSON.parse(raw) as { error?: unknown; operationType?: unknown; path?: unknown };
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        if (parsed.error.includes('permission-denied') || parsed.error.includes('Missing or insufficient permissions')) {
          return 'Unable to access saved cloud data. Please ensure you are signed in with Google and try again.';
        }
        return parsed.error.trim();
      }
    } catch {
      // Fall through to raw string
    }
  }

  return raw;
}

