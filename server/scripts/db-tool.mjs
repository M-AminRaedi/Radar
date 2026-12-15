import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { DatabaseSync, backup } from "node:sqlite";
import { loadDotEnv, readConfig } from "../config/env.js";

function runtime() {
  loadDotEnv();
  const config = readConfig();
  return {
    config,
    backupDir: path.resolve(config.backupDir),
    livePath: config.dbPath
  };
}

function freeBytes(dir) {
  const stats = fs.statfsSync(dir);
  return Number(stats.bavail) * Number(stats.bsize);
}

function openReadOnly(file) {
  return new DatabaseSync(file, { readOnly: true });
}

export function verifyDatabase(file) {
  const db = openReadOnly(file);
  try {
    const integrity = db.prepare("PRAGMA integrity_check").get();
    const articles = db.prepare("SELECT COUNT(*) AS n FROM articles").get().n;
    const sources = db.prepare("SELECT COUNT(*) AS n FROM news_sources").get().n;
    const migrations = db.prepare("SELECT id FROM schema_migrations ORDER BY id").all().map((row) => row.id);
    if (integrity.integrity_check !== "ok") {
      throw new Error("integrity check failed");
    }
    return { file, bytes: fs.statSync(file).size, articles, sources, migrations };
  } finally {
    db.close();
  }
}

async function copyOnline(source, destination) {
  const src = new DatabaseSync(source, { readOnly: true });
  try {
    await backup(src, destination);
  } finally {
    src.close();
  }
}

function autoBackups(backupDir) {
  return fs.readdirSync(backupDir)
    .filter((name) => name.startsWith("radar-auto-") && name.endsWith(".sqlite"))
    .map((name) => ({ name, file: path.join(backupDir, name), mtime: fs.statSync(path.join(backupDir, name)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);
}

async function createBackup() {
  const { config, backupDir, livePath } = runtime();
  fs.mkdirSync(backupDir, { recursive: true });
  if (!fs.existsSync(livePath)) throw new Error("Database file is missing.");
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const destination = path.join(backupDir, `radar-auto-${stamp}.sqlite`);
  const needed = fs.statSync(livePath).size * 3 + 10_000_000;
  if (freeBytes(backupDir) < needed) throw new Error("Not enough free disk space for a backup.");
  await copyOnline(livePath, destination);
  const report = verifyDatabase(destination);
  const keep = config.backupKeep;
  const extras = autoBackups(backupDir).slice(keep);
  for (const extra of extras) {
    const remaining = autoBackups(backupDir);
    if (remaining.length <= 1) break;
    fs.rmSync(extra.file);
  }
  const record = path.join(backupDir, "backup-log.jsonl");
  fs.appendFileSync(record, `${JSON.stringify({ time: new Date().toISOString(), status: "ok", ...report })}\n`);
  console.log(JSON.stringify({ status: "ok", ...report }));
}

async function restoreBackup() {
  const { backupDir, livePath } = runtime();
  const fileFlag = process.argv.indexOf("--file");
  const source = fileFlag >= 0 ? path.resolve(process.argv[fileFlag + 1] || "") : "";
  if (!source || !fs.existsSync(source)) throw new Error("Pass --file with an existing backup.");
  if (path.resolve(source) === path.resolve(livePath)) throw new Error("Refusing to restore a file onto itself.");
  if (serverRunning()) throw new Error("Stop the AI Radar server before restoring.");
  const verified = verifyDatabase(source);
  fs.mkdirSync(backupDir, { recursive: true });
  if (fs.existsSync(livePath)) {
    const safety = path.join(backupDir, `radar-pre-restore-${new Date().toISOString().replace(/[:.]/g, "-")}.sqlite`);
    if (freeBytes(backupDir) < fs.statSync(livePath).size * 3 + 10_000_000) {
      throw new Error("Not enough free disk space to keep the current database.");
    }
    await copyOnline(livePath, safety);
    verifyDatabase(safety);
    fs.rmSync(livePath, { force: true });
    for (const suffix of ["-wal", "-shm"]) {
      if (fs.existsSync(`${livePath}${suffix}`)) fs.rmSync(`${livePath}${suffix}`);
    }
  }
  await copyOnline(source, livePath);
  const restored = verifyDatabase(livePath);
  console.log(JSON.stringify({ status: "restored", from: verified, live: restored }));
}

function serverRunning() {
  try {
    for (const entry of fs.readdirSync("/proc")) {
      if (!/^\d+$/.test(entry)) continue;
      const command = fs.readFileSync(`/proc/${entry}/cmdline`, "utf8");
      if (command.includes("server/index.js")) return true;
    }
  } catch {
    return false;
  }
  return false;
}

const invokedDirectly = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (invokedDirectly) {
  const command = process.argv[2];
  try {
    if (command === "backup") await createBackup();
    else if (command === "verify") {
      const { livePath } = runtime();
      const fileFlag = process.argv.indexOf("--file");
      const file = fileFlag >= 0 ? path.resolve(process.argv[fileFlag + 1]) : livePath;
      console.log(JSON.stringify({ status: "ok", ...verifyDatabase(file) }));
    } else if (command === "restore") await restoreBackup();
    else {
      console.error("Use backup, verify, or restore.");
      process.exit(2);
    }
  } catch (error) {
    console.error(error.message || "Database command failed.");
    process.exit(1);
  }
}
