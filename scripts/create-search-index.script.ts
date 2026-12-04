import { connectMongo, disconnectMongo } from "../src/db/mongo.db";
import { SchemeModel } from "../src/models/scheme.model";
import {
  SCHEME_SEARCH_INDEX,
  SEARCH_INDEX_MAX_POLLS,
  SEARCH_INDEX_POLL_INTERVAL_MS,
} from "../src/utils/constants.util";

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// Creates the Atlas Search index behind GET /v1/schemes, then waits until it is ready.
//   npm run create-search-index
// Safe to run again: if the index already exists it only reports its status.
// NOTE: a search against a missing or still-building index returns EMPTY results, not an error.
async function main() {
  await connectMongo();
  try {
    await SchemeModel.createCollection(); // an index needs an existing collection

    const findIndex = async () =>
      (await SchemeModel.listSearchIndexes()).find((i) => i.name === SCHEME_SEARCH_INDEX.name);

    if (!(await findIndex())) {
      await SchemeModel.createSearchIndex({ name: SCHEME_SEARCH_INDEX.name, definition: SCHEME_SEARCH_INDEX.definition });
      console.log(`Creating Atlas Search index "${SCHEME_SEARCH_INDEX.name}"...`);
    }

    // Building takes a minute or so, so check periodically (see the constants for timing).
    for (let i = 0; i < SEARCH_INDEX_MAX_POLLS; i++) {
      const index = await findIndex();
      if (index?.queryable) {
        console.log(`Index "${SCHEME_SEARCH_INDEX.name}" is ready (status ${index.status}).`);
        return;
      }
      console.log(`  waiting... status: ${index?.status ?? "PENDING"}`);
      await sleep(SEARCH_INDEX_POLL_INTERVAL_MS);
    }
    throw new Error("Index was not ready after 5 minutes; check Atlas > Search");
  } finally {
    await disconnectMongo();
  }
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
