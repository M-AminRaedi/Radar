import express from "express";
import path from "node:path";
import { readConfig } from "./config/env.js";
import { initializeDatabase, openDatabase } from "./database/db.js";
import { securityHeaders, rateLimit, cors, blockPrivatePaths } from "./middleware/security.js";
import { loadSession } from "./middleware/auth.js";
import { authRoutes } from "./routes/auth.js";
import { publicRoutes } from "./routes/public.js";
import { adminRoutes } from "./routes/admin.js";
import { createJobGate, startScheduler } from "./jobs/scheduler.js";
import { recoverStaleJobs } from "./services/pipeline.js";
import { createLogger } from "./utils/logger.js";
import { randomBytes } from "node:crypto";

export async function createApp(options = {}) {
  const config = readConfig(options.env || process.env, options);
  const db = openDatabase(options.dbPath || config.dbPath);
  await initializeDatabase(db, { ...config, dataDir: options.dataDir || config.dataDir }, options);
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", config.trustedProxyAddresses);
  app.locals.db = db;
  app.locals.config = config;
  app.locals.gate = options.gate || createJobGate();
  app.locals.fetchText = options.fetchText;
  app.locals.fetchBuffer = options.fetchBuffer;
  app.locals.aiComplete = options.aiComplete;
  app.locals.logger = options.logger || createLogger(config);
  recoverStaleJobs(db);

  app.use(securityHeaders);
  app.use(cors(config));
  app.use("/api", rateLimit({ windowMs: 60_000, max: 180 }));
  app.use(express.json({ limit: "1mb" }));
  app.use((req, res, next) => {
    const requestId = randomBytes(8).toString("hex");
    req.requestId = requestId;
    res.setHeader("X-Request-Id", requestId);
    const started = Date.now();
    res.on("finish", () => {
      if (!req.path.startsWith("/api/")) return;
      app.locals.logger.info("http", "request", {
        requestId,
        method: req.method,
        path: req.path,
        status: res.statusCode,
        ms: Date.now() - started
      });
    });
    next();
  });
  app.use(loadSession);

  app.get("/api/health", (_req, res) => {
    let sqlite = "ok";
    try {
      db.prepare("SELECT 1 AS ok").get();
    } catch {
      sqlite = "error";
    }
    const jobs = db.prepare("SELECT status, COUNT(*) AS n FROM processing_jobs GROUP BY status").all();
    const last = db.prepare("SELECT finished_at FROM collection_logs WHERE status = 'success' ORDER BY id DESC LIMIT 1").get();
    res.json({
      ok: sqlite === "ok",
      backend: "sqlite",
      sqlite,
      scheduler: app.locals.stopScheduler ? (app.locals.gate.isRunning() ? "running" : "armed") : "disabled",
      queue: Object.fromEntries(jobs.map((row) => [row.status, row.n])),
      aiConfigured: Boolean(config.aiApiKey),
      lastCollectionAt: last?.finished_at || null
    });
  });

  const auth = express.Router();
  authRoutes(auth);
  app.use("/api/auth", auth);

  const publicApi = express.Router();
  publicRoutes(publicApi);
  app.use("/api/public", publicApi);

  const admin = express.Router();
  adminRoutes(admin);
  app.use("/api/admin", admin);

  app.use(blockPrivatePaths);
  app.use(express.static(config.rootDir, { extensions: ["html"], index: "index.html" }));

  app.use("/api", (_req, res) => {
    res.status(404).json({ message: "این مسیر پیدا نشد." });
  });

  app.use((error, _req, res, _next) => {
    const status = Number(error.status) || 500;
    if (status >= 500) {
      app.locals.logger.error("http", "request failed", {
        requestId: _req.requestId,
        code: error.code || "INTERNAL",
        status
      });
    }
    res.status(status).json({
      message: status >= 500 ? "خطای داخلی سرور." : error.message
    });
  });

  if (options.enableScheduler) {
    app.locals.stopScheduler = startScheduler({
      db,
      config,
      gate: app.locals.gate,
      deps: { fetchText: options.fetchText, fetchBuffer: options.fetchBuffer, aiComplete: options.aiComplete, rootDir: config.rootDir }
    });
  }
  return app;
}

export function projectRoot() {
  return path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
}
