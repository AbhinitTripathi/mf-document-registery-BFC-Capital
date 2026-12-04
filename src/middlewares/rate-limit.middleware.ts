import { rateLimit } from "express-rate-limit";
import { ApiError } from "../utils/api-error.util";
import { DEFAULT_RATE_LIMIT_PER_MINUTE, RATE_LIMIT_WINDOW_MS } from "../utils/constants.util";

// Per-client limit. Must run AFTER authenticate, which sets req.auth.
// Counters live in memory, so this is correct for a single API instance only
// (several instances would need a shared store such as Redis).
export const clientRateLimiter = rateLimit({
  windowMs: RATE_LIMIT_WINDOW_MS,
  // Each client has its own allowance, stored on the client record.
  limit: (req) => req.auth?.rateLimitPerMinute ?? DEFAULT_RATE_LIMIT_PER_MINUTE,
  // Count per client, not per key or IP, so rotating a key does not reset the counter.
  keyGenerator: (req) => String(req.auth?.clientId),
  standardHeaders: "draft-7", // RateLimit headers, plus Retry-After when the limit is hit
  legacyHeaders: false,
  // Hand over to the central error handler so the body has the standard shape.
  handler: (_req, _res, next) => {
    next(ApiError.tooManyRequests("RATE_LIMITED", "Too many requests, slow down"));
  },
});
