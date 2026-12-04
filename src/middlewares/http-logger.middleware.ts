import morgan from "morgan";
import { logger } from "../utils/logger.util";

// Morgan formats one line per HTTP request ("GET /v1/health 200 3.1 ms").
// By default it prints to the console; the custom stream hands each line to
// Winston instead, so access logs and app logs share one format and destination.
export const httpLogger = morgan(":method :url :status :res[content-length] - :response-time ms", {
  stream: {
    write: (line: string) => {
      logger.http(line.trim());
    },
  },
});
