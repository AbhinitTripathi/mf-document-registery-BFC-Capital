import { DOC_TYPES, MFTYPE_BY_DOC_TYPE, SEBI_LIST_URL, type DocType } from "../utils/constants.util";
import { logger } from "../utils/logger.util";
import { toAmcSlug } from "../utils/normalize.util";
import { getHtml } from "./sebi-http.job";
import {
  classifyDetailPage,
  extractPdfUrl,
  parseFilingDate,
  parseFundList,
  parseSchemeList,
} from "./sebi-parser.job";
import type { ScrapedDocument, ScrapeError, ScrapeOptions, ScrapeResult } from "./sebi-types.job";

// Scrapes SEBI's SAI / SID / KIM listings and returns the documents found.
// It never touches the database and never runs inside an API request; the caller
// (CLI script or scheduler) decides what to do with the result.
//
// Three levels, the same for every document type:
//   1. list page      -> one row per fund house
//   2. fund page      -> either the PDF itself (SAI) or a list of schemes (SID, KIM)
//   3. scheme page    -> the PDF
export async function scrapeSebi(options: ScrapeOptions = {}): Promise<ScrapeResult> {
  const started = Date.now();
  const types = options.types ?? DOC_TYPES;
  const limit = options.limit ?? Infinity;

  const documents: ScrapedDocument[] = [];
  const errors: ScrapeError[] = [];

  for (const docType of types) {
    if (documents.length >= limit) break;
    try {
      await scrapeDocType(docType, limit, documents, errors);
    } catch (err) {
      // A broken doc type (e.g. its list page changed layout) must not stop the others.
      const message = err instanceof Error ? err.message : String(err);
      logger.error(`Scrape of ${docType} failed: ${message}`);
      errors.push({ docType, message });
    }
  }

  const durationMs = Date.now() - started;
  logger.info("SEBI scrape finished", { documents: documents.length, errors: errors.length, durationMs });
  return { documents, errors, durationMs };
}

async function scrapeDocType(
  docType: DocType,
  limit: number,
  documents: ScrapedDocument[],
  errors: ScrapeError[],
): Promise<void> {
  // Level 1: the list page. parseFundList throws if it finds 0 rows.
  const listUrl = SEBI_LIST_URL + MFTYPE_BY_DOC_TYPE[docType];
  const funds = parseFundList(await getHtml(listUrl), listUrl);
  logger.info(`${docType}: ${funds.length} funds listed`);

  for (const fund of funds) {
    if (documents.length >= limit) return;
    if (fund.fundId === null || fund.detailUrl === null) continue; // "-": no documents

    const base = { docType, amcName: fund.fundName, amcSlug: toAmcSlug(fund.fundName), fundId: fund.fundId };

    try {
      // Level 2: the fund's page. Decide what it is by its content.
      const html = await getHtml(fund.detailUrl);
      const kind = classifyDetailPage(html);

      if (kind === "document") {
        // The PDF viewer itself: a document that belongs to the whole fund house.
        documents.push(buildDocument(base, null, null, fund.detailUrl, extractPdfUrl(html)!));
      } else if (kind === "schemeList") {
        const schemes = parseSchemeList(html, fund.detailUrl);
        logger.info(`${docType}: ${fund.fundName} has ${schemes.length} schemes`);

        // Level 3: one scheme at a time. A bad scheme is recorded and skipped.
        for (const scheme of schemes) {
          if (documents.length >= limit) return;
          try {
            const pdfUrl = extractPdfUrl(await getHtml(scheme.detailUrl));
            if (!pdfUrl) throw new Error("no iframe with a file parameter on the document page");
            documents.push(buildDocument(base, scheme.schemeName, scheme.schemeId, scheme.detailUrl, pdfUrl));
          } catch (err) {
            recordError(errors, { docType, fund: fund.fundName, scheme: scheme.schemeName, url: scheme.detailUrl }, err);
          }
        }
      } else {
        throw new Error("page is neither a document nor a scheme list (SEBI layout changed?)");
      }
    } catch (err) {
      recordError(errors, { docType, fund: fund.fundName, url: fund.detailUrl }, err);
    }
  }
}

function buildDocument(
  base: { docType: DocType; amcName: string; amcSlug: string; fundId: number },
  schemeName: string | null,
  schemeId: number | null,
  sourceUrl: string,
  pdfUrl: string,
): ScrapedDocument {
  return {
    type: base.docType,
    amcName: base.amcName,
    amcSlug: base.amcSlug,
    schemeName,
    sebiFundId: base.fundId,
    sebiSchemeId: schemeId,
    title: schemeName ?? base.amcName,
    sourceUrl,
    pdfUrl,
    filingDate: parseFilingDate(pdfUrl),
  };
}

function recordError(errors: ScrapeError[], where: Omit<ScrapeError, "message">, err: unknown): void {
  const message = err instanceof Error ? err.message : String(err);
  logger.warn(`Skipped: ${message}`, where);
  errors.push({ ...where, message });
}
