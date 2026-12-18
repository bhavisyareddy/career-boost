const USAGE_KEY = 'cb_ai_usage_v1';
const DAILY_SOFT_LIMIT = 45;
const HOURLY_SOFT_LIMIT = 15;

interface UsageBucket {
  dayKey: string;
  dayCount: number;
  hourKey: string;
  hourCount: number;
  lastQuotaHitAt?: string;
}

export interface UsageStatus {
  dayCount: number;
  hourCount: number;
  dailyLimit: number;
  hourlyLimit: number;
  approachingLimit: boolean;
  quotaHitRecently: boolean;
  warningMessage: string | null;
}

function getDayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function getHourKey(): string {
  return new Date().toISOString().slice(0, 13);
}

function readBucket(): UsageBucket {
  const dayKey = getDayKey();
  const hourKey = getHourKey();
  try {
    const raw = localStorage.getItem(USAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<UsageBucket>;
      return {
        dayKey,
        dayCount: parsed.dayKey === dayKey && typeof parsed.dayCount === 'number' ? parsed.dayCount : 0,
        hourKey,
        hourCount: parsed.hourKey === hourKey && typeof parsed.hourCount === 'number' ? parsed.hourCount : 0,
        lastQuotaHitAt: parsed.lastQuotaHitAt,
      };
    }
  } catch {
    // Ignore
  }
  return { dayKey, dayCount: 0, hourKey, hourCount: 0 };
}

function writeBucket(bucket: UsageBucket): void {
  try {
    localStorage.setItem(USAGE_KEY, JSON.stringify(bucket));
  } catch {
    // Ignore
  }
}

export function recordAiRequest(): void {
  const bucket = readBucket();
  bucket.dayCount += 1;
  bucket.hourCount += 1;
  writeBucket(bucket);
}

export function recordAiQuotaHit(): void {
  const bucket = readBucket();
  bucket.lastQuotaHitAt = new Date().toISOString();
  writeBucket(bucket);
}

export function getAiUsageStatus(): UsageStatus {
  const bucket = readBucket();
  const quotaHitRecently = Boolean(
    bucket.lastQuotaHitAt && Date.now() - Date.parse(bucket.lastQuotaHitAt) < 15 * 60 * 1000
  );
  const approachingLimit =
    bucket.dayCount >= Math.floor(DAILY_SOFT_LIMIT * 0.8) ||
    bucket.hourCount >= Math.floor(HOURLY_SOFT_LIMIT * 0.8);

  let warningMessage: string | null = null;
  if (quotaHitRecently) {
    warningMessage =
      'AI free-tier rate limit was recently triggered. Saved study notes, exams, planner tasks, and resumes remain available offline/from cloud cache.';
  } else if (bucket.hourCount >= HOURLY_SOFT_LIMIT) {
    warningMessage =
      'You have made many AI requests this hour. Pause briefly or review your saved notes to stay within free-tier quotas.';
  } else if (approachingLimit) {
    warningMessage = `You have used ${bucket.dayCount} of ${DAILY_SOFT_LIMIT} recommended daily AI calls under free-tier quotas.`;
  }

  return {
    dayCount: bucket.dayCount,
    hourCount: bucket.hourCount,
    dailyLimit: DAILY_SOFT_LIMIT,
    hourlyLimit: HOURLY_SOFT_LIMIT,
    approachingLimit,
    quotaHitRecently,
    warningMessage,
  };
}
