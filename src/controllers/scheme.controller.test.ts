// Tests for the scheme endpoints' controller (scheme.controller.ts): GET /schemes and GET /schemes/:id.
// The three database models are replaced by fakes, so no database is needed. The controller
// runs inside a tiny Express app and is called with supertest. We check how it turns the
// database results into the API response, and which database calls it skips.

import express from "express";
import { Types } from "mongoose";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorHandler } from "../middlewares/error.middleware";
import { AmcModel } from "../models/amc.model";
import { DocumentModel } from "../models/document.model";
import { SchemeModel } from "../models/scheme.model";
import { getScheme, searchSchemes } from "./scheme.controller";

vi.mock("../models/scheme.model", () => ({ SchemeModel: { aggregate: vi.fn(), findById: vi.fn() } }));
vi.mock("../models/document.model", () => ({ DocumentModel: { aggregate: vi.fn() } }));
vi.mock("../models/amc.model", () => ({ AmcModel: { findOne: vi.fn() } }));

const app = express();
app.get("/schemes", searchSchemes);
app.get("/schemes/:id", getScheme);
app.use(errorHandler);

const schemeId = new Types.ObjectId();
const amcId = new Types.ObjectId();

beforeEach(() => {
  // Clean slate for every test, so call counts and queued fake answers never leak between tests.
  vi.resetAllMocks();

  // The search finds one scheme...
  vi.mocked(SchemeModel.aggregate).mockResolvedValue([
    { data: [{ _id: schemeId, name: "Axis Bluechip Fund", amcId, amcName: "Axis Mutual Fund" }], total: [{ count: 1 }] },
  ] as never);

  // ...then the controller asks for documents twice: first the scheme's (here only a SID),
  // then the AMC's (here a SAI with no date).
  vi.mocked(DocumentModel.aggregate)
    .mockResolvedValueOnce([
      { _id: { schemeId, type: "SID" }, pdfUrl: "https://x/sid.pdf", filingDate: new Date("2026-05-12T05:00:00Z") },
    ] as never)
    .mockResolvedValueOnce([{ _id: amcId, pdfUrl: "https://x/sai.pdf", filingDate: null }] as never);
});

describe("GET /schemes", () => {
  it("returns the standard shape with all three document keys, null where nothing is on file", async () => {
    // WHAT: one scheme comes back with SID filled, KIM null, SAI filled (date null), plus page, limit, total.
    // WHY:  the PRD promises clients can always read the same three keys, and the dates must be YYYY-MM-DD.
    const res = await request(app).get("/schemes?q=axis");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      data: [
        {
          id: String(schemeId),
          name: "Axis Bluechip Fund",
          amc: { id: String(amcId), name: "Axis Mutual Fund" },
          documents: {
            SID: { pdfUrl: "https://x/sid.pdf", filingDate: "2026-05-12" },
            KIM: null,
            SAI: { pdfUrl: "https://x/sai.pdf", filingDate: null },
          },
        },
      ],
      page: 1,
      limit: 20,
      total: 1,
    });
  });

  it("returns an empty page for an unknown AMC without running the search", async () => {
    // WHAT: amc=nope finds no AMC, so the answer is an empty list and SchemeModel.aggregate is never called.
    // WHY:  an AMC that does not exist cannot have schemes; skipping the search saves a query and avoids an error.
    vi.mocked(AmcModel.findOne).mockReturnValue({ select: () => Promise.resolve(null) } as never);

    const res = await request(app).get("/schemes?q=axis&amc=nope");

    expect(res.body).toEqual({ data: [], page: 1, limit: 20, total: 0 });
    expect(SchemeModel.aggregate).not.toHaveBeenCalled();
  });

  it("returns an empty page when nothing matches and skips the document queries", async () => {
    // WHAT: a search with no results answers an empty list and DocumentModel.aggregate is never called.
    // WHY:  there are no schemes to attach documents to, so the two extra queries would be wasted.
    vi.mocked(SchemeModel.aggregate).mockResolvedValue([{ data: [], total: [] }] as never);

    const res = await request(app).get("/schemes?q=zzzz");

    expect(res.body).toEqual({ data: [], page: 1, limit: 20, total: 0 });
    expect(DocumentModel.aggregate).not.toHaveBeenCalled();
  });

  it("returns 400 VALIDATION_ERROR when q is missing", async () => {
    // WHAT: a request without q answers 400 with code VALIDATION_ERROR.
    // WHY:  the PRD requires it; without q there is nothing to search for.
    const res = await request(app).get("/schemes");

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });
});

describe("GET /schemes/:id", () => {
  // findById(...).select(...).lean() resolves to `scheme`.
  const mockFindById = (scheme: unknown) =>
    vi.mocked(SchemeModel.findById).mockReturnValue({ select: () => ({ lean: () => Promise.resolve(scheme) }) } as never);

  it("returns one scheme with its latest documents, in the same shape as a search result", async () => {
    // WHAT: a known id answers 200 with id, name, amc and the three document keys.
    // WHY:  the client can reuse one parser for search results and for a single scheme.
    mockFindById({ _id: schemeId, name: "Axis Bluechip Fund", amcId, amcName: "Axis Mutual Fund" });

    const res = await request(app).get(`/schemes/${schemeId}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      data: {
        id: String(schemeId),
        name: "Axis Bluechip Fund",
        amc: { id: String(amcId), name: "Axis Mutual Fund" },
        documents: {
          SID: { pdfUrl: "https://x/sid.pdf", filingDate: "2026-05-12" },
          KIM: null,
          SAI: { pdfUrl: "https://x/sai.pdf", filingDate: null },
        },
      },
    });
  });

  it("returns 404 SCHEME_NOT_FOUND for an id that does not exist", async () => {
    // WHAT: a well-formed id with no scheme answers 404 SCHEME_NOT_FOUND and skips the document queries.
    // WHY:  the PRD names this error code; there is nothing to attach documents to.
    mockFindById(null);

    const res = await request(app).get(`/schemes/${new Types.ObjectId()}`);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("SCHEME_NOT_FOUND");
    expect(DocumentModel.aggregate).not.toHaveBeenCalled();
  });

  it("returns 400 VALIDATION_ERROR for a malformed id without touching the database", async () => {
    // WHAT: /schemes/not-an-id answers 400 and SchemeModel.findById is never called.
    // WHY:  a bad id would otherwise reach Mongoose and fail as a cast error (500).
    const res = await request(app).get("/schemes/not-an-id");

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(SchemeModel.findById).not.toHaveBeenCalled();
  });
});
