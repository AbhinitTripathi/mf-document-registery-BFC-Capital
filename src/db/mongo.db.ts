import mongoose from "mongoose";
import {
  MONGO_RETRY_BASE_DELAY_MS,
  MONGO_RETRY_JITTER_MS,
  MONGO_RETRY_MAX_DELAY_MS,
  MONGO_SERVER_SELECTION_TIMEOUT_MS,
} from "../utils/constants.util";
import { env } from "../utils/env.util";
import { logger } from "../utils/logger.util";

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

let listenersAttached = false;

// Log connection changes that happen AFTER the first connect. The MongoDB driver
// reconnects by itself then, so we only need to make it visible in the logs.
function attachConnectionListeners() {
  if (listenersAttached) return;
  listenersAttached = true;
  mongoose.connection.on("disconnected", () => logger.warn("MongoDB disconnected"));
  mongoose.connection.on("reconnected", () => logger.info("MongoDB reconnected"));
  mongoose.connection.on("error", (err) => logger.error(`MongoDB connection error: ${err.message}`));
}

// Connect to MongoDB, retrying the first connection with exponential backoff + jitter.
// Throws once all attempts have failed, so the caller can stop the process.
export async function connectMongo(): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await mongoose.connect(env.MONGODB_URI, {
        serverSelectionTimeoutMS: MONGO_SERVER_SELECTION_TIMEOUT_MS,
      });
      logger.info("MongoDB connected");
      // Only now: during the first attempts, failures are already reported by the retry loop.
      attachConnectionListeners();
      return;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (attempt >= env.MONGO_CONNECT_RETRIES) {
        throw new Error(`Could not connect to MongoDB after ${attempt} attempts: ${message}`);
      }
      const delay = Math.min(MONGO_RETRY_BASE_DELAY_MS * 2 ** (attempt - 1), MONGO_RETRY_MAX_DELAY_MS) +
        Math.random() * MONGO_RETRY_JITTER_MS;
      logger.warn(`MongoDB connection failed (attempt ${attempt}/${env.MONGO_CONNECT_RETRIES}): ${message}. Retrying in ${Math.round(delay)}ms`);
      await sleep(delay);
    }
  }
}

export async function disconnectMongo(): Promise<void> {
  await mongoose.disconnect();
  logger.info("MongoDB disconnected (shutdown)");
}
