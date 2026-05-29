import "dotenv/config";
import express from "express";
import cors from "cors";
import healthRouter from "./routes/health.js";
import taskRouter from "./routes/task.js";
import fileRouter from "./routes/file.js";
import settingsRouter from "./routes/settings.js";
import { getDb } from "./db/database.js";
import { applyStoredModelSettings } from "./settings/model-config.js";

const app = express();
const PORT = process.env.PORT || 3001;

const allowedOrigins = (process.env.CORS_ORIGIN || "http://localhost:3000")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const localhostOriginPattern = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

applyStoredModelSettings(getDb());

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) {
        callback(null, true);
        return;
      }

      if (allowedOrigins.includes(origin) || localhostOriginPattern.test(origin)) {
        callback(null, true);
        return;
      }

      callback(new Error(`CORS origin not allowed: ${origin}`));
    },
    credentials: true,
  }),
);
app.use(express.json());

// Routes
app.use("/api/health", healthRouter);
app.use("/api/tasks", taskRouter);
app.use("/api/files", fileRouter);
app.use("/api/settings", settingsRouter);

app.listen(PORT, () => {
  console.log(`API server running on http://localhost:${PORT}`);
});

export default app;
