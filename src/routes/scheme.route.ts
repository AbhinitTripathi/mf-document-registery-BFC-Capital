import { Router } from "express";
import { searchSchemes } from "../controllers/scheme.controller";

// Mounted at /v1/schemes. The read scope is checked where it is mounted.
const router = Router();

router.get("/", searchSchemes);

export default router;
