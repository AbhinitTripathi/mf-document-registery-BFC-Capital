// Tests for the validators shared by several routes (common.validator.ts).
// Zod schemas run for real; nothing is mocked.

import { describe, expect, it } from "vitest";
import { idParams } from "./common.validator";

describe("idParams", () => {
  it("accepts a MongoDB ObjectId and rejects anything else", () => {
    // WHAT: a 24-character hex id passes; "not-an-id" fails.
    // WHY:  a malformed id must give a clean 400, not crash the database query with a cast error.
    expect(idParams.safeParse({ id: "6750a1b2c3d4e5f607182930" }).success).toBe(true);
    expect(idParams.safeParse({ id: "not-an-id" }).success).toBe(false);
  });
});
