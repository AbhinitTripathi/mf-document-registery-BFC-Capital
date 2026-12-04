import express from "express";
import { errorHandler, notFoundHandler } from "./middlewares/error.middleware";
import { httpLogger } from "./middlewares/http-logger.middleware";
import { API_BASE_PATH } from "./utils/constants.util";
import v1Router from "./routes/index.route";

export const app = express();

app.use(httpLogger); // log every request first, so even rejected ones appear
app.use(express.json()); // parse JSON request bodies

app.use(API_BASE_PATH, v1Router);

// Order matters: these two must come after all routes.
app.use(notFoundHandler);
app.use(errorHandler);
