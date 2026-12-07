import { connectMongo, disconnectMongo } from "../src/db/mongo.db";
import { AmcModel } from "../src/models/amc.model";
import { ApiClientModel } from "../src/models/api-client.model";
import { ApiKeyModel } from "../src/models/api-key.model";
import { DocumentModel } from "../src/models/document.model";
import { SchemeModel } from "../src/models/scheme.model";
import {
  SCHEME_SEARCH_INDEX,
  SEARCH_INDEX_MAX_POLLS,
  SEARCH_INDEX_POLL_INTERVAL_MS,
} from "../src/utils/constants.util";

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// Prepares the database, then exits:
//   1. makes each collection's indexes match its schema (also drops indexes the schemas
//      no longer declare, e.g. the old unique `sourceUrl_1` on documents)
//   2. creates the Atlas Search index behind GET /v1/schemes and waits until it is ready
//   npm run setup-db
// Safe to run again: if everything already exists it only reports the status.
// NOTE: a search against a missing or still-building index returns EMPTY results, not an error.
async function main() {
  await connectMongo();
  try {
    await SchemeModel.createCollection(); // a search index needs an existing collection
    for (const model of [AmcModel, SchemeModel, DocumentModel, ApiClientModel, ApiKeyModel]) {
      const dropped = await model.syncIndexes();
      if (dropped.length > 0) console.log(`${model.collection.name}: dropped old indexes ${dropped.join(", ")}`);
    }
    console.log("Collection indexes are in sync.");

    // On a fresh local container the search engine can start a little after the database
    // itself, so failed calls are retried until the polling budget runs out.
    for (let i = 0; i < SEARCH_INDEX_MAX_POLLS; i++) {
      try {
        const index = (await SchemeModel.listSearchIndexes()).find((idx) => idx.name === SCHEME_SEARCH_INDEX.name);
        if (!index) {
          await SchemeModel.createSearchIndex({ name: SCHEME_SEARCH_INDEX.name, definition: SCHEME_SEARCH_INDEX.definition });
          console.log(`Creating Atlas Search index "${SCHEME_SEARCH_INDEX.name}"...`);
        } else if (index.queryable) {
          console.log(`Index "${SCHEME_SEARCH_INDEX.name}" is ready (status ${index.status}).`);
          return;
        } else {
          console.log(`  waiting... status: ${index.status ?? "PENDING"}`);
        }
      } catch (err) {
        console.log(`  search not available yet: ${(err as Error).message}`);
      }
      await sleep(SEARCH_INDEX_POLL_INTERVAL_MS);
    }
    throw new Error("Search index was not ready after 5 minutes; check Atlas > Search");
  } finally {
    await disconnectMongo();
  }
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
