import type { DocType } from "../utils/constants.util";

// One document found on SEBI, in the shape the ingestion step will upsert.
export interface ScrapedDocument {
  type: DocType;
  amcName: string; // as SEBI spells it
  amcSlug: string; // stable AMC identity, see toAmcSlug()
  schemeName: string | null; // null for SAI: it belongs to the AMC
  sebiFundId: number; // SEBI's `mfId` (a fund house)
  sebiSchemeId: number | null; // SEBI's `mfdId` (one scheme's document page); null for SAI
  title: string;
  sourceUrl: string; // the SEBI page we found it on (unique per document)
  pdfUrl: string; // direct link to the PDF
  filingDate: Date | null; // upload date decoded from the PDF filename, null if not decodable
}

// A problem with one fund, scheme or doc type. Recorded and skipped, never fatal to the run.
export interface ScrapeError {
  docType: DocType;
  fund?: string;
  scheme?: string;
  url?: string;
  message: string;
}

export interface ScrapeResult {
  documents: ScrapedDocument[];
  errors: ScrapeError[];
  durationMs: number;
}

export interface ScrapeOptions {
  types?: readonly DocType[]; // default: all three
  limit?: number; // stop after this many documents (for quick test runs)
}
