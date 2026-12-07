import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";
import { ApiError } from "../utils/api-error.util";
import { logger } from "../utils/logger.util";

function isExposedClientError(err: unknown): err is { status: number; type?: string; message: string } {
  const e = err as { status?: unknown; expose?: unknown } | null;
  return typeof e?.status === "number" && e.status >= 400 && e.status < 500 && e.expose === true;
}

// Runs when no route matched the request.
export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(ApiError.notFound("ROUTE_NOT_FOUND", `Route ${req.method} ${req.path} does not exist`));
};

// The single place where every error becomes a response. Express recognises an
// error handler by its four parameters, so `_next` must stay even though unused.
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  // Zod validation failure -> 400 with the list of problems.
  if (err instanceof ZodError) {
    return res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Request validation failed",
        details: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      },
    });
  }

  // An error we threw on purpose: safe to show to the client as is.
  if (err instanceof ApiError) {
    return res.status(err.statusCode).json({
      error: { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) },
    });
  }

  // express.json() rejects a bad body (malformed JSON, too large) with a 4xx status and
  // `expose: true`. That's the client's mistake, not a bug, so it must not become a 500.
  if (isExposedClientError(err)) {
    const code = err.type === "entity.parse.failed" ? "INVALID_JSON" : err.status === 413 ? "PAYLOAD_TOO_LARGE" : "BAD_REQUEST";
    return res.status(err.status).json({ error: { code, message: err.message } });
  }

  // Anything else is a bug. Log the details for us, tell the client nothing specific.
  logger.error("Unhandled error", { err });
  return res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Something went wrong" } });
};
