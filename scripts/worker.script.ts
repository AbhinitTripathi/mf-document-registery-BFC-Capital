import { connectMongo } from "../src/db/mongo.db";
import { startSebiSchedule } from "../src/jobs/sebi-schedule.job";
import { logger } from "../src/utils/logger.util";

// The worker is its own process, separate from the API. It needs the database
// (to save what it scrapes) and stays alive because node-cron keeps a timer running.
connectMongo()
  .then(startSebiSchedule)
  .catch((err) => {
    logger.error("Worker failed to start", { err });
    process.exit(1);
  });
