import { ApiClientModel } from "../models/api-client.model";
import { ApiKeyModel } from "../models/api-key.model";
import { ApiError } from "../utils/api-error.util";
import { generateApiKey } from "../utils/api-key.util";
import { ApiResponse } from "../utils/api-response.util";
import { asyncHandler } from "../utils/async-handler.util";
import { KEY_ROTATION_GRACE_MS, KEY_STATUS } from "../utils/constants.util";
import { logger } from "../utils/logger.util";
import { createClientBody, issueKeyBody } from "../validators/auth.validator";
import { idParams } from "../validators/common.validator";

// POST /v1/admin/clients: register a consumer of the API.
export const createClient = asyncHandler(async (req, res) => {
  const body = createClientBody.parse(req.body);
  const client = await ApiClientModel.create(body);
  logger.info("Admin created client", { clientId: client.id, by: req.auth?.keyPrefix });
  ApiResponse.created(res, {
    id: client.id,
    name: client.name,
    status: client.status,
    rateLimitPerMinute: client.rateLimitPerMinute,
  });
});

// POST /v1/admin/clients/:id/keys: issue a key. The raw key is in this response only.
export const issueKey = asyncHandler(async (req, res) => {
  const { id } = idParams.parse(req.params);
  const body = issueKeyBody.parse(req.body);

  const client = await ApiClientModel.findById(id);
  if (!client) throw ApiError.notFound("CLIENT_NOT_FOUND", "No client with that id");

  const { rawKey, prefix, keyHash } = generateApiKey();
  const key = await ApiKeyModel.create({
    clientId: client._id,
    prefix,
    keyHash,
    scopes: body.scopes,
    expiresAt: body.expiresAt ?? null,
  });

  logger.info("Admin issued key", { keyId: key.id, clientId: client.id, prefix, by: req.auth?.keyPrefix });
  ApiResponse.created(res, {
    id: key.id,
    clientId: client.id,
    prefix,
    scopes: key.scopes,
    expiresAt: key.expiresAt,
    key: rawKey, // shown once; we only keep the hash
  });
});

// POST /v1/admin/keys/:id/rotate: issue a replacement; the old key stops working in 24 hours.
export const rotateKey = asyncHandler(async (req, res) => {
  const { id } = idParams.parse(req.params);

  const oldKey = await ApiKeyModel.findById(id);
  if (!oldKey) throw ApiError.notFound("KEY_NOT_FOUND", "No key with that id");
  if (oldKey.status !== KEY_STATUS.ACTIVE || (oldKey.expiresAt && oldKey.expiresAt.getTime() <= Date.now())) {
    throw ApiError.conflict("KEY_NOT_ACTIVE", "Only an active key can be rotated");
  }

  // Create the new key first: if the next step failed, the client would still have a working key.
  const { rawKey, prefix, keyHash } = generateApiKey();
  const newKey = await ApiKeyModel.create({
    clientId: oldKey.clientId,
    prefix,
    keyHash,
    scopes: oldKey.scopes,
    expiresAt: null,
  });

  // Never extend an expiry the old key already had.
  const graceEnd = new Date(Date.now() + KEY_ROTATION_GRACE_MS);
  oldKey.expiresAt = oldKey.expiresAt && oldKey.expiresAt < graceEnd ? oldKey.expiresAt : graceEnd;
  await oldKey.save();

  logger.info("Admin rotated key", { oldKeyId: oldKey.id, newKeyId: newKey.id, by: req.auth?.keyPrefix });
  ApiResponse.created(res, {
    id: newKey.id,
    clientId: newKey.clientId,
    prefix,
    scopes: newKey.scopes,
    key: rawKey,
    rotatedKeyId: oldKey.id,
    rotatedKeyExpiresAt: oldKey.expiresAt,
  });
});

// POST /v1/admin/keys/:id/revoke: block a key immediately. Safe to call twice.
export const revokeKey = asyncHandler(async (req, res) => {
  const { id } = idParams.parse(req.params);
  const key = await ApiKeyModel.findByIdAndUpdate(id, { status: KEY_STATUS.REVOKED }, { returnDocument: "after" });
  if (!key) throw ApiError.notFound("KEY_NOT_FOUND", "No key with that id");

  logger.info("Admin revoked key", { keyId: key.id, by: req.auth?.keyPrefix });
  ApiResponse.ok(res, { id: key.id, status: key.status });
});
