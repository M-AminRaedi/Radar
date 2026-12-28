import { loadDotEnv } from "./config/env.js";
import { createApp } from "./app.js";

loadDotEnv();

const app = await createApp({ enableScheduler: process.env.NODE_ENV !== "test" });
const { port, host } = app.locals.config;
const server = app.listen(port, host, () => {
  const ai = app.locals.config.aiApiKey ? "فعال" : "غیرفعال (کلید تنظیم نشده)";
  console.log(`AI Radar روی http://${host}:${port} در حال اجراست. پردازش هوشمند: ${ai}`);
});
server.requestTimeout = 180_000;
server.headersTimeout = 185_000;

function shutdown() {
  app.locals.stopScheduler?.();
  server.close(() => {
    app.locals.db.close();
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
