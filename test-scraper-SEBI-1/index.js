// Prints the direct PDF URL of Nuvama Mutual Fund's SAI from SEBI's website.
//
// Flow: list page -> find fund row -> detail page -> iframe "file" param -> HEAD check.

import * as cheerio from "cheerio";

const LIST_URL =
  "https://www.sebi.gov.in/sebiweb/other/OtherAction.do?doMutualFund=yes&mftype=1";
const FUND_NAME = "numa sif";

// Identify ourselves honestly so SEBI can see who is calling.
const USER_AGENT = "sai-url-spike/1.0 (learning project; Node fetch)";
const TIMEOUT_MS = 15_000; // give up on any request after 15 seconds
const DELAY_MS = 2_000; // pause between requests to be polite

// Pause for `ms` milliseconds.
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Lowercase, collapse runs of whitespace into one space, trim.
// So "  Nuvama   Mutual Fund " and "nuvama mutual fund" compare equal.
const normalize = (s) => s.toLowerCase().replace(/\s+/g, " ").trim();

// Fetch a URL and return the response body as text.
async function getHtml(url) {
  const res = await fetch(url, {
    headers: { "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(TIMEOUT_MS), // aborts the request after 15s
  });
  if (!res.ok) throw new Error(`GET ${url} failed: HTTP ${res.status}`);
  return res.text();
}

// Turn the list page HTML into [{ fundName, type, mfId, detailUrl }].
// Funds with no SAI (last cell is "-") are kept, with type/mfId/detailUrl = null,
// so findFund can tell "fund exists but has no SAI" from "fund missing".
function parseListPage(html, listUrl) {
  const $ = cheerio.load(html);
  const trs = $("table.mutual-table tbody tr");
  if (trs.length === 0) {
    throw new Error("No rows found in table.mutual-table (page layout changed?)");
  }

  const rows = [];
  trs.each((_, tr) => {
    const fundName = $(tr).find("td.highlight-reco.mutual").text().trim();
    if (!fundName) return; // skip rows without a fund name (e.g. header-like rows)

    // The SAI link lives in the last cell; its href looks like
    // javascript: getMutualFund('1', '146');
    const href = $(tr).find("td").last().find("a").attr("href") || "";
    const match = href.match(/getMutualFund\('(\d+)',\s*'(\d+)'\)/);

    if (!match) {
      rows.push({ fundName, type: null, mfId: null, detailUrl: null });
      return;
    }
    const [, type, mfId] = match;
    // Same URL the site's own JS builds, resolved against the list page URL.
    const relative = `../other/OtherAction.do?doGetFundDetails=yes&type=${type}&mfId=${mfId}`;
    const detailUrl = new URL(relative, listUrl).href;
    rows.push({ fundName, type, mfId, detailUrl });
  });
  return rows;
}

// Find the row whose normalized name equals the normalized target name.
function findFund(rows, name) {
  const target = normalize(name);
  const row = rows.find((r) => normalize(r.fundName) === target);
  if (!row) throw new Error(`Fund "${name}" not found among ${rows.length} rows`);
  if (!row.mfId) throw new Error(`Fund "${row.fundName}" has no SAI (cell is "-")`);
  return row;
}

// The detail page embeds the PDF as:
//   <iframe src='https://www.sebi.gov.in/web/?file=<PDF URL>'>
// The PDF URL is the "file" query parameter of that src.
function parseDetailPage(html) {
  const $ = cheerio.load(html);
  const src = $("iframe[src]").first().attr("src");
  if (!src) throw new Error("No iframe found on the detail page");

  const pdfUrl = new URL(src).searchParams.get("file");
  if (!pdfUrl) throw new Error(`iframe src has no "file" parameter: ${src}`);
  return pdfUrl;
}

// HEAD the PDF URL (headers only, no download) and check it really is a PDF.
async function verifyPdf(url) {
  const res = await fetch(url, {
    method: "HEAD",
    headers: { "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HEAD ${url} failed: HTTP ${res.status}`);
  const type = res.headers.get("content-type") || "";
  if (!type.includes("application/pdf")) {
    throw new Error(`Expected application/pdf but got "${type}" for ${url}`);
  }
}

async function main() {
  try {
    const listHtml = await getHtml(LIST_URL);
    const rows = parseListPage(listHtml, LIST_URL);
    const fund = findFund(rows, FUND_NAME);

    await sleep(DELAY_MS);
    const detailHtml = await getHtml(fund.detailUrl);
    const pdfUrl = parseDetailPage(detailHtml);

    await sleep(DELAY_MS);
    await verifyPdf(pdfUrl); // throws if not a PDF

    console.log(`${fund.fundName} (mfId ${fund.mfId})`);
    console.log(`SAI: ${pdfUrl}  [verified PDF]`);
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  }
}

main();
