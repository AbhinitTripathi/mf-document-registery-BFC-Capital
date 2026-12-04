// Tests for the search query validator (scheme.validator.ts).
// The Zod schema runs for real; nothing is mocked.

import { describe, expect, it } from "vitest";
import { searchSchemesQuery } from "./scheme.validator";

describe("searchSchemesQuery", () => {
  it("applies defaults and trims q", () => {
    // WHAT: { q: " axis " } becomes { q: "axis", page: 1, limit: 20 }.
    // WHY:  clients may send only q; the API must fill in sensible paging.
    const query = searchSchemesQuery.parse({ q: " axis " });

    expect(query).toEqual({ q: "axis", page: 1, limit: 20 });
  });

  it("converts page and limit from text to numbers", () => {
    // WHAT: "2" and "50" (as they arrive in a URL) become the numbers 2 and 50.
    // WHY:  query string values are always text, but the pagination math needs numbers.
    const query = searchSchemesQuery.parse({ q: "axis", page: "2", limit: "50" });

    expect(query).toMatchObject({ page: 2, limit: 50 });
  });

  it("requires q and refuses a one-letter q", () => {
    // WHAT: a missing q and q = "a" both fail.
    // WHY:  the PRD says a missing q is a VALIDATION_ERROR; one letter would match far too much.
    expect(searchSchemesQuery.safeParse({}).success).toBe(false);
    expect(searchSchemesQuery.safeParse({ q: "a" }).success).toBe(false);
  });

  it("rejects a limit above 50", () => {
    // WHAT: limit 51 fails.
    // WHY:  the PRD caps a page at 50 results so one request cannot ask for everything.
    expect(searchSchemesQuery.safeParse({ q: "axis", limit: 51 }).success).toBe(false);
  });

  it("rejects docType SAI", () => {
    // WHAT: docType "SAI" fails; only SID and KIM are accepted.
    // WHY:  an SAI belongs to the AMC, so no scheme "has" one and the filter would never match.
    expect(searchSchemesQuery.safeParse({ q: "axis", docType: "SAI" }).success).toBe(false);
  });
});
