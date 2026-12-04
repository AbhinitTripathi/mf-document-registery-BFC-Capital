import winston from "winston";
import { env } from "./env.util";

const { combine, timestamp, errors, json, colorize, printf } = winston.format;

// Winston prints an Error placed inside the metadata (logger.error("x", { err })) as {},
// because an Error's message and stack are not enumerable. Convert them to plain objects.
const serializeErrors = winston.format((info) => {
  for (const [key, value] of Object.entries(info)) {
    if (value instanceof Error) {
      info[key] = { name: value.name, message: value.message, stack: value.stack };
    }
  }
  return info;
});

// Human-friendly lines for local development: "12:00:01 info: message {meta}".
const devFormat = combine(
  serializeErrors(),
  colorize(),
  timestamp({ format: "HH:mm:ss" }),
  errors({ stack: true }),
  printf(({ timestamp, level, message, stack, ...meta }) => {
    const extra = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : "";
    return `${timestamp} ${level}: ${stack ?? message}${extra}`;
  }),
);

// One JSON object per line in production, which log tools can search and filter.
const prodFormat = combine(serializeErrors(), timestamp(), errors({ stack: true }), json());

export const logger = winston.createLogger({
  level: env.LOG_LEVEL,
  format: env.NODE_ENV === "production" ? prodFormat : devFormat,
  // Silent during tests so test output stays readable.
  silent: env.NODE_ENV === "test",
  transports: [new winston.transports.Console()],
});
