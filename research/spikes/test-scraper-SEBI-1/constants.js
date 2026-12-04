// Constants shared by every document script. No logic here, only values.

// List pages differ only by the `mftype` query value: 1 = SAI, 2 = SID, 3 = KIM.
export const LIST_BASE_URL =
  "https://www.sebi.gov.in/sebiweb/other/OtherAction.do?doMutualFund=yes&mftype=";

// Identify ourselves honestly so SEBI can see who is calling.
export const USER_AGENT = "sebi-doc-spike/1.0 (learning project; Node fetch)";

export const TIMEOUT_MS = 15_000; // give up on any single request after 15s
export const DELAY_MS = 1_500; // minimum gap between any two requests
export const LARGE_FUND_THRESHOLD = 50; // above this many schemes, warn about run time
