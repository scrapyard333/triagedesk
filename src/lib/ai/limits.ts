// Tickets sent to the AI in one request.
export const BATCH_SIZE = 10;

// How many AI triages each user may run in 24 hours (demo cost protection).
export const DAILY_TRIAGE_LIMIT = 300;

// After this many failed attempts a ticket stops being retried automatically.
export const MAX_TRIAGE_ATTEMPTS = 3;
