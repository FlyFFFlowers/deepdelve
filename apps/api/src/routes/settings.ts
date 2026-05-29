import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { getDb } from "../db/database.js";
import { getModelSettings, updateModelSettings } from "../settings/model-config.js";

const ModelSettingsSchema = z.object({
  apiKey: z.string().optional(),
  baseUrl: z.string().min(1).optional(),
  chatModel: z.string().min(1).optional(),
  embeddingModel: z.string().min(1).optional(),
});

const router = Router();

router.get("/model", (_req: Request, res: Response) => {
  res.json(getModelSettings(getDb()));
});

router.put("/model", (req: Request, res: Response) => {
  const parsed = ModelSettingsSchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request", details: parsed.error.flatten() });
    return;
  }

  res.json(updateModelSettings(getDb(), parsed.data));
});

export default router;
