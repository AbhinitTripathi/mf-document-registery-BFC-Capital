import { z } from "zod";
import {
  DEFAULT_PAGE,
  DEFAULT_PAGE_LIMIT,
  MAX_PAGE_LIMIT,
  NAME_MAX_LENGTH,
  SCHEME_DOC_TYPES,
  SEARCH_QUERY_MAX_LENGTH,
  SEARCH_QUERY_MIN_LENGTH,
} from "../utils/constants.util";

// Query string of GET /v1/schemes. Query values arrive as text, so numbers use z.coerce.
export const searchSchemesQuery = z.object({
  q: z.string().trim().min(SEARCH_QUERY_MIN_LENGTH).max(SEARCH_QUERY_MAX_LENGTH),
  // AMC slug, e.g. "dsp". Spelling variants like "DSP Mutual Fund" are accepted too.
  amc: z.string().trim().min(1).max(NAME_MAX_LENGTH).optional(),
  // SAI is not offered: it belongs to the AMC, so no scheme "has" one.
  docType: z.enum(SCHEME_DOC_TYPES).optional(),
  page: z.coerce.number().int().min(1).default(DEFAULT_PAGE),
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_LIMIT).default(DEFAULT_PAGE_LIMIT),
});
