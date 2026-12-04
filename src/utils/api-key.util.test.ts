// Tests for API key generation and hashing (api-key.util.ts).
// Uses the real crypto code; the pepper comes from the fake env in vitest.config.mts.

import { describe, expect, it } from "vitest";
import { API_KEY_FORMAT } from "./constants.util";
import { generateApiKey, hashApiKey } from "./api-key.util";

describe("generateApiKey", () => {
  it("makes a key in the mfr_<prefix>_<secret> format", () => {
    // WHAT: the raw key matches the format regex and starts with "mfr_" + its own prefix.
    // WHY:  the auth middleware rejects keys of any other shape without a database lookup.
    const { rawKey, prefix } = generateApiKey();

    expect(rawKey).toMatch(API_KEY_FORMAT);
    expect(rawKey.startsWith(`mfr_${prefix}_`)).toBe(true);
  });

  it("makes a different key every time", () => {
    // WHAT: two calls never return the same raw key.
    // WHY:  keys are secrets; repeating one would let two clients share access.
    const first = generateApiKey().rawKey;
    const second = generateApiKey().rawKey;

    expect(first).not.toBe(second);
  });

  it("returns the hash of the key, never the key itself", () => {
    // WHAT: keyHash equals hashApiKey(rawKey) and does not contain the raw key.
    // WHY:  only the hash is stored in the database, so a database leak exposes no usable keys.
    const { rawKey, keyHash } = generateApiKey();

    expect(keyHash).toBe(hashApiKey(rawKey));
    expect(keyHash).not.toContain(rawKey);
  });
});

describe("hashApiKey", () => {
  it("is deterministic, 64 hex characters, and differs for different keys", () => {
    // WHAT: the same input always gives the same SHA-256-length hex string; a different input differs.
    // WHY:  the server finds a key by hashing what the client sent and looking up that hash,
    //       so hashing must be repeatable.
    expect(hashApiKey("abc")).toBe(hashApiKey("abc"));
    expect(hashApiKey("abc")).toMatch(/^[a-f0-9]{64}$/);
    expect(hashApiKey("abc")).not.toBe(hashApiKey("abd"));
  });
});
