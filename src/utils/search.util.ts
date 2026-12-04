import type { PipelineStage, Types } from "mongoose";
import {
  DISPLAY_TIME_ZONE,
  MAX_SEARCH_TOKENS,
  SCHEME_SEARCH_INDEX,
  SEARCH_FUZZY_MAX_EDITS,
  SEARCH_FUZZY_PREFIX_LENGTH,
  type SchemeDocType,
} from "./constants.util";
import { normalizeName } from "./normalize.util";

// Turn what the user typed into searchable words, using the same rules as stored names
// ("Axis Bluechip Fund" -> ["axis", "bluechip"]). If everything was a noise word
// (e.g. the query "fund"), fall back to the plain words so the search still works.
export function buildSearchTokens(q: string): string[] {
  const normalized = normalizeName(q).split(" ").filter(Boolean);
  const words = normalized.length > 0 ? normalized : q.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  return words.slice(0, MAX_SEARCH_TOKENS);
}

interface SearchPipelineInput {
  tokens: string[];
  amcId?: Types.ObjectId;
  docType?: SchemeDocType;
  page: number;
  limit: number;
}

// Atlas Search pipeline:
//  - must: EVERY word has to match (fuzzy: tolerates typos) in the scheme or AMC name
//  - filter: exact AMC / document type; narrows results without changing the ranking
// Results are in relevance order. $facet returns the requested page and the total together.
export function buildSearchPipeline({ tokens, amcId, docType, page, limit }: SearchPipelineInput): PipelineStage[] {
  const filter = [];
  if (amcId) filter.push({ equals: { path: "amcId", value: amcId } });
  if (docType) filter.push({ equals: { path: "docTypes", value: docType } });

  return [
    {
      $search: {
        index: SCHEME_SEARCH_INDEX.name,
        compound: {
          must: tokens.map((token) => ({
            text: { query: token, path: ["name", "amcName"], fuzzy: { maxEdits: SEARCH_FUZZY_MAX_EDITS, prefixLength: SEARCH_FUZZY_PREFIX_LENGTH } },
          })),
          filter,
        },
      },
    },
    // Equal scores would otherwise be free to swap places between requests and make
    // pages overlap or skip rows. The id breaks ties so the order is always the same.
    { $addFields: { score: { $meta: "searchScore" } } },
    { $sort: { score: -1, _id: 1 } },
    { $project: { name: 1, amcId: 1, amcName: 1 } },
    {
      $facet: {
        data: [{ $skip: (page - 1) * limit }, { $limit: limit }],
        total: [{ $count: "count" }],
      },
    },
  ];
}

// "2026-11-25" in Indian time (SEBI's timezone), as in the PRD example. Null stays null.
export function toIstDate(date: Date | null | undefined): string | null {
  if (!date) return null;
  return new Intl.DateTimeFormat("en-CA", { timeZone: DISPLAY_TIME_ZONE }).format(date);
}
