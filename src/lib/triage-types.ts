export type QueueStatus = {
  pending: number;
  failed: number;
  dailyRemaining: number;
};

export type BatchResult = {
  processed: number;
  failed: number;
  remaining: number;
  dailyRemaining: number;
  paused?: "rate_limit" | "daily_quota" | "daily_cap";
  retryAfter?: number;
  error?: string;
};
