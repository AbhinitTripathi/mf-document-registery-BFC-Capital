import { Router } from "express";
import { createClient, issueKey, revokeKey, rotateKey } from "../controllers/auth.controller";
import { requireScope } from "../middlewares/auth.middleware";

// Mounted at /v1/admin. Every route here needs a key with the admin scope.
const router = Router();

router.use(requireScope("admin"));

router.post("/clients", createClient);
router.post("/clients/:id/keys", issueKey);
router.post("/keys/:id/rotate", rotateKey);
router.post("/keys/:id/revoke", revokeKey);

export default router;
