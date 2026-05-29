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

applyStoredModelSettings(getDb());

app.use(cors({
  origin: process.env.CORS_ORIGIN || 'http://localhost:3000',
  credentials: true
}));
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
