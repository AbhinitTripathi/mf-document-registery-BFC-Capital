import { z } from "zod";
import {
  DEFAULT_LOG_LEVEL,
  DEFAULT_MONGO_CONNECT_RETRIES,
  DEFAULT_PORT,
  DEFAULT_SCRAPE_CRON,
  LOG_LEVELS,
  MIN_API_KEY_PEPPER_LENGTH,
  NODE_ENVS,
} from "./constants.util";

// Describe every environment variable the app reads, with its type and default.
// Reading them in one place means a missing or wrong value fails at startup
// with a clear message, instead of causing a strange error later.
const envSchema = z.object({
  NODE_ENV: z.enum(NODE_ENVS).default("development"),
  // Env vars are always strings, so z.coerce turns "3000" into the number 3000.
  PORT: z.coerce.number().int().positive().default(DEFAULT_PORT),
  LOG_LEVEL: z.enum(LOG_LEVELS).default(DEFAULT_LOG_LEVEL),
  SCRAPE_CRON: z.string().default(DEFAULT_SCRAPE_CRON),
  MONGODB_URI: z.string().startsWith("mongodb", "must be a MongoDB connection string"),
  // How many times to try the first database connection before giving up.
  MONGO_CONNECT_RETRIES: z.coerce.number().int().min(1).default(DEFAULT_MONGO_CONNECT_RETRIES),
  // Secret mixed into API key hashes. Long enough that it cannot be guessed.
  API_KEY_PEPPER: z.string().min(MIN_API_KEY_PEPPER_LENGTH, `must be at least ${MIN_API_KEY_PEPPER_LENGTH} characters`),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  // Print what is wrong and stop. console is used here because the logger
  // itself depends on these values and does not exist yet.
  console.error("Invalid environment variables:", z.prettifyError(parsed.error));
  process.exit(1);
}

export const env = parsed.data;
