import { randomBytes } from "node:crypto";
import { collectEnabledSources } from "../services/collector.js";
import { publishDueArticles } from "../services/articles.js";
import { releaseLock, tryAcquireLock } from "../services/locks.js";
import { createLogger } from "../utils/logger.js";

export function createJobGate(db) {
  const owner = randomBytes(12).toString("hex");
  let running = false;
  return {
    owner,
    isRunning() {
      return running;
    },
    async run(work) {
      if (running) {
        const error = new Error("یک کار گردآوری هنوز تمام نشده است.");
        error.status = 409;
        throw error;
      }
      if (db && !tryAcquireLock(db, "collection", owner, 15 * 60 * 1000)) {
        const error = new Error("یک کار گردآوری هنوز تمام نشده است.");
        error.status = 409;
        throw error;
      }
      running = true;
      try {
        return await work();
      } finally {
        running = false;
        if (db) releaseLock(db, "collection", owner);
      }
    }
  };
}

export function startPublisher({ db, config, logger = createLogger(config) }) {
  const tick = () => {
    try {
      publishDueArticles(db);
    } catch (error) {
      logger.error("scheduler", "انتشار زمان‌بندی‌شده ناموفق بود.", { code: error.code || "PUBLISH_FAILED" });
    }
  };
  const timer = setInterval(tick, (config.publishIntervalSeconds || 30) * 1000);
  timer.unref?.();
  return { stop: () => clearInterval(timer), tick };
}

export function startScheduler({ db, config, gate, deps = {}, logger = createLogger(config) }) {
  const publisher = startPublisher({ db, config, logger });
  const tick = () => gate.run(async () => {
    await collectEnabledSources(db, config, deps);
  }).catch((error) => {
    if (error.status !== 409) logger.error("scheduler", "جمع‌آوری زمان‌بندی‌شده ناموفق بود.", { code: error.code || "COLLECT_FAILED" });
  });
  const timer = setInterval(tick, config.collectIntervalMinutes * 60 * 1000);
  timer.unref?.();
  let starter;
  if (config.collectOnStart) starter = setTimeout(tick, 1500);
  starter?.unref?.();
  return () => {
    clearInterval(timer);
    if (starter) clearTimeout(starter);
    publisher.stop();
  };
}
