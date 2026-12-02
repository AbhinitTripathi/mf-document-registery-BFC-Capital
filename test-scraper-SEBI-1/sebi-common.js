// Helpers shared by index-sai.js, index-sid.js and index-kim.js.
// Nothing here knows which document type (SAI/SID/KIM) it is serving.

import * as cheerio from "cheerio";
import {
  LIST_BASE_URL,
  USER_AGENT,
  TIMEOUT_MS,
  DELAY_MS,
  LARGE_FUND_THRESHOLD,
} from "./constants.js";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Lowercase, collapse runs of whitespace into one space, trim.
const normalize = (s) => s.toLowerCase().replace(/\s+/g, " ").trim();

// ---------- polite networking ----------

// Remembers when we last sent a request. Every request goes through throttle(),
// so no two requests (GET or HEAD) are ever closer than DELAY_MS apart.
let lastRequestAt = 0;
async function throttle() {
  const wait = lastRequestAt + DELAY_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastRequestAt = Date.now();
}

// GET a URL and return the body as text.
async function getHtml(url) {
  await throttle();
  const res = await fetch(url, {
    headers: { "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`GET ${url} failed: HTTP ${res.status}`);
  return res.text();
}

// HEAD the PDF URL; true only if the server says it is application/pdf.
// Returns false (never throws) because a failed check is recorded, not fatal.
async function verifyPdf(url) {
  try {
    await throttle();
    const res = await fetch(url, {
      method: "HEAD",
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return res.ok && (res.headers.get("content-type") || "").includes("application/pdf");
  } catch {
    return false;
  }
}

// ---------- Level 1: list page ----------

// Turn the list page into [{ fundName, mfId, detailUrl }].
// Rows whose last cell is "-" (no documents) are kept with mfId/detailUrl = null
// so findFund can tell "fund has no documents" from "fund not found".
function parseListPage(html, listUrl) {
  const $ = cheerio.load(html);
  const trs = $("table.mutual-table tbody tr");
  if (trs.length === 0) {
    throw new Error("No rows found in table.mutual-table (page layout changed?)");
  }

  const rows = [];
  trs.each((_, tr) => {
    const fundName = $(tr).find("td.highlight-reco.mutual").text().trim();
    if (!fundName) return;

    // Last cell holds: javascript: getMutualFund('2', '140');
    const href = $(tr).find("td").last().find("a").attr("href") || "";
    const match = href.match(/getMutualFund\('(\d+)',\s*'(\d+)'\)/);
    if (!match) {
      rows.push({ fundName, mfId: null, detailUrl: null });
      return;
    }
    const [, type, mfId] = match;
    // Same URL the site's getMutualFund() JS builds.
    const relative = `../other/OtherAction.do?doGetFundDetails=yes&type=${type}&mfId=${mfId}`;
    rows.push({ fundName, mfId: Number(mfId), detailUrl: new URL(relative, listUrl).href });
  });
  return rows;
}

// Find the fund by normalized name (never by row position).
function findFund(rows, name, docType) {
  const target = normalize(name);
  const row = rows.find((r) => normalize(r.fundName) === target);
  if (!row) throw new Error(`Fund "${name}" not found among ${rows.length} rows`);
  if (!row.mfId) throw new Error(`Fund "${row.fundName}" has no ${docType} (cell is "-")`);
  return row;
}

// ---------- Level 2 / 3: detail pages ----------

// The iframe on a document page: <iframe src='https://www.sebi.gov.in/web/?file=<PDF>'>
// Returns the PDF URL (the `file` param), or null if there is no such iframe.
function extractPdfUrl(html) {
  const $ = cheerio.load(html);
  const src = $("iframe[src]").first().attr("src");
  if (!src) return null;
  return new URL(src, "https://www.sebi.gov.in/").searchParams.get("file");
}

// Decide what a page is by its content, not by the document type:
//   "document"   -> has an iframe with a file= param (a PDF viewer)
//   "schemeList" -> has getFundDetails('id') links (one per scheme)
//   "unknown"    -> neither; the site layout probably changed
function classifyDetailPage(html) {
  if (extractPdfUrl(html)) return "document";
  if (/getFundDetails\('\d+'\)/.test(html)) return "schemeList";
  return "unknown";
}

// Turn a scheme list page into [{ scheme, mfdId, docUrl }].
// NOTE: mfId = a fund, mfdId (with a "d") = one scheme's document.
function parseSchemeList(html, pageUrl) {
  const $ = cheerio.load(html);
  const schemes = [];
  $("table.statistics-table tbody tr a[href]").each((_, a) => {
    const match = ($(a).attr("href") || "").match(/getFundDetails\('(\d+)'\)/);
    if (!match) return;
    const mfdId = match[1];
    const relative = `../other/OtherAction.do?doGetFundDetails=yes&mfdId=${mfdId}`;
    schemes.push({
      scheme: $(a).text().trim(),
      mfdId: Number(mfdId),
      docUrl: new URL(relative, pageUrl).href,
    });
  });
  return schemes;
}

// ---------- the whole 3-level flow ----------

// Returns { fund, mfId, docType, count, documents, pdfUrls, errors }.
export async function scrapeFundDocuments({ fundName, docType, mftype }) {
  // Level 1: list page -> the fund's row -> its detail URL
  const listUrl = LIST_BASE_URL + mftype;
  const rows = parseListPage(await getHtml(listUrl), listUrl);
  const fund = findFund(rows, fundName, docType);

  // Level 2: either the PDF viewer itself, or a list of schemes
  const html = await getHtml(fund.detailUrl);
  const documents = [];
  const errors = [];

  const kind = classifyDetailPage(html);
  if (kind === "document") {
    const pdfUrl = extractPdfUrl(html);
    documents.push({
      scheme: fund.fundName,
      mfdId: null,
      pdfUrl,
      verified: await verifyPdf(pdfUrl),
    });
  } else if (kind === "schemeList") {
    const schemes = parseSchemeList(html, fund.detailUrl);
    if (schemes.length > LARGE_FUND_THRESHOLD) {
      // ~2 GETs + 1 HEAD per scheme, one request every DELAY_MS.
      const minutes = Math.ceil((schemes.length * 3 * DELAY_MS) / 60_000);
      // stderr, so stdout stays pure JSON.
      console.error(`${schemes.length} schemes found; estimated run time ~${minutes} min`);
    }

    // Level 3: one scheme at a time; a failure is recorded and the loop continues.
    for (const { scheme, mfdId, docUrl } of schemes) {
      try {
        const docHtml = await getHtml(docUrl);
        const pdfUrl = extractPdfUrl(docHtml);
        if (!pdfUrl) throw new Error("no iframe with a file param on the document page");
        documents.push({ scheme, mfdId, pdfUrl, verified: await verifyPdf(pdfUrl) });
      } catch (err) {
        errors.push({ scheme, mfdId, error: err.message });
      }
    }
  } else {
    throw new Error(`Unrecognised detail page at ${fund.detailUrl} (layout changed?)`);
  }

  return {
    fund: fund.fundName,
    mfId: fund.mfId,
    docType,
    count: documents.length,
    documents,
    pdfUrls: documents.map((d) => d.pdfUrl),
    errors,
  };
}
