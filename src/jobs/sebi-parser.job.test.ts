// Tests for the SEBI page parsers (sebi-parser.job.ts).
// The parsers are pure: they take HTML text and return data. So these tests use small pieces of
// HTML written by hand (copied in shape from SEBI's real pages) and never touch the network.

import { describe, expect, it } from "vitest";
import {
  classifyDetailPage,
  extractPdfUrl,
  parseFilingDate,
  parseFundList,
  parseSchemeList,
} from "./sebi-parser.job";

// The URL of SEBI's SID list page, used as the "current page" when building links.
const LIST_URL = "https://www.sebi.gov.in/sebiweb/other/OtherAction.do?doMutualFund=yes&mftype=2";

// A real-looking PDF link; its file name is a timestamp (2026-11-25) inside a "nov-2026" folder.
const PDF = "https://www.sebi.gov.in/sebi_data/mutualfundfile/nov-2026/1795581604496.pdf";

// Level 1 page: two funds. DSP has documents (the last cell is a getMutualFund link, with SEBI's
// extra space in the name and around the text); the second fund has none (the cell is "-").
const FUND_LIST_HTML = `
<table class="mutual-table"><tbody>
  <tr><td>1</td><td class="highlight-reco mutual">  DSP Mutual  Fund </td>
      <td><a href="javascript: getMutualFund('2', '140');">SID (2)</a></td></tr>
  <tr><td>2</td><td class="highlight-reco mutual">Empty Mutual Fund</td><td>-</td></tr>
</tbody></table>`;

// A page that is just the PDF viewer: an iframe whose file parameter is the PDF.
const DOCUMENT_PAGE_HTML = `<iframe src='https://www.sebi.gov.in/web/?file=${PDF}'></iframe>`;

// A page listing the schemes of one fund, each linking to its own document page.
const SCHEME_LIST_HTML = `
<table class="statistics-table"><tbody>
  <tr><td>1</td><td><a href="javascript: getFundDetails('16702');" class="mutual">Nifty 50 Index Fund</a></td></tr>
</tbody></table>`;

describe("parseFundList", () => {
  it("reads the fund name and ids and builds the detail URL from the list URL", () => {
    // WHAT: row 1 gives a clean name (the double space collapsed), fundId 140 (SEBI's mfId) and the full detail URL.
    // WHY:  this is level 1 of the scrape; a wrong id or URL would send us to the wrong fund page.
    const [dsp] = parseFundList(FUND_LIST_HTML, LIST_URL);

    expect(dsp).toEqual({
      fundName: "DSP Mutual Fund",
      fundId: 140,
      detailUrl: "https://www.sebi.gov.in/sebiweb/other/OtherAction.do?doGetFundDetails=yes&type=2&mfId=140",
    });
  });

  it("keeps a fund with no documents but gives it no ids", () => {
    // WHAT: the row whose last cell is "-" comes back with fundId null and detailUrl null.
    // WHY:  the scraper must skip it safely, and it is still a real fund (not "missing").
    const funds = parseFundList(FUND_LIST_HTML, LIST_URL);

    expect(funds[1]).toEqual({ fundName: "Empty Mutual Fund", fundId: null, detailUrl: null });
  });

  it("throws when the table has no rows", () => {
    // WHAT: a page without table.mutual-table rows makes parseFundList throw "No rows...".
    // WHY:  zero rows means SEBI changed its layout; we must fail loudly instead of saving nothing silently.
    expect(() => parseFundList("<html></html>", LIST_URL)).toThrow(/No rows/);
  });
});

describe("extractPdfUrl", () => {
  it("returns the file parameter of the iframe", () => {
    // WHAT: the PDF URL inside the iframe's "?file=" is returned on its own.
    // WHY:  that URL is the document link we store and serve.
    expect(extractPdfUrl(DOCUMENT_PAGE_HTML)).toBe(PDF);
  });

  it("returns null when the page has no iframe", () => {
    // WHAT: a page without an iframe gives null, not an error.
    // WHY:  the caller decides what a missing PDF means (record the error for that scheme and move on).
    expect(extractPdfUrl("<p>nothing</p>")).toBeNull();
  });
});

describe("classifyDetailPage", () => {
  it("recognises a document page, a scheme list and an unknown page by their content", () => {
    // WHAT: iframe with file= is "document"; getFundDetails links are "schemeList"; anything else is "unknown".
    // WHY:  one scraper code path must handle both SAI (a PDF at the fund page) and SID/KIM (a scheme list first),
    //       and "unknown" is how we notice that SEBI's layout changed.
    expect(classifyDetailPage(DOCUMENT_PAGE_HTML)).toBe("document");
    expect(classifyDetailPage(SCHEME_LIST_HTML)).toBe("schemeList");
    expect(classifyDetailPage("<p>new layout</p>")).toBe("unknown");
  });
});

describe("parseSchemeList", () => {
  it("returns each scheme with its mfdId and a document-page URL built from that id", () => {
    // WHAT: "Nifty 50 Index Fund" comes back with schemeId 16702 and a URL using mfdId=16702.
    // WHY:  level 3 of the scrape opens exactly these URLs; mfdId (a scheme's document) must not be confused with mfId (a fund).
    const fundPageUrl = "https://www.sebi.gov.in/sebiweb/other/OtherAction.do?doGetFundDetails=yes&type=2&mfId=140";

    const schemes = parseSchemeList(SCHEME_LIST_HTML, fundPageUrl);

    expect(schemes).toEqual([
      {
        schemeName: "Nifty 50 Index Fund",
        schemeId: 16702,
        detailUrl: "https://www.sebi.gov.in/sebiweb/other/OtherAction.do?doGetFundDetails=yes&mfdId=16702",
      },
    ]);
  });
});

describe("parseFilingDate", () => {
  it("decodes the upload time from the PDF file name", () => {
    // WHAT: 1795581604496 (milliseconds) inside the nov-2026 folder gives 2026-11-25T04:40:04.496Z.
    // WHY:  SEBI pages show no date, and "latest document" depends on filingDate, so we read it from the file name.
    expect(parseFilingDate(PDF)?.toISOString()).toBe("2026-11-25T04:40:04.496Z");
  });

  it("returns null when the decoded date does not fall in the folder's month", () => {
    // WHAT: the same file name under a "jan-2026" folder is rejected.
    // WHY:  the folder month is our cross-check that the file name really is a timestamp; if they disagree, never guess.
    const wrongMonthUrl = PDF.replace("nov-2026", "jan-2026");

    expect(parseFilingDate(wrongMonthUrl)).toBeNull();
  });

  it("returns null for URLs that do not follow SEBI's naming pattern", () => {
    // WHAT: a URL outside /mutualfundfile/<month>-<year>/<13 digits>.pdf gives null.
    // WHY:  this convention is observed, not documented; if SEBI changes it we want empty dates, not wrong ones.
    expect(parseFilingDate("https://example.com/sid.pdf")).toBeNull();
  });
});
