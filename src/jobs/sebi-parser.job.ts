import * as cheerio from "cheerio";
import { IST_OFFSET_MS, MONTH_ABBREVIATIONS, SEBI_BASE_URL } from "../utils/constants.util";

// Pure functions: HTML text in, plain data out. No network, so they are easy to test.
// Every URL is built with `new URL(relative, currentPageUrl)`, like a browser would.

export interface FundListEntry {
  fundName: string;
  fundId: number | null; // SEBI `mfId`; null when the last cell is "-" (no documents)
  detailUrl: string | null;
}

export interface SchemeListEntry {
  schemeName: string;
  schemeId: number; // SEBI `mfdId` (note the "d": one scheme's document)
  detailUrl: string;
}

export type DetailPageKind = "document" | "schemeList" | "unknown";

// SEBI's cell text has stray runs of spaces ("DSP Mutual  Fund"); names are stored and shown as written here.
const cleanText = (text: string) => text.replace(/\s+/g, " ").trim();

// Level 1: the list page. One row per fund house; the last cell links to its documents.
// The link looks like: javascript: getMutualFund('2', '140');
export function parseFundList(html: string, listUrl: string): FundListEntry[] {
  const $ = cheerio.load(html);
  const rows = $("table.mutual-table tbody tr");
  if (rows.length === 0) {
    throw new Error("No rows found in table.mutual-table (SEBI page layout changed?)");
  }

  const funds: FundListEntry[] = [];
  rows.each((_, tr) => {
    const fundName = cleanText($(tr).find("td.highlight-reco.mutual").text());
    if (!fundName) return; // not a fund row

    const href = $(tr).find("td").last().find("a").attr("href") ?? "";
    const match = href.match(/getMutualFund\('(\d+)',\s*'(\d+)'\)/);
    if (!match) {
      funds.push({ fundName, fundId: null, detailUrl: null });
      return;
    }
    const [, type, fundId] = match;
    // Same URL SEBI's own getMutualFund() JavaScript builds.
    const relative = `../other/OtherAction.do?doGetFundDetails=yes&type=${type}&mfId=${fundId}`;
    funds.push({ fundName, fundId: Number(fundId), detailUrl: new URL(relative, listUrl).href });
  });
  return funds;
}

// The PDF viewer page embeds: <iframe src='https://www.sebi.gov.in/web/?file=<PDF URL>'>.
// The PDF URL is the `file` query parameter of that src.
export function extractPdfUrl(html: string): string | null {
  const src = cheerio.load(html)("iframe[src]").first().attr("src");
  if (!src) return null;
  return new URL(src, SEBI_BASE_URL).searchParams.get("file");
}

// Decide what a page is from what it contains, not from the document type.
export function classifyDetailPage(html: string): DetailPageKind {
  if (extractPdfUrl(html)) return "document";
  if (/getFundDetails\('\d+'\)/.test(html)) return "schemeList";
  return "unknown";
}

// Level 2 (SID/KIM): the list of schemes of one fund house, one link each:
// javascript: getFundDetails('16702');
export function parseSchemeList(html: string, pageUrl: string): SchemeListEntry[] {
  const $ = cheerio.load(html);
  const schemes: SchemeListEntry[] = [];
  $("table.statistics-table tbody tr a[href]").each((_, a) => {
    const match = ($(a).attr("href") ?? "").match(/getFundDetails\('(\d+)'\)/);
    if (!match) return;
    const relative = `../other/OtherAction.do?doGetFundDetails=yes&mfdId=${match[1]}`;
    schemes.push({
      schemeName: cleanText($(a).text()),
      schemeId: Number(match[1]),
      detailUrl: new URL(relative, pageUrl).href,
    });
  });
  return schemes;
}

// SEBI names uploaded PDFs after the upload time in epoch milliseconds, inside a month folder:
//   .../mutualfundfile/nov-2026/1795581604496.pdf  ->  2026-11-25
// This is an observed convention, not a documented one, so we double-check it: the decoded
// date must fall in the folder's month (in Indian time). If anything looks off, return null
// instead of guessing.
export function parseFilingDate(pdfUrl: string): Date | null {
  const match = pdfUrl.match(/\/mutualfundfile\/([a-z]{3})-(\d{4})\/(\d{13})\.pdf$/i);
  if (!match) return null;
  const [, monthText, year, millis] = match;
  const date = new Date(Number(millis));

  const inIndia = new Date(date.getTime() + IST_OFFSET_MS);
  const sameMonth =
    MONTH_ABBREVIATIONS[inIndia.getUTCMonth()] === monthText.toLowerCase() && inIndia.getUTCFullYear() === Number(year);
  return sameMonth ? date : null;
}
