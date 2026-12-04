import { parseArgs } from "node:util";
import { connectMongo, disconnectMongo } from "../src/db/mongo.db";
import { DOC_TYPES, type DocType } from "../src/utils/constants.util";
import { ingestDocuments } from "../src/jobs/sebi-ingest.job";
import { scrapeSebi } from "../src/jobs/sebi-scraper.job";

// One-off scrape from the command line. Scrapes SEBI, then saves to MongoDB:
//   npm run scrape -- --limit 5
//   npm run scrape -- --type SID --limit 30
async function main() {
  const { values } = parseArgs({
    options: { limit: { type: "string" }, type: { type: "string" } },
  });

  const limit = values.limit ? Number(values.limit) : undefined;
  if (limit !== undefined && (!Number.isInteger(limit) || limit < 1)) {
    throw new Error("--limit must be a positive whole number");
  }

  const type = values.type?.toUpperCase();
  if (type && !DOC_TYPES.includes(type as DocType)) {
    throw new Error(`--type must be one of ${DOC_TYPES.join(", ")}`);
  }

  await connectMongo();
  try {
    const scrape = await scrapeSebi({ limit, types: type ? [type as DocType] : undefined });
    const ingest = await ingestDocuments(scrape.documents);
    console.log(
      JSON.stringify(
        { scraped: scrape.documents.length, scrapeErrors: scrape.errors, durationMs: scrape.durationMs, ingest },
        null,
        2,
      ),
    );
  } finally {
    await disconnectMongo();
  }
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
