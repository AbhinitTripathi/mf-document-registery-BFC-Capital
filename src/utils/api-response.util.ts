import type { Response } from "express";

export interface Pagination {
  page: number;
  limit: number;
  total: number;
}

// Every successful response goes through here so clients always see the same shape:
//   { "data": ... }                                  for single results
//   { "data": [...], "page": 1, "limit": 20, "total": 3 }   for paginated lists
export const ApiResponse = {
  ok<T>(res: Response, data: T, pagination?: Pagination) {
    return res.status(200).json({ data, ...pagination });
  },

  created<T>(res: Response, data: T) {
    return res.status(201).json({ data });
  },
};
