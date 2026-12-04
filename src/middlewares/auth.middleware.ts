import type { NextFunction, Request, Response } from "express";
import type { Types } from "mongoose";
import { ApiClientModel } from "../models/api-client.model";
import { ApiKeyModel } from "../models/api-key.model";
import { ApiError } from "../utils/api-error.util";
import { hashApiKey } from "../utils/api-key.util";
import { asyncHandler } from "../utils/async-handler.util";
import { API_KEY_FORMAT, CLIENT_STATUS, KEY_STATUS, type Scope } from "../utils/constants.util";
import { logger } from "../utils/logger.util";

// What the rest of the request can know about the caller once authenticated.
export interface AuthContext {
  clientId: Types.ObjectId;
  keyId: Types.ObjectId;
  keyPrefix: string;
  scopes: string[];
  rateLimitPerMinute: number;
}

// Adds `req.auth` to Express's Request type.
declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

// Step 1-3 of the PRD request flow: find the key, check it, attach the caller to the request.
export const authenticate = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  // Expect "Authorization: Bearer <key>".
  const [scheme, rawKey] = (req.header("authorization") ?? "").split(" ");
  if (scheme?.toLowerCase() !== "bearer" || !rawKey) {
    throw ApiError.unauthorized("MISSING_API_KEY", "Send your API key as 'Authorization: Bearer <key>'");
  }

  // A key of the wrong shape can't exist, so skip the database lookup.
  if (!API_KEY_FORMAT.test(rawKey)) {
    throw ApiError.unauthorized("INVALID_API_KEY", "API key is not valid");
  }

  // Hash it and look it up: one indexed query.
  const key = await ApiKeyModel.findOne({ keyHash: hashApiKey(rawKey) });
  if (!key) throw ApiError.unauthorized("INVALID_API_KEY", "API key is not valid");

  if (key.status === KEY_STATUS.REVOKED) throw ApiError.unauthorized("KEY_REVOKED", "API key has been revoked");
  if (key.expiresAt && key.expiresAt.getTime() <= Date.now()) {
    throw ApiError.unauthorized("KEY_EXPIRED", "API key has expired");
  }

  const client = await ApiClientModel.findById(key.clientId);
  if (!client) throw ApiError.unauthorized("INVALID_API_KEY", "API key is not valid");
  if (client.status !== CLIENT_STATUS.ACTIVE) throw ApiError.unauthorized("CLIENT_SUSPENDED", "This client is suspended");

  req.auth = {
    clientId: client._id,
    keyId: key._id,
    keyPrefix: key.prefix,
    scopes: key.scopes,
    rateLimitPerMinute: client.rateLimitPerMinute,
  };

  // Record usage without making the request wait for it. A failure here only gets logged.
  const now = new Date();
  void Promise.all([
    ApiKeyModel.updateOne({ _id: key._id }, { lastUsedAt: now }),
    ApiClientModel.updateOne({ _id: client._id }, { lastUsedAt: now }),
  ]).catch((err) => logger.warn("Could not record API key usage", { err }));

  next();
});

// Guard for routes that need a particular scope: router.use(requireScope("admin")).
export const requireScope =
  (scope: Scope) => (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth?.scopes.includes(scope)) {
      return next(ApiError.forbidden("INSUFFICIENT_SCOPE", `This endpoint needs the '${scope}' scope`));
    }
    next();
  };
