import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";
import { ApiError } from "../utils/api-error.util";
import { logger } from "../utils/logger.util";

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

  // Anything else is a bug. Log the details for us, tell the client nothing specific.
  logger.error("Unhandled error", { err });
  return res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Something went wrong" } });
};
