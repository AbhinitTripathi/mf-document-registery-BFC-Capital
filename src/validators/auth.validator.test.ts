// Tests for the admin request validators (auth.validator.ts).
// Zod schemas run for real; nothing is mocked.

import { describe, expect, it } from "vitest";
import { createClientBody, idParams, issueKeyBody } from "./auth.validator";

describe("createClientBody", () => {
  it("trims the name and defaults the rate limit to 60 per minute", () => {
    // WHAT: "  Prodigy Pro " becomes "Prodigy Pro" and a missing limit becomes 60.
    // WHY:  clean names in the database, and a safe default so no client is created without a limit.
    const body = createClientBody.parse({ name: "  Prodigy Pro " });

    expect(body).toEqual({ name: "Prodigy Pro", rateLimitPerMinute: 60 });
  });

  it("rejects an empty name and a limit of zero or less", () => {
    // WHAT: name "" and rateLimitPerMinute 0 both fail validation.
    // WHY:  a nameless client or a zero limit would be unusable (a zero limit blocks every request).
    expect(createClientBody.safeParse({ name: "" }).success).toBe(false);
    expect(createClientBody.safeParse({ name: "x", rateLimitPerMinute: 0 }).success).toBe(false);
  });
});

describe("issueKeyBody", () => {
  it("accepts scopes and removes duplicates", () => {
    // WHAT: ["read", "read", "admin"] becomes ["read", "admin"].
    // WHY:  scopes are stored on the key, and a repeated scope is noise.
    const body = issueKeyBody.parse({ scopes: ["read", "read", "admin"] });

    expect(body.scopes).toEqual(["read", "admin"]);
  });

  it("rejects an empty scope list and unknown scopes", () => {
    // WHAT: [] and ["root"] both fail.
    // WHY:  a key with no scope can do nothing, and an unknown scope would silently grant nothing.
    expect(issueKeyBody.safeParse({ scopes: [] }).success).toBe(false);
    expect(issueKeyBody.safeParse({ scopes: ["root"] }).success).toBe(false);
  });

  it("rejects an expiry date in the past", () => {
    // WHAT: expiresAt "2000-01-01" fails.
    // WHY:  a key issued already expired would be dead on arrival.
    const result = issueKeyBody.safeParse({ scopes: ["read"], expiresAt: "2000-01-01" });

    expect(result.success).toBe(false);
  });
});

describe("idParams", () => {
  it("accepts a MongoDB ObjectId and rejects anything else", () => {
    // WHAT: a 24-character hex id passes; "not-an-id" fails.
    // WHY:  a malformed id must give a clean 400, not crash the database query with a cast error.
    expect(idParams.safeParse({ id: "6750a1b2c3d4e5f607182930" }).success).toBe(true);
    expect(idParams.safeParse({ id: "not-an-id" }).success).toBe(false);
  });
});
