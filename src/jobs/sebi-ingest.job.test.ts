// Tests for saving scraped documents (sebi-ingest.job.ts).
// The three models are fakes, so no database is needed. We check which upserts are sent.

import { Types } from "mongoose";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AmcModel } from "../models/amc.model";
import { DocumentModel } from "../models/document.model";
import { SchemeModel } from "../models/scheme.model";
import { ingestDocuments } from "./sebi-ingest.job";
import type { ScrapedDocument } from "./sebi-types.job";

vi.mock("../models/amc.model", () => ({ AmcModel: { findOneAndUpdate: vi.fn() } }));
vi.mock("../models/scheme.model", () => ({ SchemeModel: { findOneAndUpdate: vi.fn() } }));
vi.mock("../models/document.model", () => ({ DocumentModel: { updateOne: vi.fn() } }));

const sid = (pdfUrl: string): ScrapedDocument => ({
  type: "SID",
  amcName: "DSP Mutual  Fund", // SEBI's spelling on this page
  amcSlug: "dsp",
  schemeName: "DSP Flexi Cap Fund",
  sebiFundId: 1,
  sebiSchemeId: 60,
  title: "DSP Flexi Cap Fund",
  sourceUrl: "https://www.sebi.gov.in/sebiweb/other/OtherAction.do?doGetFundDetails=yes&mfdId=60",
  pdfUrl,
  filingDate: null,
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(AmcModel.findOneAndUpdate).mockResolvedValue({ _id: new Types.ObjectId(), name: "DSP Mutual Fund" } as never);
  vi.mocked(SchemeModel.findOneAndUpdate).mockResolvedValue({ _id: new Types.ObjectId() } as never);
  vi.mocked(DocumentModel.updateOne).mockResolvedValue({ upsertedCount: 1 } as never);
});

describe("ingestDocuments", () => {
  it("keys documents on SEBI page + PDF, so a re-filed PDF on the same page is a new version", async () => {
    // WHAT: two PDFs found on the same SEBI page are upserted with two different filters.
    // WHY:  SEBI keeps one page per scheme (per AMC for SAI) and swaps the PDF when the AMC
    //       files again. Keyed on the page alone, the first PDF would be kept forever.
    await ingestDocuments([sid("https://x/dec-2024/1.pdf"), sid("https://x/nov-2026/2.pdf")]);

    const filters = vi.mocked(DocumentModel.updateOne).mock.calls.map(([filter]) => filter);
    expect(filters).toEqual([
      { sourceUrl: sid("").sourceUrl, pdfUrl: "https://x/dec-2024/1.pdf" },
      { sourceUrl: sid("").sourceUrl, pdfUrl: "https://x/nov-2026/2.pdf" },
    ]);
  });

  it("copies the AMC's stored name onto new schemes, not the spelling of the page", async () => {
    // WHAT: the scheme upsert uses "DSP Mutual Fund" (from the AMC record), not "DSP Mutual  Fund".
    // WHY:  search results show scheme.amcName; one AMC must not appear under two spellings.
    await ingestDocuments([sid("https://x/nov-2026/2.pdf")]);

    const [, update] = vi.mocked(SchemeModel.findOneAndUpdate).mock.calls[0];
    expect(update).toMatchObject({ $setOnInsert: { amcName: "DSP Mutual Fund" } });
  });
});
