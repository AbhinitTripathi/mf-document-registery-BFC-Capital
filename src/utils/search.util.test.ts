// Tests for the search helpers (search.util.ts).
// Pure functions that build the Atlas Search query; no database is involved, we only
// check the shape of the query we would send.

import { Types, type PipelineStage } from "mongoose";
import { describe, expect, it } from "vitest";
import { buildSearchPipeline, buildSearchTokens, toIstDate } from "./search.util";

// Just the parts of the pipeline stages these tests look inside.
type SearchStage = { $search: { compound: { must: { text: unknown }[]; filter: unknown[] } } };
type FacetStage = { $facet: { data: unknown[] } };

const searchStage = (pipeline: PipelineStage[]) => pipeline[0] as unknown as SearchStage;
const facetStage = (pipeline: PipelineStage[]) =>
  pipeline.find((stage) => "$facet" in stage) as unknown as FacetStage;

describe("buildSearchTokens", () => {
  it("normalizes the query like stored names and drops noise words", () => {
    // WHAT: "Axis Bluechip Fund - Direct Growth" becomes the words ["axis", "bluechip"].
    // WHY:  queries and stored names must be reduced the same way, or "axis bluechip fund" would not match.
    const tokens = buildSearchTokens("Axis Bluechip Fund - Direct Growth");

    expect(tokens).toEqual(["axis", "bluechip"]);
  });

  it("falls back to the plain words when the query is only noise words", () => {
    // WHAT: the query "fund" still returns ["fund"] instead of an empty list.
    // WHY:  an empty word list would make the search match nothing (or fail).
    expect(buildSearchTokens("fund")).toEqual(["fund"]);
  });

  it("keeps at most 8 words", () => {
    // WHAT: a 10-word query is cut to 8 words.
    // WHY:  every word adds a clause to the search, and extra words add cost without accuracy.
    const tokens = buildSearchTokens("a1 b2 c3 d4 e5 f6 g7 h8 i9 j10");

    expect(tokens).toHaveLength(8);
  });
});

describe("buildSearchPipeline", () => {
  it("requires every word, with typo tolerance, on scheme name and AMC name", () => {
    // WHAT: each word becomes its own fuzzy text clause over name and amcName, all in "must".
    // WHY:  "axsi bluchip" must still find Axis Bluechip Fund (typos), and every word must match
    //       so results are not polluted by schemes that only match one word.
    const stage = searchStage(buildSearchPipeline({ tokens: ["axsi", "bluchip"], page: 1, limit: 20 }));

    expect(stage.$search.compound.must).toHaveLength(2);
    expect(stage.$search.compound.must[0].text).toEqual({
      query: "axsi",
      path: ["name", "amcName"],
      fuzzy: { maxEdits: 2, prefixLength: 1 },
    });
    expect(stage.$search.compound.filter).toEqual([]);
  });

  it("adds exact filters for the AMC and the document type", () => {
    // WHAT: giving amcId and docType adds two "equals" filters.
    // WHY:  filters narrow the results without changing the ranking of what remains.
    const amcId = new Types.ObjectId();

    const stage = searchStage(buildSearchPipeline({ tokens: ["x"], amcId, docType: "SID", page: 1, limit: 20 }));

    expect(stage.$search.compound.filter).toEqual([
      { equals: { path: "amcId", value: amcId } },
      { equals: { path: "docTypes", value: "SID" } },
    ]);
  });

  it("skips earlier pages and limits the page size", () => {
    // WHAT: page 3 with limit 10 skips 20 results and returns 10.
    // WHY:  this is the pagination math; getting it wrong would repeat or hide results.
    const facet = facetStage(buildSearchPipeline({ tokens: ["x"], page: 3, limit: 10 }));

    expect(facet.$facet.data).toEqual([{ $skip: 20 }, { $limit: 10 }]);
  });

  it("sorts by relevance and breaks ties by id so pages are stable", () => {
    // WHAT: the pipeline sorts by search score (best first), then by _id.
    // WHY:  results with equal scores could otherwise swap places between requests, making
    //       page 2 repeat or skip rows from page 1.
    const pipeline = buildSearchPipeline({ tokens: ["x"], page: 1, limit: 10 });

    expect(pipeline.find((stage) => "$sort" in stage)).toEqual({ $sort: { score: -1, _id: 1 } });
  });
});

describe("toIstDate", () => {
  it("formats a date as YYYY-MM-DD in Indian time", () => {
    // WHAT: 04:40 UTC stays on the same day; 20:00 UTC is already the next day in India.
    // WHY:  SEBI works in Indian time, so a filing made after midnight IST must not show the previous day.
    expect(toIstDate(new Date("2026-11-25T04:40:04.496Z"))).toBe("2026-11-25");
    expect(toIstDate(new Date("2026-11-24T20:00:00Z"))).toBe("2026-11-25");
  });

  it("keeps a missing date as null", () => {
    // WHAT: null in, null out.
    // WHY:  documents whose date could not be decoded must show filingDate: null, not a made-up date.
    expect(toIstDate(null)).toBeNull();
  });
});
