# MF Document Registry

One API to find any Indian mutual fund scheme and get its current SID, KIM and SAI. A worker
scrapes SEBI's filings into MongoDB, and the API only reads from MongoDB, so searches keep working
when SEBI is down. The design and data model are in
[`MF Document Registry - PRD & ER Model.md`](./MF%20Document%20Registry%20-%20PRD%20%26%20ER%20Model.md).

## Quick start (Docker)

You only need Docker. One command starts MongoDB (with Atlas Search), sets up the indexes, and starts
the API and the worker:

```bash
docker compose up -d --build
```

The API runs on http://localhost:3000. If port 3000 is already taken, use `API_PORT=3050 docker compose up -d`.

The database starts empty. Create an admin key, then load a little data from SEBI:

```bash
# 1. First admin key (shown once, so copy it)
docker compose exec api node dist/scripts/create-admin-key.script.js

# 2. Some data: every AMC's SAI (~2 min), then a few SIDs and KIMs
docker compose exec worker node dist/scripts/scrape.script.js --type SAI
docker compose exec worker node dist/scripts/scrape.script.js --type SID --limit 20
docker compose exec worker node dist/scripts/scrape.script.js --type KIM --limit 20
```

Use `--type`, because a bare `--limit 5` stops after 5 SAIs: SAI is scraped first, and SAIs have no
schemes to search. A full scrape (no flags) takes over an hour, because requests to SEBI are spaced
1.5 s apart. Without these commands, the worker scrapes everything daily at 02:00 IST.
New data shows up in search a few seconds after a scrape finishes, once the search index catches up.

Then try it:

```bash
KEY=mfr_xxxxxx_...   # the key from step 1

curl -H "Authorization: Bearer $KEY" "localhost:3000/v1/schemes?q=lakshya%20overnigt&limit=5"   # typo on purpose
curl -H "Authorization: Bearer $KEY" "localhost:3000/v1/schemes/<id from the search>"
```

Useful commands:

| What | Command |
|---|---|
| Logs | `docker compose logs -f api worker` |
| Mongo shell | `docker compose exec mongo mongosh mf_registry` |
| Stop (keeps data) | `docker compose down` |
| Stop and wipe data | `docker compose down -v` |

Compose never reads `MONGODB_URI` from your `.env`, so it can't touch your Atlas cluster. It uses a
dev-only `API_KEY_PEPPER` unless you set one (`API_KEY_PEPPER=... docker compose up -d`).

## Local development (without Docker)

Needs Node 20+ and a MongoDB Atlas cluster, since search uses Atlas Search.

```bash
npm install
cp .env.example .env        # set MONGODB_URI and API_KEY_PEPPER
npm run setup-db            # indexes + Atlas Search index (run once, and after schema changes)
npm run create-admin-key
npm run scrape -- --type SID --limit 20
npm run dev                 # API with reload on http://localhost:3000
npm run worker              # scheduled scraper (separate terminal)
```

> **Existing database from before this change?** Run `npm run setup-db` once. It drops the old
> unique `sourceUrl_1` index on `documents`. Until then, a re-filed PDF fails to save.

| Script | Does |
|---|---|
| `npm run dev` / `npm start` | API (dev with reload / compiled) |
| `npm run worker` | Daily SEBI scrape on `SCRAPE_CRON` (Indian time) |
| `npm run scrape -- [--type SAI\|SID\|KIM] [--limit N]` | One scrape now |
| `npm run setup-db` | Sync collection indexes, create the search index |
| `npm run create-admin-key` | First admin key |
| `npm test` / `npm run typecheck` | Unit tests / type check |

## API

Every `/v1` route except `/v1/health` needs `Authorization: Bearer <key>`.

| Endpoint | Scope | Does |
|---|---|---|
| `GET /v1/health` | none | Liveness |
| `GET /v1/schemes?q=&amc=&docType=&page=&limit=` | read | Typo-tolerant search; each result has its latest SID, KIM and SAI |
| `GET /v1/schemes/:id` | read | One scheme in the same shape |
| `POST /v1/admin/clients` | admin | `{ "name", "rateLimitPerMinute"? }` |
| `POST /v1/admin/clients/:id/keys` | admin | `{ "scopes": ["read"], "expiresAt"? }`; returns the raw key once |
| `POST /v1/admin/keys/:id/rotate` | admin | New key; the old one keeps working for 24 h |
| `POST /v1/admin/keys/:id/revoke` | admin | Blocks the key immediately |

Errors always look like `{ "error": { "code", "message" } }`. Examples: `400 VALIDATION_ERROR`,
`400 INVALID_JSON`, `401 MISSING_API_KEY`, `403 INSUFFICIENT_SCOPE`, `404 SCHEME_NOT_FOUND`,
`429 RATE_LIMITED`.

## Layout

```
src/
  app.ts, index.ts        Express app and process entry
  routes/ controllers/    HTTP layer
  middlewares/            auth, rate limit, errors, access log
  models/                 Mongoose models (5 collections)
  jobs/                   SEBI scraper: http, parser, scraper, ingest, schedule
  utils/ validators/      constants, env, search pipeline, zod schemas
scripts/                  worker, scrape, setup-db, create-admin-key
research/                 domain research and scraper spikes
```
