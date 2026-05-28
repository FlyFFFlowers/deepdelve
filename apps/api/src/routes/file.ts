import { Router, type Request, type Response } from "express";
import multer from "multer";
import { v4 as uuid } from "uuid";
import path from "node:path";
import fs from "node:fs";
import { buildKnowledgeChunks } from "../../../../packages/memory/src/rag.js";
import { insertKnowledgeChunks } from "../../../../packages/memory/src/knowledge-store.js";
import { extractFileText } from "../../../../packages/tools/src/extract-file-text.js";
import { getDb } from "../db/database.js";

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    const uploadDir = process.env.UPLOAD_DIR || path.join(process.cwd(), "..", "..", "data", "uploads");
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: (_req, file, cb) => {
    const uniqueName = `${uuid()}_${file.originalname}`;
    cb(null, uniqueName);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  fileFilter: (_req, file, cb) => {
    const allowed = [".pdf", ".md", ".txt", ".markdown"];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error(`File type ${ext} not supported. Allowed: ${allowed.join(", ")}`));
    }
  },
});

const router = Router();

router.post("/upload", upload.single("file"), async (req: Request, res: Response) => {
  if (!req.file) {
    res.status(400).json({ error: "No file uploaded" });
    return;
  }

  const fileId = uuid();
  const now = new Date().toISOString();

  let contentText = "";
  try {
    contentText = await extractFileText(req.file.path);
  } catch (error) {
    res.status(400).json({
      error: error instanceof Error ? error.message : "Failed to extract file text",
    });
    return;
  }

  const db = getDb();
  db.prepare(
    `INSERT INTO files (id, filename, original_name, mime_type, size, path, content_text, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    fileId,
    req.file.filename,
    req.file.originalname,
    req.file.mimetype,
    req.file.size,
     req.file.path,
     contentText,
     now,
   );

  const knowledgeChunks = await buildKnowledgeChunks({
    fileId,
    taskId: null,
    sourceType: "file",
    sourceTitle: req.file.originalname,
    sourceUrl: "",
    content: contentText,
    now,
    metadata: {
      mimeType: req.file.mimetype,
      originalName: req.file.originalname,
    },
  });

  insertKnowledgeChunks(db, knowledgeChunks);

  res.status(201).json({
    id: fileId,
    filename: req.file.filename,
    originalName: req.file.originalname,
    size: req.file.size,
    createdAt: now,
  });
});

router.get("/:id", (req: Request, res: Response) => {
  const db = getDb();
  const file = db.prepare("SELECT * FROM files WHERE id = ?").get(req.params.id) as Record<string, unknown> | undefined;

  if (!file) {
    res.status(404).json({ error: "File not found" });
    return;
  }

  res.json(file);
});

export default router;
