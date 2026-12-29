
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { isValidStaffPassword } from "../utils/passwords.js";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");

export function loadDotEnv(file = path.join(ROOT, ".env")) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const eq = trimmed.indexOf("=");
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith("\"") && value.endsWith("\"")) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

function integer(value, fallback, min, max) {
  const parsed = Number.parseInt(String(value ?? ""), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function parseCorsOrigin(value) {
  const origin = String(value || "").trim();
  if (!origin) return "";
  let url;
  try {
    url = new URL(origin);
  } catch {
    throw new Error("CORS_ORIGIN must be one exact HTTP or HTTPS origin.");
  }
  if (
    origin === "*"
    || !["http:", "https:"].includes(url.protocol)
    || url.hostname.includes("*")
    || url.username
    || url.password
    || url.pathname !== "/"
    || url.search
    || url.hash
  ) {
    throw new Error("CORS_ORIGIN must be one exact HTTP or HTTPS origin.");
  }
  return url.origin;
}

function parseTrustedProxyAddresses(value) {
  const addresses = String(value || "").split(",").map((item) => item.trim()).filter(Boolean);
  for (const entry of addresses) {
    if (!net.isIP(entry)) {
      throw new Error("TRUST_PROXY_ADDRESSES must contain only exact IP addresses.");
    }
  }
  return addresses;
}

export function readConfig(env = process.env, options = {}) {
  const dataDir = options.dataDir || env.DATA_DIR || path.join(ROOT, "server", "data");
  fs.mkdirSync(dataDir, { recursive: true });
  return {
    rootDir: options.rootDir || ROOT,
    dataDir,
    dbPath: options.dbPath || path.join(dataDir, "radar.sqlite"),
    newsFile: options.newsFile || path.join(ROOT, "data", "news.json"),
    host: env.HOST || "0.0.0.0",
    port: integer(env.PORT, 8787, 1, 65535),
    nodeEnv: env.NODE_ENV || "development",
    collectIntervalMinutes: integer(env.COLLECT_INTERVAL_MINUTES, 60, 5, 24 * 60),
    collectOnStart: env.COLLECT_ON_START !== "false",
    aiApiKey: String(env.AI_API_KEY || "").trim(),
    aiBaseUrl: String(env.AI_BASE_URL || "https://api.openai.com/v1").trim().replace(/\/$/, ""),
    aiModel: String(env.AI_MODEL || "gpt-4o-mini").trim(),
    translateFallback: env.TRANSLATE_FALLBACK !== "false",
    corsOrigin: parseCorsOrigin(env.CORS_ORIGIN),
    trustedProxyAddresses: parseTrustedProxyAddresses(env.TRUST_PROXY_ADDRESSES),
    cookieSecure: env.COOKIE_SECURE === "true" || ((env.NODE_ENV || "development") === "production" && env.COOKIE_SECURE !== "false"),
    allowLocalAi: env.AI_ALLOW_LOCAL === "true",
    backupDir: env.BACKUP_DIR || path.join(ROOT, "backups"),
    backupKeep: integer(env.BACKUP_KEEP, 14, 1, 365),
    publishIntervalSeconds: integer(env.PUBLISH_INTERVAL_SECONDS, 30, 10, 300),
    logLevel: ["debug", "info", "warn", "error"].includes(env.LOG_LEVEL) ? env.LOG_LEVEL : "info",
    logFile: String(env.LOG_FILE || "").trim(),
    adminEmail: String(env.ADMIN_EMAIL || "admin@example.test").trim().toLowerCase(),
    adminPassword: env.ADMIN_PASSWORD ? String(env.ADMIN_PASSWORD) : "",
    managerEmail: String(env.MANAGER_EMAIL || "manager@example.test").trim().toLowerCase(),
    managerPassword: env.MANAGER_PASSWORD ? String(env.MANAGER_PASSWORD) : ""
  };
}

export function resolveSeedPasswords(config) {
  if (!isValidStaffPassword(config.adminPassword) && config.adminPassword) {
    throw new Error("Staff passwords must be between 8 and 200 characters.");
  }
  if (!isValidStaffPassword(config.managerPassword) && config.managerPassword) {
    throw new Error("Staff passwords must be between 8 and 200 characters.");
  }
  if (config.nodeEnv === "production") {
    if (!config.adminPassword || !config.managerPassword) {
      throw new Error("ADMIN_PASSWORD and MANAGER_PASSWORD are required when NODE_ENV=production.");
    }
    if (config.adminPassword.length < 12 || config.managerPassword.length < 12) {
      throw new Error("Production staff passwords must be at least 12 characters.");
    }
    if (config.allowLocalAi) {
      throw new Error("AI_ALLOW_LOCAL cannot be enabled when NODE_ENV=production.");
    }
  }
  let generated = null;
  const file = path.join(config.dataDir, ".local-credentials.json");
  if (!config.adminPassword || !config.managerPassword) {
    if (fs.existsSync(file)) {
      generated = JSON.parse(fs.readFileSync(file, "utf8"));
    } else {
      generated = {
        adminEmail: config.adminEmail,
        adminPassword: config.adminPassword || randomBytes(12).toString("base64url"),
        managerEmail: config.managerEmail,
        managerPassword: config.managerPassword || randomBytes(12).toString("base64url")
      };
      fs.writeFileSync(file, `${JSON.stringify(generated, null, 2)}\n`, { mode: 0o600 });
      console.log(`Local staff passwords were created at ${file}`);
    }
  }
  return {
    admin: {
      email: config.adminEmail,
      password: config.adminPassword || generated.adminPassword
    },
    manager: {
      email: config.managerEmail,
      password: config.managerPassword || generated.managerPassword
    }
  };
}

