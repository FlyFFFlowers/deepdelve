import { Router } from "express";
import { getDb } from "../db/database.js";

const router = Router();

router.get("/", (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

router.get("/db-check", (_req, res) => {
  try {
    const db = getDb();
    const row = db.prepare("SELECT 1 as ok").get() as { ok: number };
    res.json({ status: "ok", db: row.ok === 1 ? "connected" : "error" });
  } catch (error) {
    res.status(500).json({ status: "error", message: String(error) });
  }
});

export default router;
