# Testing guide

Everything you need to run the MF Document Registry and try every endpoint by hand.

The service has two processes and one database:

- **API**: Express server. It only reads from the database.
- **Worker**: scrapes SEBI daily and saves the documents into MongoDB.
- **MongoDB** with Atlas Search (used for typo-tolerant scheme search).

---

## 1. Get it running

Pick one of the two options.

### Option A: Docker (easiest, only Docker needed)

```bash
docker compose up -d --build
```

This starts MongoDB (with Atlas Search), runs the one-time DB setup (indexes and the search index), then starts the API and the worker. The API is at `http://localhost:3000`.

- If port 3000 is taken: `API_PORT=3050 docker compose up -d --build` (then use 3050 in every URL below).
- Compose uses its own database. It never reads `MONGODB_URI` from your `.env`.

Create the first admin key (printed **once**, copy it):

```bash
docker compose exec api node dist/scripts/create-admin-key.script.js
```

Load some data from SEBI (the database starts empty):

```bash
docker compose exec worker node dist/scripts/scrape.script.js --type SAI               # all AMCs' SAIs, ~2 min
docker compose exec worker node dist/scripts/scrape.script.js --type SID --limit 20
docker compose exec worker node dist/scripts/scrape.script.js --type KIM --limit 20
```

Always pass `--type`. SAI is scraped first, and a bare `--limit 5` would stop after 5 SAIs, which have no schemes to search. A full scrape (no flags) takes over an hour because requests to SEBI are spaced 1.5 s apart.

New data appears in search a few seconds after a scrape finishes, once the search index catches up.

Handy commands:

| What | Command |
|---|---|
| Logs | `docker compose logs -f api worker` |
| Mongo shell | `docker compose exec mongo mongosh mf_registry` |
| Stop (keeps data) | `docker compose down` |
| Stop and wipe data | `docker compose down -v` |

### Option B: Local (Node + your own Atlas cluster)

Needs Node 20+ and a MongoDB Atlas cluster (search needs Atlas Search).

```bash
npm install
cp .env.example .env          # fill in MONGODB_URI and API_KEY_PEPPER
npm run setup-db              # indexes + Atlas Search index (once, and after schema changes)
npm run create-admin-key      # prints the admin key once
npm run scrape -- --type SID --limit 20
npm run scrape -- --type KIM --limit 20
npm run scrape -- --type SAI
npm run dev                   # API on http://localhost:3000
npm run worker                # optional, in a second terminal: daily scrape
```

`.env` values:

| Variable | Meaning |
|---|---|
| `MONGODB_URI` | Atlas connection string (required) |
| `API_KEY_PEPPER` | Secret for hashing API keys, at least 32 chars. Generate: `openssl rand -hex 32` (required) |
| `PORT` | API port, default 3000 |
| `LOG_LEVEL` | `error`, `warn`, `info`, `http` (default, shows access log), `debug` |
| `SCRAPE_CRON` | Daily scrape schedule in IST, default `0 2 * * *` |

### Automated tests

```bash
npm test            # unit tests (Vitest)
npm run typecheck   # TypeScript check
```

These do not need a database. The fuzzy search itself runs in Atlas, so it can only be checked with the curl commands below.

---

## 2. Set up shell variables

Every route except `/v1/health` needs an API key. Put the admin key from step 1 in a variable:

```bash
export BASE=http://localhost:3000/v1
export ADMIN_KEY=mfr_xxxxxx_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx   # the key printed by create-admin-key
```

The admin key has both the `read` and `admin` scopes, so it works for every endpoint.

Response shapes:

- Success: `{ "data": ... }`. Lists also have `page`, `limit`, `total`.
- Error: `{ "error": { "code", "message" } }`. Validation errors also include `details`.

---

## 3. Endpoints

### 3.1 `GET /v1/health`: liveness check (no key needed)

Confirms the API process is up.

```bash
curl -i $BASE/health
```

Expected: `200` and `{"data":{"status":"ok"}}`.

### 3.2 `GET /v1/schemes`: search schemes (scope: `read`)

Typo-tolerant search by scheme or AMC name. Each result includes the **latest** SID, KIM and SAI (`null` if none on file). SAI belongs to the AMC, so every scheme of the same AMC shows the same SAI.

| Query param | Required | Meaning |
|---|---|---|
| `q` | yes | Search text, 2 to 100 chars. Every word must match (a word may have up to 2 typos, first letter must be right) |
| `amc` | no | Restrict to one AMC by slug, e.g. `dsp`. Spelling variants like `DSP Mutual Fund` also work |
| `docType` | no | `SID` or `KIM`. Only schemes that have that document type. `SAI` is not allowed |
| `page` | no | Default 1 |
| `limit` | no | Default 20, max 50 |

Basic search:

```bash
curl -H "Authorization: Bearer $ADMIN_KEY" "$BASE/schemes?q=axis%20bluechip"
```

Typo on purpose (should still find it):

```bash
curl -H "Authorization: Bearer $ADMIN_KEY" "$BASE/schemes?q=axsi%20bluchip"
```

Filter by AMC and document type, with paging:

```bash
curl -H "Authorization: Bearer $ADMIN_KEY" "$BASE/schemes?q=overnight&amc=dsp&docType=SID&page=1&limit=5"
```

Expected shape:

```json
{
  "data": [
    {
      "id": "665f...",
      "name": "Axis Bluechip Fund",
      "amc": { "id": "665e...", "name": "Axis Mutual Fund" },
      "documents": {
        "SID": { "pdfUrl": "https://www.sebi.gov.in/...pdf", "filingDate": "2026-11-25" },
        "KIM": { "pdfUrl": "https://www.sebi.gov.in/...pdf", "filingDate": "2026-10-03" },
        "SAI": null
      }
    }
  ],
  "page": 1, "limit": 5, "total": 1
}
```

Notes:

- `filingDate` is in Indian time, and `null` if it could not be decoded from the PDF filename.
- An empty `data: []` with `total: 0` means no match, **or** the search index is missing or still building. If you expect results and get none, run `setup-db` and wait a few seconds.
- An unknown `amc` returns an empty list, not an error.

### 3.3 `GET /v1/schemes/:id`: one scheme (scope: `read`)

Same shape as one search result. Take an `id` from a search response.

```bash
curl -H "Authorization: Bearer $ADMIN_KEY" "$BASE/schemes/<scheme-id>"
```

Expected: `200` with `{ "data": { id, name, amc, documents } }`. Errors: `400 VALIDATION_ERROR` if the id is not 24 hex characters, `404 SCHEME_NOT_FOUND` if no such scheme.

### 3.4 `POST /v1/admin/clients`: create a client (scope: `admin`)

A client is a consumer of the API (a person or app). It owns the rate limit and holds keys.

| Body field | Required | Meaning |
|---|---|---|
| `name` | yes | Client name, max 100 chars |
| `rateLimitPerMinute` | no | Requests per minute, 1 to 10000, default 60 |

```bash
curl -X POST $BASE/admin/clients \
  -H "Authorization: Bearer $ADMIN_KEY" \
  -H "Content-Type: application/json" \
  -d '{"name":"Test Client","rateLimitPerMinute":5}'
```

Expected: `201` with `{ "data": { id, name, status: "ACTIVE", rateLimitPerMinute } }`. Save the `id`:

```bash
export CLIENT_ID=<id from the response>
```

(A low limit such as 5 makes the rate-limit test in section 4 quick.)

### 3.5 `POST /v1/admin/clients/:id/keys`: issue a key (scope: `admin`)

Creates an API key for a client. The raw key is in this response **only**. We store just its hash.

| Body field | Required | Meaning |
|---|---|---|
| `scopes` | yes | Non-empty array of `"read"` and/or `"admin"` |
| `expiresAt` | no | ISO date in the future, e.g. `2027-01-31T00:00:00Z`. Default: never expires |

```bash
curl -X POST $BASE/admin/clients/$CLIENT_ID/keys \
  -H "Authorization: Bearer $ADMIN_KEY" \
  -H "Content-Type: application/json" \
  -d '{"scopes":["read"]}'
```

Expected: `201` with `{ id, clientId, prefix, scopes, expiresAt, key }`. Save them:

```bash
export READ_KEY=<key from the response>
export KEY_ID=<id from the response>
```

Errors: `404 CLIENT_NOT_FOUND`, `400 VALIDATION_ERROR` (empty scopes, past `expiresAt`).

### 3.6 `POST /v1/admin/keys/:id/rotate`: rotate a key (scope: `admin`)

Issues a replacement key with the same scopes. The old key **keeps working for 24 hours**, then stops (an earlier expiry on the old key is never extended). No body needed.

```bash
curl -X POST $BASE/admin/keys/$KEY_ID/rotate \
  -H "Authorization: Bearer $ADMIN_KEY"
```

Expected: `201` with the new `key` (shown once), plus `rotatedKeyId` and `rotatedKeyExpiresAt`. Error: `409 KEY_NOT_ACTIVE` if the old key is revoked or expired, `404 KEY_NOT_FOUND`.

### 3.7 `POST /v1/admin/keys/:id/revoke`: revoke a key (scope: `admin`)

Blocks the key immediately. Safe to call twice.

```bash
curl -X POST $BASE/admin/keys/$KEY_ID/revoke \
  -H "Authorization: Bearer $ADMIN_KEY"
```

Expected: `200` with `{ "data": { "id": "...", "status": "REVOKED" } }`. Afterwards that key gets `401 KEY_REVOKED`.

---

## 4. Error cases worth trying

| Test | Command | Expected |
|---|---|---|
| No key | `curl -i "$BASE/schemes?q=axis"` | `401 MISSING_API_KEY` |
| Malformed key | `curl -i -H "Authorization: Bearer abc" "$BASE/schemes?q=axis"` | `401 INVALID_API_KEY` |
| Read key on an admin route | `curl -i -X POST $BASE/admin/clients -H "Authorization: Bearer $READ_KEY" -H "Content-Type: application/json" -d '{"name":"x"}'` | `403 INSUFFICIENT_SCOPE` |
| Query too short | `curl -i -H "Authorization: Bearer $ADMIN_KEY" "$BASE/schemes?q=a"` | `400 VALIDATION_ERROR` |
| Missing `q` | `curl -i -H "Authorization: Bearer $ADMIN_KEY" "$BASE/schemes"` | `400 VALIDATION_ERROR` |
| `docType=SAI` | `curl -i -H "Authorization: Bearer $ADMIN_KEY" "$BASE/schemes?q=axis&docType=SAI"` | `400 VALIDATION_ERROR` |
| `limit` over 50 | `curl -i -H "Authorization: Bearer $ADMIN_KEY" "$BASE/schemes?q=axis&limit=100"` | `400 VALIDATION_ERROR` |
| Bad scheme id | `curl -i -H "Authorization: Bearer $ADMIN_KEY" $BASE/schemes/123` | `400 VALIDATION_ERROR` |
| Unknown scheme id | `curl -i -H "Authorization: Bearer $ADMIN_KEY" $BASE/schemes/000000000000000000000000` | `404 SCHEME_NOT_FOUND` |
| Broken JSON body | `curl -i -X POST $BASE/admin/clients -H "Authorization: Bearer $ADMIN_KEY" -H "Content-Type: application/json" -d '{bad'` | `400 INVALID_JSON` |
| Unknown route | `curl -i -H "Authorization: Bearer $ADMIN_KEY" $BASE/nope` | `404 ROUTE_NOT_FOUND` |
| Revoked key | revoke `$KEY_ID` (3.7), then call `/schemes` with that key | `401 KEY_REVOKED` |

**Rate limit**: use the client created with `rateLimitPerMinute: 5` and its `$READ_KEY`. Send 6 requests quickly:

```bash
for i in 1 2 3 4 5 6; do
  curl -s -o /dev/null -w "%{http_code}\n" -H "Authorization: Bearer $READ_KEY" "$BASE/schemes?q=axis"
done
```

Expected: five `200`s, then `429` (`RATE_LIMITED`, with a `Retry-After` header). The counter is per client and resets each minute.

---

## 5. Suggested end-to-end walkthrough

1. Start the stack and create the admin key (section 1).
2. `GET /health` returns `ok` (3.1).
3. Create a client (3.4), then issue it a `read` key (3.5).
4. Search with the read key, including a typo (3.2). Pick a scheme `id`.
5. Fetch that scheme by id (3.3) and compare it with the search result.
6. Confirm the read key is refused on an admin route (section 4).
7. Rotate the read key (3.6). Both the old and new key work.
8. Revoke the old key (3.7). It now returns `401 KEY_REVOKED`; the new key still works.
9. Re-run the same scrape command from step 1. Search results and counts should not change (ingestion is idempotent: re-runs create no duplicates).

---

## 6. Troubleshooting

| Symptom | Likely cause |
|---|---|
| Search always returns `[]` | No data scraped yet, or the Atlas Search index is missing or still building. Run `setup-db`, scrape, and wait a few seconds |
| API exits at startup with "Invalid environment variables" | `MONGODB_URI` or `API_KEY_PEPPER` missing, or the pepper is under 32 chars |
| `401 INVALID_API_KEY` on a key you just created | Wrong `API_KEY_PEPPER` (the DB was created with a different pepper), or the key was copied incorrectly |
| Port already in use | Use `API_PORT=3050 docker compose up -d` (Docker) or set `PORT` in `.env` |
| Re-filed PDF fails to save on an older database | Run `npm run setup-db` once (it drops the old unique `sourceUrl_1` index) |
