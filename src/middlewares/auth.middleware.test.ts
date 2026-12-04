// Tests for API key authentication (auth.middleware.ts): authenticate and requireScope.
// The database models are replaced by fakes, so no database is needed. A tiny Express app
// with two protected routes is called with supertest; we check which error each bad key gets.

import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientModel } from "../models/api-client.model";
import { ApiKeyModel } from "../models/api-key.model";
import { generateApiKey } from "../utils/api-key.util";
import { CLIENT_STATUS, KEY_STATUS } from "../utils/constants.util";
import { authenticate, requireScope } from "./auth.middleware";
import { errorHandler } from "./error.middleware";

// Fake models. Only the methods the middleware calls exist.
vi.mock("../models/api-key.model", () => ({
  ApiKeyModel: { findOne: vi.fn(), updateOne: vi.fn() },
}));
vi.mock("../models/api-client.model", () => ({
  ApiClientModel: { findById: vi.fn(), updateOne: vi.fn() },
}));

// Two routes behind authentication: one needs the "read" scope, one needs "admin".
const app = express();
app.get("/read", authenticate, requireScope("read"), (_req, res) => res.json({ ok: true }));
app.get("/admin", authenticate, requireScope("admin"), (_req, res) => res.json({ ok: true }));
app.use(errorHandler);

// A well-formed key (so it passes the format check); what it "is" in the database is faked below.
const { rawKey } = generateApiKey();

// A healthy key and client as the database would return them. Each test changes one thing.
const activeKey = {
  _id: "key-1",
  clientId: "client-1",
  prefix: "abc123",
  scopes: ["read"],
  status: KEY_STATUS.ACTIVE,
  expiresAt: null,
};
const activeClient = { _id: "client-1", status: CLIENT_STATUS.ACTIVE, rateLimitPerMinute: 60 };

// Calls a route with the given key, or with no Authorization header when key is null.
const call = (path: string, key: string | null = rawKey) =>
  request(app).get(path).set(key ? { Authorization: `Bearer ${key}` } : {});

beforeEach(() => {
  // Start every test from a clean slate, so one test's fakes and call counts never leak into the next.
  vi.resetAllMocks();
  vi.mocked(ApiKeyModel.findOne).mockResolvedValue(activeKey as never);
  vi.mocked(ApiClientModel.findById).mockResolvedValue(activeClient as never);
  vi.mocked(ApiKeyModel.updateOne).mockResolvedValue({} as never);
  vi.mocked(ApiClientModel.updateOne).mockResolvedValue({} as never);
});

describe("authenticate", () => {
  it("returns 401 MISSING_API_KEY when there is no Authorization header", async () => {
    // WHAT: a request without a key is refused.
    // WHY:  PRD request flow step 1: every /v1 call must carry a key.
    const res = await call("/read", null);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("MISSING_API_KEY");
  });

  it("returns 401 INVALID_API_KEY for a malformed key without querying the database", async () => {
    // WHAT: "garbage" is refused and ApiKeyModel.findOne is never called.
    // WHY:  a key of the wrong shape cannot exist, so we save a database lookup (and cheap guessing costs nothing).
    const res = await call("/read", "garbage");

    expect(res.body.error.code).toBe("INVALID_API_KEY");
    expect(ApiKeyModel.findOne).not.toHaveBeenCalled();
  });

  it("returns 401 INVALID_API_KEY when no stored key matches", async () => {
    // WHAT: a well-formed key whose hash is not in the database is refused.
    // WHY:  PRD step 2: unknown keys must not get in.
    vi.mocked(ApiKeyModel.findOne).mockResolvedValue(null as never);

    const res = await call("/read");

    expect(res.body.error.code).toBe("INVALID_API_KEY");
  });

  it("returns 401 KEY_REVOKED for a revoked key", async () => {
    // WHAT: a key with status REVOKED is refused.
    // WHY:  revocation must block the key on its very next request.
    vi.mocked(ApiKeyModel.findOne).mockResolvedValue({ ...activeKey, status: KEY_STATUS.REVOKED } as never);

    const res = await call("/read");

    expect(res.body.error.code).toBe("KEY_REVOKED");
  });

  it("returns 401 KEY_EXPIRED for a key past its expiry date", async () => {
    // WHAT: a key whose expiresAt was one second ago is refused.
    // WHY:  after a rotation the old key gets a 24-hour expiry and must stop working then.
    const oneSecondAgo = new Date(Date.now() - 1000);
    vi.mocked(ApiKeyModel.findOne).mockResolvedValue({ ...activeKey, expiresAt: oneSecondAgo } as never);

    const res = await call("/read");

    expect(res.body.error.code).toBe("KEY_EXPIRED");
  });

  it("returns 401 CLIENT_SUSPENDED when the key's client is suspended", async () => {
    // WHAT: a valid key belonging to a SUSPENDED client is refused.
    // WHY:  suspending a client must cut off all of its keys at once.
    vi.mocked(ApiClientModel.findById).mockResolvedValue({ ...activeClient, status: CLIENT_STATUS.SUSPENDED } as never);

    const res = await call("/read");

    expect(res.body.error.code).toBe("CLIENT_SUSPENDED");
  });

  it("lets a valid key through to the route", async () => {
    // WHAT: an active key of an active client with the right scope gets a 200.
    // WHY:  the happy path: the checks above must not block good requests.
    const res = await call("/read");

    expect(res.status).toBe(200);
  });
});

describe("requireScope", () => {
  it("returns 403 INSUFFICIENT_SCOPE when the key lacks the needed scope", async () => {
    // WHAT: a key with only "read" is refused on a route that needs "admin".
    // WHY:  read keys must never be able to use the admin endpoints (PRD request flow step 5).
    const res = await call("/admin");

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("INSUFFICIENT_SCOPE");
  });
});
