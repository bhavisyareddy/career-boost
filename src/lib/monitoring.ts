export type ErrorCategory = 'firebase' | 'ai' | 'auth' | 'network' | 'runtime';

export interface SanitizedErrorRecord {
  id: string;
  timestamp: string;
  category: ErrorCategory;
  code: string;
  message: string;
}

const STORAGE_KEY = 'cb_sanitized_errors_v1';
const MAX_RECORDS = 25;

/**
 * Strips emails, Firestore user paths, tokens, and potential API keys before logging.
 */
export function sanitizeTelemetryText(input: string): string {
  return input
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[redacted-email]')
    .replace(/users\/[A-Za-z0-9_-]{6,}/g, 'users/[redacted-id]')
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[redacted-key]')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [redacted-token]')
    .slice(0, 260);
}

export function getFriendlyFirebaseMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  const lower = raw.toLowerCase();

  if (lower.includes('permission-denied') || lower.includes('missing or insufficient permissions')) {
    return 'You do not have permission for this record. Please verify you are signed in with your verified Google account.';
  }
  if (lower.includes('resource-exhausted') || lower.includes('quota exceeded')) {
    return 'Free daily database quota was temporarily reached. Your existing saved data is safe; please try again after quota reset.';
  }
  if (lower.includes('unauthenticated') || lower.includes('auth/user-token-expired')) {
    return 'Your sign-in session expired. Please sign in with Google again.';
  }
  if (lower.includes('requires-recent-login')) {
    return 'For your security, please re-authenticate with Google before deleting your account.';
  }
  if (lower.includes('network') || lower.includes('client is offline') || lower.includes('unavailable')) {
    return 'Network connection issue while syncing your workspace. Check your internet connection and retry.';
  }
  if (lower.includes('not-found')) {
    return 'The requested record could not be found. It may have been deleted.';
  }
  return 'A data sync issue occurred. Please retry in a moment.';
}

export function logSanitizedError(
  category: ErrorCategory,
  error: unknown,
  code = 'ERR_GENERAL'
): void {
  const rawMessage = error instanceof Error ? error.message : String(error ?? 'Unknown error');
  const safeMessage = sanitizeTelemetryText(rawMessage);
  const record: SanitizedErrorRecord = {
    id: `err_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    category,
    code: code.slice(0, 40),
    message: safeMessage,
  };

  try {
    const existingRaw = localStorage.getItem(STORAGE_KEY);
    const existing: SanitizedErrorRecord[] = existingRaw ? JSON.parse(existingRaw) : [];
    const next = [record, ...(Array.isArray(existing) ? existing : [])].slice(0, MAX_RECORDS);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota issues
  }
}

export function getRecentErrorEvents(): SanitizedErrorRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as SanitizedErrorRecord[]) : [];
  } catch {
    return [];
  }
}

export function clearErrorEvents(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}
