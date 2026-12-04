import { z } from "zod";
import { DEFAULT_RATE_LIMIT_PER_MINUTE, MAX_RATE_LIMIT_PER_MINUTE, NAME_MAX_LENGTH, SCOPES } from "../utils/constants.util";

// Body of POST /v1/admin/clients
export const createClientBody = z.object({
  name: z.string().trim().min(1).max(NAME_MAX_LENGTH),
  rateLimitPerMinute: z.number().int().min(1).max(MAX_RATE_LIMIT_PER_MINUTE).default(DEFAULT_RATE_LIMIT_PER_MINUTE),
});

// Body of POST /v1/admin/clients/:id/keys
export const issueKeyBody = z.object({
  // At least one scope; duplicates are removed.
  scopes: z
    .array(z.enum(SCOPES))
    .min(1)
    .transform((scopes) => [...new Set(scopes)]),
  // Optional expiry date; accepts an ISO string such as "2027-01-31T00:00:00Z".
  expiresAt: z.coerce
    .date()
    .refine((date) => date.getTime() > Date.now(), "must be in the future")
    .optional(),
});

// The :id in the URL must look like a MongoDB ObjectId (24 hex characters).
export const idParams = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i, "must be a valid id"),
});
