// Every fixed value the app uses lives here, so there is one place to read and tune them.
// This file imports nothing from the app, so any other file can import it without cycles.

// ---------------------------------------------------------------------------
// Documents, scopes and statuses
// ---------------------------------------------------------------------------

export const DOC_TYPES = ["SAI", "SID", "KIM"] as const;
export type DocType = (typeof DOC_TYPES)[number];

// Document types a scheme itself can have. SAI belongs to the AMC, so it is not
// offered as a search filter.
export const SCHEME_DOC_TYPES = ["SID", "KIM"] as const;
export type SchemeDocType = (typeof SCHEME_DOC_TYPES)[number];

// The one document type that belongs to the AMC, not to a scheme.
export const AMC_DOC_TYPE: DocType = "SAI";

export const SCOPES = ["read", "admin"] as const;
export type Scope = (typeof SCOPES)[number];

export const CLIENT_STATUS = { ACTIVE: "ACTIVE", SUSPENDED: "SUSPENDED" } as const;
export const KEY_STATUS = { ACTIVE: "ACTIVE", REVOKED: "REVOKED" } as const;

// Where a document was found. Other sources (AMFI, AMC sites) can be added later.
export const DOCUMENT_SOURCE = { SEBI: "SEBI" } as const;

// ---------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------

export const API_BASE_PATH = "/v1";

export const DEFAULT_PAGE = 1;
export const DEFAULT_PAGE_LIMIT = 20;
export const MAX_PAGE_LIMIT = 50;

export const SEARCH_QUERY_MIN_LENGTH = 2;
export const SEARCH_QUERY_MAX_LENGTH = 100;
export const NAME_MAX_LENGTH = 100; // client names, AMC filter values

// ---------------------------------------------------------------------------
// Rate limiting and admin
// ---------------------------------------------------------------------------

export const RATE_LIMIT_WINDOW_MS = 60_000; // limits are counted per minute
export const DEFAULT_RATE_LIMIT_PER_MINUTE = 60;
export const MAX_RATE_LIMIT_PER_MINUTE = 10_000;

// The client created by `npm run create-admin-key`.
export const ADMIN_CLIENT_NAME = "Admin";
export const ADMIN_RATE_LIMIT_PER_MINUTE = 600;

// ---------------------------------------------------------------------------
// API keys. Format: mfr_<6-char prefix>_<32 random chars>
// ---------------------------------------------------------------------------

export const API_KEY_PREFIX = "mfr";
export const API_KEY_ID_LENGTH = 6; // the readable part stored in plain text
export const API_KEY_SECRET_LENGTH = 32;
export const API_KEY_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
export const API_KEY_FORMAT = new RegExp(
  `^${API_KEY_PREFIX}_[A-Za-z0-9]{${API_KEY_ID_LENGTH}}_[A-Za-z0-9]{${API_KEY_SECRET_LENGTH}}$`,
);
export const MIN_API_KEY_PEPPER_LENGTH = 32;

// After a rotation the old key keeps working for this long.
export const KEY_ROTATION_GRACE_MS = 24 * 60 * 60 * 1000;

// ---------------------------------------------------------------------------
// Environment defaults and allowed values (see env.util.ts)
// ---------------------------------------------------------------------------

export const NODE_ENVS = ["development", "test", "production"] as const;
export const LOG_LEVELS = ["error", "warn", "info", "http", "debug"] as const;
export const DEFAULT_PORT = 3000;
export const DEFAULT_LOG_LEVEL = "http"; // "http" also shows the per-request access log
export const DEFAULT_SCRAPE_CRON = "0 2 * * *"; // every day at 02:00
export const DEFAULT_MONGO_CONNECT_RETRIES = 5;

// ---------------------------------------------------------------------------
// Database connection
// ---------------------------------------------------------------------------

export const MONGO_SERVER_SELECTION_TIMEOUT_MS = 5_000; // fail fast when the database is unreachable
export const MONGO_RETRY_BASE_DELAY_MS = 1_000; // wait ~1s after the first failure, then 2s, 4s, ...
export const MONGO_RETRY_MAX_DELAY_MS = 30_000; // never wait longer than this between attempts
export const MONGO_RETRY_JITTER_MS = 500; // random extra wait so retries do not line up

// ---------------------------------------------------------------------------
// Names and search
// ---------------------------------------------------------------------------

// Words that carry no identity for matching: "Axis Bluechip Fund - Direct Growth"
// and "Axis Bluechip" should reduce to the same text.
export const NOISE_WORDS = new Set(["fund", "direct", "growth"]);

export const MAX_SEARCH_TOKENS = 8; // a longer query adds cost but no accuracy
export const SEARCH_FUZZY_MAX_EDITS = 2; // typos tolerated per word (Atlas Search maximum)
export const SEARCH_FUZZY_PREFIX_LENGTH = 1; // the first letter must be right, which cuts false matches

// Atlas Search index behind GET /v1/schemes. Created with `npm run setup-db`.
// `name`/`amcName` are searchable text; `amcId` and `docTypes` are exact-match filters.
export const SCHEME_SEARCH_INDEX = {
  name: "scheme_search",
  definition: {
    mappings: {
      dynamic: false,
      fields: {
        name: { type: "string" },
        amcName: { type: "string" },
        amcId: { type: "objectId" },
        docTypes: { type: "token" },
      },
    },
  },
} as const;

export const SEARCH_INDEX_POLL_INTERVAL_MS = 5_000; // how often to check if a new index is ready
export const SEARCH_INDEX_MAX_POLLS = 60; // 60 x 5s = give up after 5 minutes

// "Latest" document = newest filingDate, with firstSeenAt as the tie-break.
export const NEWEST_DOCUMENT_FIRST = { filingDate: -1, firstSeenAt: -1 } as const;

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

export const DISPLAY_TIME_ZONE = "Asia/Kolkata"; // SEBI's timezone; dates in responses use it
// SCRAPE_CRON is read in Indian time, whatever the server's clock is set to (containers run in UTC).
export const SCRAPE_TIME_ZONE = "Asia/Kolkata";
export const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
export const MONTH_ABBREVIATIONS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"] as const;

// ---------------------------------------------------------------------------
// SEBI scraper
// ---------------------------------------------------------------------------

// SEBI's list page for each document type differs only in the `mftype` query value.
export const MFTYPE_BY_DOC_TYPE: Record<DocType, number> = { SAI: 1, SID: 2, KIM: 3 };

export const SEBI_BASE_URL = "https://www.sebi.gov.in/";
export const SEBI_LIST_URL = `${SEBI_BASE_URL}sebiweb/other/OtherAction.do?doMutualFund=yes&mftype=`;

// Identify ourselves honestly so SEBI can see who is calling.
export const SEBI_USER_AGENT = "mf-document-registry/0.1 (educational project; polite scraper)";

export const SEBI_REQUEST_TIMEOUT_MS = 15_000; // give up on one request after 15 seconds
export const SEBI_MIN_REQUEST_GAP_MS = 1_500; // minimum pause between any two requests
export const SEBI_MAX_RETRIES = 2; // extra attempts after a network error, 429 or 5xx
export const SEBI_RETRY_BASE_DELAY_MS = 1_000; // first retry waits ~1s, the next ~2s (plus jitter)
export const SEBI_RETRY_JITTER_MS = 500;
