// Tests for the central error handling (error.middleware.ts).
// A tiny Express app is built with one route per kind of error, wired like the real app
// (routes, then notFoundHandler, then errorHandler), and called with supertest.

import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { ApiError } from "../utils/api-error.util";
import { asyncHandler } from "../utils/async-handler.util";
import { errorHandler, notFoundHandler } from "./error.middleware";

const app = express();
app.get("/api-error", asyncHandler(async () => { throw ApiError.forbidden("INSUFFICIENT_SCOPE", "Admin scope required"); }));
app.get("/zod", asyncHandler(async () => { z.object({ q: z.string() }).parse({}); }));
app.get("/bug", asyncHandler(async () => { throw new Error("secret internal detail"); }));
app.post("/json", express.json(), (_req, res) => { res.json({ ok: true }); });
app.use(notFoundHandler);
app.use(errorHandler);

describe("error handling", () => {
  it("turns an ApiError into { error: { code, message } } with its status", async () => {
    // WHAT: a thrown ApiError.forbidden(...) answers 403 with exactly that code and message.
    // WHY:  every failure the API reports on purpose must use the one standard error shape.
    const res = await request(app).get("/api-error");

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: { code: "INSUFFICIENT_SCOPE", message: "Admin scope required" } });
  });

  it("turns a Zod validation failure into 400 VALIDATION_ERROR", async () => {
    // WHAT: a route that fails schema.parse(...) answers 400 with code VALIDATION_ERROR.
    // WHY:  controllers just call parse(); the handler is what converts bad input into a clean 400.
    const res = await request(app).get("/zod");

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("hides the details of unexpected errors behind a generic 500", async () => {
    // WHAT: a plain Error("secret internal detail") answers 500 INTERNAL_ERROR without that text.
    // WHY:  bugs must never leak internal messages (paths, queries, secrets) to API clients.
    const res = await request(app).get("/bug");

    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe("INTERNAL_ERROR");
    expect(JSON.stringify(res.body)).not.toContain("secret");
  });

  it("answers a malformed JSON body with 400 INVALID_JSON, not 500", async () => {
    // WHAT: posting broken JSON answers 400 with code INVALID_JSON in the standard shape.
    // WHY:  a typo in an admin request body is the caller's mistake, not a server bug.
    const res = await request(app).post("/json").set("Content-Type", "application/json").send('{"name": ');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_JSON");
  });

  it("answers unknown routes with 404 ROUTE_NOT_FOUND", async () => {
    // WHAT: a path no route handles answers 404 with code ROUTE_NOT_FOUND in the standard shape.
    // WHY:  clients should get JSON for a wrong URL, not Express's default HTML page.
    const res = await request(app).get("/nope");

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("ROUTE_NOT_FOUND");
  });
});
