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
    const serverMessage =
      (parsed && typeof parsed.error === 'string' && parsed.error) ||
      (rawText && rawText.slice(0, 240)) ||
      `Request failed with HTTP ${res.status}`;
    throw new Error(serverMessage);
  }

  if (!parsed) {
    throw new Error('Server returned an unexpected empty or non-JSON response.');
  }

  return parsed as T;
}
