import { Router } from "express";
import { authenticate, requireScope } from "../middlewares/auth.middleware";
import { clientRateLimiter } from "../middlewares/rate-limit.middleware";
import authRouter from "./auth.route";
import healthRouter from "./health.route";
import schemeRouter from "./scheme.route";

// Every route in the API lives under /v1.
const router = Router();

// Public: no API key needed.
router.use(healthRouter);

// Everything below needs a valid key, then is rate limited per client.
// (Scope checks happen inside each router, e.g. requireScope("admin").)
router.use(authenticate, clientRateLimiter);

router.use("/admin", authRouter);
router.use("/schemes", requireScope("read"), schemeRouter);

export default router;
