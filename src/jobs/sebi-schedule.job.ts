import cron from "node-cron";
import { SCRAPE_TIME_ZONE } from "../utils/constants.util";
import { env } from "../utils/env.util";
import { logger } from "../utils/logger.util";
import { ingestDocuments } from "./sebi-ingest.job";
import { scrapeSebi } from "./sebi-scraper.job";

// Starts the daily scrape. node-cron only decides WHEN to run; what to run is the
// plain scrapeSebi() function, so a job queue (BullMQ) could replace this file later.
export function startSebiSchedule(): void {
  cron.schedule(
    env.SCRAPE_CRON,
    async () => {
      logger.info("Scheduled SEBI scrape starting");
      try {
        const { documents } = await scrapeSebi();
        await ingestDocuments(documents);
      } catch (err) {
        logger.error("Scheduled SEBI scrape crashed", { err });
      }
    },
    { noOverlap: true, timezone: SCRAPE_TIME_ZONE }, // noOverlap: skip a tick if the previous run is still going
  );
  logger.info(`SEBI scrape scheduled with cron "${env.SCRAPE_CRON}" (${SCRAPE_TIME_ZONE})`);
}
