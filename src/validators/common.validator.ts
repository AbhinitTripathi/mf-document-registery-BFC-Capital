import { z } from "zod";

// The :id in the URL must look like a MongoDB ObjectId (24 hex characters).
export const idParams = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i, "must be a valid id"),
});
