import { app } from "./app";
import { connectMongo, disconnectMongo } from "./db/mongo.db";
import { env } from "./utils/env.util";
import { logger } from "./utils/logger.util";

// Process entry point: connect to the database first, and only then accept traffic.
async function main() {
  await connectMongo(); // retries internally, throws if the database never comes up

  const server = app.listen(env.PORT, () => {
    logger.info(`API listening on port ${env.PORT} (${env.NODE_ENV})`);
  });

  // On Ctrl+C or a deploy restart: stop accepting requests, then close the database.
  const shutdown = (signal: string) => {
    logger.info(`${signal} received, shutting down`);
    server.close(async () => {
      await disconnectMongo();
      process.exit(0);
    });
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((err) => {
  logger.error("Failed to start", { err });
  process.exit(1);
});
