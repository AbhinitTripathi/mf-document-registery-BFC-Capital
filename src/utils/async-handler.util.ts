import type { NextFunction, Request, RequestHandler, Response } from "express";

// Wraps an async controller so that if it throws (or its promise rejects), the
// error is passed to Express's error handler. Controllers then need no try/catch.
export const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res, next).catch(next);
  };
