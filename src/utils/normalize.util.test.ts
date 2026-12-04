// Tests for name normalization (normalize.util.ts).
// Pure functions: no database, no network, nothing mocked.

import { describe, expect, it } from "vitest";
import { normalizeName, toAmcSlug } from "./normalize.util";

describe("normalizeName", () => {
  it("lowercases and drops noise words and punctuation", () => {
    // WHAT: "Axis Bluechip Fund - Direct Growth" becomes "axis bluechip".
    // WHY:  the stored normalizedName is the scheme's upsert key, so cosmetic differences
    //       in SEBI's spelling must not create duplicate schemes.
    const result = normalizeName("Axis Bluechip Fund - Direct Growth");

    expect(result).toBe("axis bluechip");
  });

  it("replaces & with 'and' so L&T-style names stay readable", () => {
    // WHAT: "L&T Equity Fund" becomes "l and t equity".
    // WHY:  the PRD says & turns into "and"; without it the "&" would be stripped and glue words together.
    const result = normalizeName("L&T Equity Fund");

    expect(result).toBe("l and t equity");
  });
});

describe("toAmcSlug", () => {
  it("drops the 'Mutual Fund' suffix and collapses extra spaces", () => {
    // WHAT: "DSP Mutual  Fund" (two spaces, as SEBI writes it) becomes "dsp".
    // WHY:  the slug is the unique key of an AMC, so SEBI's odd spacing must not matter.
    expect(toAmcSlug("DSP Mutual  Fund")).toBe("dsp");
    expect(toAmcSlug("Nuvama Mutual Fund")).toBe("nuvama");
  });

  it("gives spelling variants of the same AMC the same slug", () => {
    // WHAT: "Jio BlackRock Mutual Fund" and "JioBlackRock Mutual Fund" produce one slug.
    // WHY:  SEBI's SAI, SID and KIM lists spell some AMCs differently; without this the
    //       same AMC would be saved twice.
    const withSpace = toAmcSlug("Jio BlackRock Mutual Fund");
    const withoutSpace = toAmcSlug("JioBlackRock Mutual Fund");

    expect(withSpace).toBe(withoutSpace);
    expect(withSpace).toBe("jioblackrock");
  });
});
