# MF Document Registry - PRD & ER Model 

## Overview 

The MF Document Registry is a backend service that gives Prodigy Pro one API to find any Indian mutual fund scheme and get its current regulatory documents (SID, KIM, SAI) without visiting SEBI or AMC websites. 

Today these PDFs are spread across SEBI's filings pages and about 45 AMC websites, with inconsistent names and no stable identifiers. Schemes get renamed, merged and moved between AMCs, so a name a user remembers often no longer matches anything on the source site. 

For the scope of this assignment I will be focusing on SEBI's website for SAI, SID & KIM documents. The design is open for extension if and when we want to add scraped data from AMFI or the AMC's websites. 

## Phase 1 scope 

Phase 1 builds one complete path: a worker scrapes SEBI for SID, KIM and SAI, stores them in MongoDB, and an API lets a client search a scheme and get its PDF links. 

### **Built in Phase 1** 

- A scheduled SEBI scraper that runs as its own process, never on a user request. 

- A MongoDB model with five collections: AMCs, schemes, documents, API clients, API keys. 

- Search by scheme name with typo tolerance, filterable by AMC and document type, paginated. 

- Get one scheme with its latest SID, KIM and its AMC's SAI. 

- API key auth on every endpoint: per-client keys stored only as hashes, read and admin scopes, revocation, rotation and per-client rate limits. 

**Not built, discussed in the interview:** former names and abbreviations, document history endpoint, mergers, AMFI data, NFOs, factsheets, changes feed. The last section of this doc gives the plan for each. 

## How it works 

The system is two Node.js processes sharing one MongoDB: a **worker** that writes data from SEBI, and an **API** that only reads it. If the scraper fails, search keeps working on the last good data. 

Page 1 of 8 

**Worker: one scrape run** (On demand with `npm run scrape -- --limit 5` ) 

1. For each document type (SAI, SID, KIM), fetch SEBI's list page (`mftype` 1, 2, 3). Each row is a fund house (AMC) whose last cell links to its documents, or `-` if it has none.

2. Open each fund's page. For SAI this is the PDF viewer itself; for SID and KIM it is a list of schemes, and each scheme's own page is opened. The PDF URL is the `file` parameter of the page's iframe. A page is told apart by its content, so one code path handles both shapes.

3. AMC and scheme names come from the page structure, so no title parsing is needed. `filingDate` is decoded from the PDF filename (SEBI names uploads by epoch milliseconds) and checked against the filename's month folder; if it doesn't match, it is left empty. A fund or scheme that fails is logged and skipped, and a list page with 0 rows fails only its own document type.

4. Upsert the AMC by its slug (name lowercased, "mutual fund" dropped, spaces removed, so spelling variants collapse to one AMC).

5. For SID and KIM, upsert the scheme by AMC and normalized name. SAI skips this step because it belongs to the AMC.

6. Upsert the document by its SEBI page URL plus its `pdfUrl`. SEBI keeps one page per scheme (per AMC for SAI) and swaps the PDF on it when the AMC files again, so a new PDF becomes a new row and the old one stays as history. A KIM shared by several schemes gets one row per scheme with the same `pdfUrl`. Insert it if new, otherwise only update `lastSeenAt` .

Every write is an upsert on a unique key, so running the scraper twice creates no duplicates. That makes retries and daily re-runs safe. 

### **API: one search request** 

The client calls `GET /v1/schemes?q=axis bluechip` . The API queries the `schemes` collection, then fetches the newest SID and KIM for each result plus its AMC's newest SAI, and returns them together. SEBI is never contacted. 

## Data model 

Five collections cover Phase 1: three hold the registry data and two control API access. SID and KIM belong to a scheme; SAI belongs to the AMC, because one SAI covers every scheme of that fund house. 

Page 2 of 8 

### Search reads schemes; documents belong to a scheme, or to the AMC for SAl 

Top row: registry data filled by the SEBI scraper · bottom row: who may call the API 

1:N · an AMC owns its SAI 



<!-- Start of picture text -->
AMC 1:N SCHEME 1:N DOCUMENT<br>PK_id PK_id PK_id<br>name FK amcld → AMC type: SID | KIM | SAI<br>slug (unique) name, normalizedName FK amcld → AMC<br>createdAt, updatedAt amcName (copied for search) FK schemeld → SCHEME | null<br>docTypes[] title, sourceUrl<br>createdAt, updatedAt pdfUrl (unique with sourceUrl), filingDate<br>firstSeenAt, lastSeenAt<br><!-- End of picture text -->



<!-- Start of picture text -->
API_CLIENT API_KEY<br>1:N<br>PK_id PK_id<br>name FK clientId → API_CLIENT<br>status: ACTIVE | SUSPENDED prefix, keyHash (unique)<br>rateLimitPerMinute scopes[], status, expiresAt<br>lastUsedAt, createdAt<br><!-- End of picture text -->

schemeld is null for SAI · the latest document is the newest filingDate per type 

ER model · 5 entities, 5 MongoDB collections 

### **Collections** 

|Collection|One row is|Key fields|
|---|---|---|
|`amcs`|A fund house, e.g. Axis Mutual<br>Fund|`name`,<br>`slug`|
|`schemes`|A fund, e.g. Axis Bluechip<br>Fund|`amcId`,<br>`name`,<br>`normalizedName`,<br>`amcName`,<br>`docTypes[]`|
|`documents`|One PDF filed on SEBI|`type`,<br>`amcId`,<br>`schemeId`(null for SAI),<br>`sourceUrl`,<br>`pdfUrl`,<br>`filingDate`|
|`api_clients`|A consumer of the API, e.g.<br>Prodigy Pro|`name`,<br>`status`,<br>`rateLimitPerMinute`|
|`api_keys`|One key belonging to a client|`clientId`,<br>`prefix`,<br>`keyHash`,<br>`scopes[]`,<br>`status`,<br>`expiresAt`|



### **Indexes** 

|Collection|Index|Why|
|---|---|---|
|amcs|`{ slug: 1 }`unique|One row per AMC, safe upserts|



Page 3 of 8 

|Collection|Index|Why|
|---|---|---|
|schemes|`{ amcId: 1, normalizedName: 1 }`<br>unique|No duplicate schemes within an AMC|
|schemes|Atlas Search index on<br>`name`,<br>`amcName`|Typo-tolerant search|
|documents|`{ sourceUrl: 1, pdfUrl: 1 }`<br>unique|Re-running the scraper never<br>duplicates a filing; a re-filed PDF<br>on the same page is a new version|
|documents|`{ schemeId: 1, type: 1,`<br>`filingDate: -1 }`|Newest SID and KIM for a scheme|
|documents|`{ amcId: 1, type: 1,`<br>`filingDate: -1 }`|Newest SAI for an AMC|
|api_keys|`{ keyHash: 1 }`unique|Find the key on every request in one<br>indexed lookup|
|api_keys|`{ clientId: 1 }`|List a client's keys|



### **Two simplifications worth explaining** 

- **No** **`isLatest` flag.** "Latest" is the document with the newest `filingDate` for that scheme and type, which the index above answers directly. Old versions are never deleted, so history is already stored. 

- **`amcName` copied onto schemes.** Search can then match "axis bluechip" against one 

- collection in one query. AMC names almost never change, so the copy is cheap to keep correct. 

## Search API 

Phase 1 exposes two read endpoints under `/v1` . 

|Endpoint|Returns|
|---|---|
|`GET /v1/schemes?`|Matching schemes, each with its latest|
|`q=&amc=&docType=&page=&limit=`|SID, KIM and SAI|
|`GET /v1/schemes/:id`|One scheme with its latest documents|
||grouped by type|



**Example:** `GET /v1/schemes?q=axsi bluechip&limit=1` 

Page 4 of 8 

```
{
  "data": [{
    "id": "6750a1...",
    "name": "Axis Bluechip Fund",
    "amc": { "id": "6750a0...", "name": "Axis Mutual Fund" },
    "documents": {
      "SID": { "pdfUrl": "https://www.sebi.gov.in/...pdf", "filingDate":
"2026-05-12" },
      "KIM": { "pdfUrl": "https://www.sebi.gov.in/...pdf", "filingDate":
"2026-05-12" },
      "SAI": { "pdfUrl": "https://www.sebi.gov.in/...pdf", "filingDate":
"2026-07-01" }
    }
  }],
  "page": 1, "limit": 1, "total": 1
}
```

A document type with nothing on file returns `null` , so the client can always read the same three keys. 

### **How search works** 

- **Typos:** Atlas Search fuzzy matching on `name` and `amcName` (up to 1 edit for short words, 2 for longer ones). "axsi bluchip" still finds Axis Bluechip Fund. 

- **Normalization:** names are lowercased, `&` becomes `and` , punctuation and noise words ( `fund` , `direct` , `growth` ) are removed before storing `normalizedName` . 

- **Filters:** `amc` (AMC slug) and `docType` (scheme has that document type) narrow results without affecting ranking. 

- **Pagination:** `page` and `limit` (default 20, max 50), ordered by relevance. 

- **Errors:** every failure returns `{ "error": { "code", "message" } }` , e.g. 400 `VALIDATION_ERROR` for a missing `q` , 404 `SCHEME_NOT_FOUND` . 

## Auth 

Every `/v1` request carries an API key in `Authorization: Bearer <key>` . The server stores only an HMAC-SHA256 hash of each key, so a database leak exposes no usable keys. 

**Key format:** `mfr_<6-char prefix>_<32 random chars>` . The prefix is stored in plain text so a key can be recognised in logs and admin listings; the hash covers the whole key. The raw key is shown once, when it is created. 

Page 5 of 8 

**Why HMAC-SHA256 and not bcrypt:** bcrypt is slow on purpose because human passwords are guessable. API keys are long random strings the server generates, so they can't be guessed and slowness only adds latency. HMAC is also deterministic, so the key is found with one indexed lookup on `keyHash` . Its secret (the pepper) lives in `.env` , not the database. 

|Requirement|How Phase 1 meets it|
|---|---|
|Per-client keys|A client in<br>`api_clients`can hold several keys in<br>`api_keys`|
|Scoped (read vs admin)|`scopes: ["read"]`or<br>`["read", "admin"]`;<br>`requireScope("admin")`guards admin routes|
|Revocable|Setting<br>`status: REVOKED`blocks the key on its<br>next request|
|Rotatable|Rotation issues a new key and sets<br>`expiresAt`24<br>hours ahead on the old one, so the client can<br>switch without downtime|
|Per-client rate limits|`express-rate-limit`keyed on<br>`clientId`, using<br>the client's<br>`rateLimitPerMinute`; rotating a key<br>doesn't reset the counter|
|Never stored in plain text|Only<br>`prefix`and<br>`keyHash`are saved|



### **Request flow** 

1. No key in the header → 401 `MISSING_API_KEY` . 

2. Hash the key and look up `keyHash` . Not found → 401 `INVALID_API_KEY` . 

3. Key revoked, past `expiresAt` , or client suspended → 401 `KEY_REVOKED` / `KEY_EXPIRED` . 

4. Over the client's rate limit → 429 `RATE_LIMITED` with a `Retry-After` header. 

5. Route needs a scope the key lacks → 403 `INSUFFICIENT_SCOPE` . 

**Admin endpoints** (admin scope) 

|Endpoint|Does|
|---|---|
|`POST /v1/admin/clients`|Create a client with its rate limit|
|`POST /v1/admin/clients/:id/keys`|Issue a key with chosen scopes; returns the raw<br>key once|



Page 6 of 8 

|Endpoint|Does|
|---|---|
|`POST /v1/admin/keys/:id/rotate`|Issue a replacement key; the old one expires in 24<br>hours|
|`POST /v1/admin/keys/:id/revoke`|Revoke a key immediately|



**The first admin key** can't come from the API, since issuing keys needs an admin key. A one-off script, `npm run create-admin-key` , creates it and prints it once. 

**Phase 1 limitation:** rate-limit counters are kept in memory, which is correct for one API instance. Running several instances would need a shared Redis store. 

## For the interview: what comes next 

Each remaining requirement extends the Phase 1 model without restructuring it. These are the planned answers, not built yet. 

|Requirement|How it would be added|
|---|---|
|Former names and abbreviations ("Axis<br>Long Term Equity", "ICICI Pru")|A<br>`names[]`array on each scheme with<br>`CURRENT`/<br>`FORMER`/<br>`ABBREVIATION`entries,<br>indexed for search, plus an Atlas Search<br>synonyms list (<br>`pru`=<br>`prudential`)|
|Document history|Already stored, since documents are never<br>deleted; only the<br>`GET`<br>`/v1/schemes/:id/documents?type=`endpoint<br>is needed|
|Mergers and successor scheme|`status`and<br>`successorSchemeId`on schemes;<br>AMC acquisitions via<br>`successorAmcId`|
|List AMCs with SAI and factsheet|`GET /v1/amcs`; factsheets as a new document<br>type scraped monthly from AMC sites|
|Category, status, AMFI codes|Daily import of AMFI's<br>`NAVAll.txt`to fill<br>`category`,<br>`amfiSchemeCodes`and detect<br>closed schemes|
|NFOs|Daily AMFI NFO scrape;<br>`status: NFO`plus<br>open and close dates on the scheme|
|Changes feed|`GET /v1/changes?since=`using an<br>`updatedAt`index on every collection|



Page 7 of 8 

|Requirement|How it would be added|
|---|---|
|Scrape monitoring|A<br>`scrape_runs`collection (status, counts,<br>errors) the app can query, alongside Winston<br>logs|
|Unmatched SEBI titles|Store raw filings separately and put low-<br>confidence matches in an admin review queue<br>instead of skipping them|
|Broken SEBI links|Mirror PDFs to object storage (S3) with a<br>content hash|
|Scale|Run the worker on a job queue (BullMQ +<br>Redis); share rate-limit counters across API<br>instances in Redis|



## Build order 

1. **Skeleton:** TypeScript, Express, Mongoose, `/v1` router, central error handler, Winston logging, `.env` config. 

2. **Models:** `Amc` , `Scheme` , `Document` , `ApiClient` , `ApiKey` with the indexes above, plus the `normalizeName()` helper and its unit tests. 

3. **Auth:** `create-admin-key` script, `authenticate` and `requireScope` middleware, rate limiter, admin key endpoints. 

4. **Worker:** connect the existing SEBI scraper to the upsert logic; run `npm run scrape - - --limit 5` and check the 5 filings in MongoDB. 

5. **Get scheme:** `GET /v1/schemes/:id` with latest documents grouped by type. 

6. **Search:** start with a regex match on `normalizedName` so the endpoint works end to end, then switch to the Atlas Search fuzzy index. 

7. **Schedule and document:** `node-cron` daily run, README with setup steps and example requests. 

Page 8 of 8 

