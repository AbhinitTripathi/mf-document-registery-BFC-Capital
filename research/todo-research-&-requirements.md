# MF Document Registry & Requirements Notes

## 1. Problem

There is no public API that serves official offer documents (SID, KIM, SAI, monthly factsheet) in structured form. The data is spread across SEBI's website, AMFI's website and 40+ AMC websites, where:

- the format is unstructured,
- the layout differs per site,
- naming differs per site,
- update frequency differs per site.

We need to build a service that bridges this gap:

1. A **scheme registry** (database of AMCs, schemes, documents)
2. **Workers** that keep it fresh
3. A **secure search API** for clients (any client, so responses are JSON)

> Mapping schemes to third-party data provider codes (e.g. Accord) is **out of scope**, but the design must leave a clean place for it. AMFI codes and ISINs are still used - they are our main matching keys.

### Documents in scope

| Document | What it is | Belongs to |
|---|---|---|
| SID (Scheme Information Document) | Full rulebook of a scheme | One scheme |
| KIM (Key Information Memorandum) | Short summary of the SID | Often several schemes in one PDF |
| SAI (Statement of Additional Information) | AMC-wide statutory information | The whole AMC |
| Monthly factsheet | Monthly portfolio and performance report | Usually the AMC (one PDF per month) |
| Addenda | Notices that change an SID/KIM | One or more schemes |

---

## 2. Research to do

- AMFI and SEBI listings: structure, layout, pagination, link patterns
- Where at least 2 AMCs publish their monthly factsheets: format, URL pattern, timing

---

## 3. Functional requirements

### 3.1 Scheme & document registry

- Entities: AMC, scheme, plan, document, document version
- Scheme status + status history, including mergers and successor pointers
- For every document, store:
  - Type (SID / KIM / SAI / factsheet / addendum)
  - Source URL - a **link string only**, not a file copy
  - Source (SEBI, AMFI, AMC)
  - Document date - the date *of the document* (e.g. factsheet for Oct 2026)
  - First seen timestamp - when *our system* first discovered it
  - Last updated timestamp - when the link health check last confirmed it is alive
  - Content hash
  - Link health (OK / MOVED / BROKEN)
  - Raw page URL the document was found on
- A generic `externalIdentifiers` collection (entity, provider, code). Populate only AMFI code and ISIN for now.

### 3.2 Ingestion system

- Discover documents from SEBI and AMFI listings
- Research where AMCs publish monthly factsheets (optional)
- Implement factsheet ingestion for **at least 2 AMCs (optional)**
- New AMCs must be added **without code changes to the core (optional)**
  - This is the **adapter pattern**. The core pipeline (fetch → dedupe → match → write or queue) never changes. Adding an AMC = one new adapter file + registering it in config.
- Match each discovered document to a scheme (or to the AMC, for SAI)
- Low-confidence matches go to a **review queue** instead of being written as facts (Do not implement review logic)
  - Build the backend: a `reviewQueue` collection (document + candidate schemes + confidence scores) and admin endpoints to list / approve / reject. A UI is bonus only.
- Store links, not file copies
- Write up the cost and legal trade-off of archiving PDFs (e.g. in S3) in the design doc — don't build it
  - Storage cost grows with every version; republishing AMC documents may violate their terms of use
- **Content hash:** download the PDF → hash it → discard it. Keep the hash, not the file. This detects:
  - same URL, new content → in-place update (new version)
  - different URL, same content → duplicate (same document)
- **Idempotency:** re-running a job must never create duplicates (use natural keys + content hashes + upserts)
- **Polite scraping:** per-host rate limiting, polite User-Agent, backoff with jitter, respect robots.txt, conditional requests with ETag / Last-Modified where available

### 3.3 Workers and scheduling

Plain cron (`node-cron`) is not enough: no retries, no run history, no on-demand trigger, and every running instance fires the job. Use a **job queue (BullMQ + Redis)** with repeatable jobs.

| Job | Schedule | Purpose |
|---|---|---|
| NFO & new filing scan | Daily | Catch drafts, final SIDs, new schemes, new AMCs |
| Scheme master sync (AMFI) | Daily | Detect renames, mergers, wind-ups, new plans |
| Link health check | Daily (active schemes), weekly (rest) | Find dead or moved links |
| SID/KIM addenda refresh | Weekly | Pick up in-place updates and addenda |
| Factsheet fetch | Monthly, retried daily until the new month's edition appears | Latest factsheet per AMC |
| SAI refresh | Monthly, extra checks after financial-year end | Catch yearly SAI updates |

Every job must be:

- Retryable
- Observable - track status, duration, items found, failures
- Triggerable on demand via an admin endpoint (Need to do)
- Never processed by two workers at the same time (distributed lock)

### 3.4 Client API

- **Search** by scheme name - tolerant of typos, abbreviations and old names
  - Filters: AMC, category, status, document type
  - Paginated
- **Get scheme** - current documents grouped by type, status, NFO dates, successor scheme if merged
- **Get document history** - for a scheme and document type
- **List AMCs** - with their SAI and latest factsheet
- **Changes feed** - everything updated since a timestamp, for incremental sync
  - Every entity needs an indexed `updatedAt`
  - Never hard-delete; status changes must show up in the feed
- **Pagination**
  - Offset (`?page=3&limit=20`) - fine for search results
  - Cursor (`?cursor=abc&limit=20`) - use for the changes feed, so new rows arriving mid-sync don't cause skipped or repeated items
- **Auth**
  - Per-client API keys
  - Scoped (read vs admin)
  - Revocable and rotatable
  - Per-client rate limits
  - Keys never stored in plain text (store a hash)
- Versioned under `/v1`, documented with OpenAPI, consistent error and response formats

---

## 4. Non-functional requirements

| Area | Requirement | What it means for us |
|---|---|---|
| Scale | 50 AMCs, 2,000+ schemes, 150,000+ plans (**verify — 2,000 × 4–8 plans ≈ 8k–16k; check NAVAll.txt row count**), 100,000+ document versions over time | Dataset is small; in-memory search index is viable |
| Search latency | p95 < 150 ms at 200 req/s | Indexes + in-memory fuzzy search (or Atlas Search) |
| Availability | Reads keep working when SEBI, AMFI or any AMC site is down | API reads only from our DB; never calls external sites in a request |
| Freshness | New NFO docs visible within 24 h of publication; factsheets within 48 h | Daily scans are enough |
| Correctness | No document shown against the wrong scheme; uncertain matches held for review | Review queue is mandatory |
| Resilience | A layout change at one source breaks only its adapter and raises an alert | Detect anomalies (e.g. 0 links found where 40 were found before), fail only that adapter, write nothing, alert |
| Observability | Structured logs; metrics per job and per source; alerting on failure and staleness | `pino` logs; `prom-client` metrics at `/metrics` (runs, failures, duration, items found, last success time) |
| Security | Hashed API keys, TLS, audit log of admin actions, input validation | Audit log = append-only record of who (which admin key) did what, when |
| Compliance | Links point to official sources; respect source terms of use; no investor personal data stored | Store links only; follow robots.txt |
| Operability | One-command local setup; config-driven schedules and adapters | `docker compose up`; cron expressions and source settings live in config, not code |

---

## 5. Edge cases

> **Note:** reconstructed list — replace with the exact 22 edge cases from section 3 of the assignment PDF.

| # | Situation | Example | How we detect it | What the system does |
|---|---|---|---|---|
| 1 | A scheme changes its name | ICICI Pru Bluechip → ICICI Pru Large Cap | Same AMFI code, different name in today's NAVAll.txt | Update the name; save the old one in `aliases` so search still finds it |
| 2 | An AMC is bought by another AMC | L&T MF → HSBC MF | AMC header changes for existing AMFI codes | Move schemes to the new AMC, keep the old AMC name as an alias, all in one transaction |
| 3 | Two schemes merge into one | Scheme X absorbed into Scheme Y | X's codes disappear from AMFI; an addendum announces the merger | Set X to `MERGED`, store `successor = Y`, keep X's history |
| 4 | A scheme is shut down | Fund wound up by the AMC | Codes disappear; AMC notice | Status `WOUND_UP`, record in status history, keep old documents as history |
| 5 | A fixed-term scheme ends on schedule | FMP or closed-ended fund reaches maturity | Maturity date passes; codes disappear | Status `MATURED` |
| 6 | One KIM PDF covers several schemes | One equity KIM covering 5 funds | Same PDF URL/hash matched to multiple schemes | Store one document, one link row per scheme (many-to-many) |
| 7 | One SAI covers all schemes of an AMC | HDFC's SAI | Document type is SAI | Attach it to the AMC, not to each scheme |
| 8 | Same name exists at many AMCs | "Nifty 50 Index Fund" at ~30 AMCs | Name match returns several candidates | Narrow by the AMC of the source site; if still unsure, send to review queue |
| 9 | A draft is filed but the scheme never launches | Draft SID on SEBI, no NFO ever | Draft exists, no AMFI code after a long time | Keep `DRAFT_FILED` (or `WITHDRAWN`); never show as active |
| 10 | NFO dates change or the NFO is extended | NFO extended by a week | AMC addendum, changed dates | Update NFO dates, log the change in history |
| 11 | A document is updated, URL stays the same | SID updated in place | Same URL, different content hash | Create a new document version; old one goes to history |
| 12 | The same document appears at two URLs | AMC mirrors a PDF | Different URL, same content hash | Treat as one document, no duplicate |
| 13 | A link moves or dies | AMC redesign; old link returns 404 or redirects | Link health check gets 404 or 301/302 | Mark link health `BROKEN` / `MOVED`; follow redirects; update URL if it's the same file |
| 14 | A new plan is added to an existing scheme | New Direct IDCW option | New AMFI code whose name groups to an existing scheme | Add a plan under the existing scheme, not a new scheme |
| 15 | This month's factsheet isn't out yet | AMC publishes on the 10th | Factsheet job finds last month's file | Don't fail; retry daily until the new month appears |
| 16 | A source website is down | SEBI unreachable | Timeouts / 5xx errors | Retry with backoff; API keeps serving existing data (marked stale if needed) |
| 17 | A source site changes its layout | Adapter finds 0 links where it found 40 | Sudden drop in links found, or parse errors | Fail only that adapter, write nothing, raise an alert |
| 18 | A side pocket is created | Debt fund segregates a defaulted bond | New scheme name containing "Segregated Portfolio" | Create as a separate scheme linked to its parent |
| 19 | A scheme changes category | Mid Cap → Flexi Cap | Category changes in AMFI data | Update category, log in history |
| 20 | An addendum changes an SID/KIM | Fund manager change notice | Addendum PDF linked to an existing SID | Store as a document linked to the scheme(s) and the SID |
| 21 | Names are written inconsistently | "Pru" vs "Prudential", "FoF" vs "Fund of Funds" | Search or matching misses | Normalise names; abbreviation dictionary in matching and search |
| 22 | A scheme appears on an AMC/SEBI site before AMFI lists it | New scheme in NFO | Document found, no AMFI code to match | Create as `DRAFT_FILED` / `NFO_OPEN` from the SEBI filing, or queue for review; never guess |

### Common principles behind the edge cases

1. **Never trust names; trust IDs.** Names change. AMFI codes and content hashes don't. Match by ID first, name only as a fallback.
2. **Never delete; record what happened.** Merges, closures, renames and new versions become status changes or history rows.
3. **When unsure, don't guess.** Ambiguous matches go to the review queue.
