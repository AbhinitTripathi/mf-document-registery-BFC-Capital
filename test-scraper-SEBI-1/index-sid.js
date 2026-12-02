// Prints the SID PDF URL(s) for one mutual fund from SEBI's website.
// Run: node index-sid.js

import { scrapeFundDocuments } from "./sebi-common.js";

// ---- change these to target another fund ----
const FUND_NAME = "DSP Mutual Fund";
// ---------------------------------------------
const DOC_TYPE = "SID";
const MFTYPE = 2; // SEBI's list-page id for this document type

try {
  const result = await scrapeFundDocuments({
    fundName: FUND_NAME,
    docType: DOC_TYPE,
    mftype: MFTYPE,
  });
  console.log(JSON.stringify(result, null, 2));
} catch (err) {
  console.error(`Error: ${err.message}`);
  process.exit(1);
}
