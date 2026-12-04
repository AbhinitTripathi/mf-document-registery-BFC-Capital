import { connectMongo, disconnectMongo } from "../src/db/mongo.db";
import { ApiClientModel } from "../src/models/api-client.model";
import { ApiKeyModel } from "../src/models/api-key.model";
import { generateApiKey } from "../src/utils/api-key.util";
import { ADMIN_CLIENT_NAME, ADMIN_RATE_LIMIT_PER_MINUTE, SCOPES } from "../src/utils/constants.util";

// Creates the very first admin key. The API can't do it, because issuing keys needs an admin key.
//   npm run create-admin-key
// The raw key is printed once and never stored.
async function main() {
  await connectMongo();

  // Reuse the "Admin" client if it already exists, so running this twice makes no duplicate client.
  const client = await ApiClientModel.findOneAndUpdate(
    { name: ADMIN_CLIENT_NAME },
    { $setOnInsert: { name: ADMIN_CLIENT_NAME, rateLimitPerMinute: ADMIN_RATE_LIMIT_PER_MINUTE } },
    { upsert: true, returnDocument: "after" },
  );

  const { rawKey, prefix, keyHash } = generateApiKey();
  await ApiKeyModel.create({ clientId: client._id, prefix, keyHash, scopes: [...SCOPES] });

  console.log(`Admin key created (client ${client.id}, prefix ${prefix}).`);
  console.log("Copy it now, it will not be shown again:\n");
  console.log(rawKey);

  await disconnectMongo();
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
