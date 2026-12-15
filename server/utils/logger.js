import fs from "node:fs";
import path from "node:path";

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
const REDACT = /bearer\s+[a-z0-9._~+/-]+=*/gi;

function scrub(value) {
  if (typeof value === "string") return value.replace(REDACT, "bearer [redacted]");
  if (!value || typeof value !== "object") return value;
  const copy = Array.isArray(value) ? [] : {};
  for (const [key, item] of Object.entries(value)) {
    if (/password|token|secret|authorization|cookie|api[_-]?key/i.test(key)) copy[key] = "[redacted]";
    else copy[key] = scrub(item);
  }
  return copy;
}

export function createLogger(config = {}) {
  const level = LEVELS[config.logLevel] || LEVELS.info;
  const file = config.logFile || "";
  function write(entryLevel, component, message, context) {
    if ((LEVELS[entryLevel] || LEVELS.info) < level) return;
    const entry = {
      time: new Date().toISOString(),
      level: entryLevel,
      component,
      message: scrub(message),
      ...scrub(context || {})
    };
    const line = `${JSON.stringify(entry)}\n`;
    if (entryLevel === "error" || entryLevel === "warn") process.stderr.write(line);
    else process.stdout.write(line);
    if (!file) return;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      rotate(file, config.logMaxBytes || 1_000_000);
      fs.appendFileSync(file, line);
    } catch {
      /* logging must not take down the request */
    }
  }
  return {
    debug: (component, message, context) => write("debug", component, message, context),
    info: (component, message, context) => write("info", component, message, context),
    warn: (component, message, context) => write("warn", component, message, context),
    error: (component, message, context) => write("error", component, message, context)
  };
}

function rotate(file, maxBytes) {
  if (!fs.existsSync(file) || fs.statSync(file).size < maxBytes) return;
  const older = `${file}.2`;
  const previous = `${file}.1`;
  if (fs.existsSync(older)) fs.rmSync(older);
  if (fs.existsSync(previous)) fs.renameSync(previous, older);
  fs.renameSync(file, previous);
}
