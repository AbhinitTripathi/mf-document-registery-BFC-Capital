import { ApiResponse } from "../utils/api-response.util";
import { asyncHandler } from "../utils/async-handler.util";

// Liveness check: proves the process is up and the middleware stack works.
export const getHealth = asyncHandler(async (_req, res) => {
  ApiResponse.ok(res, { status: "ok" });
});
