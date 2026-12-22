import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { once } from "node:events";
import { DatabaseSync } from "node:sqlite";
import { createApp } from "../../server/app.js";
import { normalizeForMatch, tokenSet, jaccard } from "../../server/utils/text.js";
import { assertAiBaseUrl } from "../../server/services/ai.js";
import { tryAcquireLock } from "../../server/services/locks.js";
import { recoverStaleJobs } from "../../server/services/pipeline.js";
import { updateArticle } from "../../server/services/articles.js";
import { verifyDatabase } from "../../server/scripts/db-tool.mjs";

function cookiesFrom(response) {
  const list = typeof response.headers.getSetCookie === "function"
    ? response.headers.getSetCookie()
    : [response.headers.get("set-cookie") || ""];
  return list.filter(Boolean).map((item) => item.split(";")[0]).join("; ");
}

async function boot() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "ai-radar-remediation-"));
  const app = await createApp({
    dataDir,
    dbPath: path.join(dataDir, "test.sqlite"),
    env: {
      NODE_ENV: "test",
      ADMIN_EMAIL: "admin@example.test",
      ADMIN_PASSWORD: "admin-password-1",
      MANAGER_EMAIL: "manager@example.test",
      MANAGER_PASSWORD: "manager-password-1",
      AI_API_KEY: "",
      TRANSLATE_FALLBACK: "false",
      COLLECT_ON_START: "false"
    },
    seedSamples: false,
    seedSources: false,
    enableScheduler: false
  });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  return {
    app,
    base: `http://127.0.0.1:${server.address().port}`,
    dataDir,
    async close() {
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
      app.locals.db.close();
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  };
}

async function login(base) {
  const primed = await fetch(`${base}/api/auth/csrf`);
  const token = (await primed.json()).token;
  const jar = cookiesFrom(primed);
  const response = await fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: jar, "x-csrf-token": token },
    body: JSON.stringify({ email: "admin@example.test", password: "admin-password-1" })
  });
  assert.equal(response.status, 200);
  return { cookie: [jar, cookiesFrom(response)].filter(Boolean).join("; "), csrf: token };
}

test("Persian letter variants compare as the same title", () => {
  const left = tokenSet("گزارش جديد هوش مصنوعي");
  const right = tokenSet("گزارش جدید هوش مصنوعی");
  assert.equal(normalizeForMatch("ك ي"), normalizeForMatch("ک ی"));
  assert.equal(jaccard(left, right), 1);
});

test("AI base URL refuses localhost unless development explicitly allows it", async () => {
  await assert.rejects(() => assertAiBaseUrl({
    aiBaseUrl: "http://127.0.0.1:11434/v1",
    nodeEnv: "production",
    allowLocalAi: false
  }), /محلی/);
  await assert.rejects(() => assertAiBaseUrl({
    aiBaseUrl: "http://127.0.0.1:11434/v1",
    nodeEnv: "development",
    allowLocalAi: false
  }), /محلی/);
  const allowed = await assertAiBaseUrl({
    aiBaseUrl: "http://127.0.0.1:11434/v1",
    nodeEnv: "development",
    allowLocalAi: true
  });
  assert.equal(allowed.local, true);
});

test("CSRF blocks publication and only published rows are public", async () => {
  const ctx = await boot();
  try {
    const missing = await fetch(`${ctx.base}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "admin@example.test", password: "admin-password-1" })
    });
    assert.equal(missing.status, 403);
    const primed = await fetch(`${ctx.base}/api/auth/csrf`);
    const token = (await primed.json()).token;
    const anonymous = await fetch(`${ctx.base}/api/admin/articles/anything/status`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookiesFrom(primed),
        "x-csrf-token": token
      },
      body: JSON.stringify({ status: "published" })
    });
    assert.equal(anonymous.status, 401);
    const auth = await login(ctx.base);
    const created = await fetch(`${ctx.base}/api/admin/articles`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: auth.cookie, "x-csrf-token": auth.csrf },
      body: JSON.stringify({
        title: "خبر پنهان",
        summary: "این خلاصه فقط برای آزمون دیده می‌شود.",
        content: "متن آزمون.",
        category: "ai",
        source: "آزمون",
        sourceUrl: "https://example.com/hidden-draft",
        status: "draft"
      })
    });
    assert.equal(created.status, 201);
    const id = (await created.json()).article.id;
    const managerPrimed = await fetch(`${ctx.base}/api/auth/csrf`);
    const managerToken = (await managerPrimed.json()).token;
    const managerJar = cookiesFrom(managerPrimed);
    const managerLogin = await fetch(`${ctx.base}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: managerJar, "x-csrf-token": managerToken },
      body: JSON.stringify({ email: "manager@example.test", password: "manager-password-1" })
    });
    const managerCookie = [managerJar, cookiesFrom(managerLogin)].filter(Boolean).join("; ");
    const edited = await fetch(`${ctx.base}/api/admin/articles/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: managerCookie, "x-csrf-token": managerToken },
      body: JSON.stringify({
        title: "خبر ویرایش‌شده",
        summary: "این خلاصه فقط برای آزمون دیده می‌شود.",
        content: "متن آزمون."
      })
    });
    assert.equal(edited.status, 200);
    assert.equal((await edited.json()).article.status, "draft");
    const managerPublished = await fetch(`${ctx.base}/api/admin/articles/${id}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: managerCookie, "x-csrf-token": managerToken },
      body: JSON.stringify({ status: "published" })
    });
    assert.equal(managerPublished.status, 200);
    ctx.app.locals.db.prepare("UPDATE articles SET status = 'draft' WHERE id = ?").run(id);
    await assert.rejects(async () => updateArticle(ctx.app.locals.db, id, {
      title: "خبر پنهان",
      summary: "این خلاصه فقط برای آزمون دیده می‌شود.",
      content: "متن آزمون.",
      status: "published"
    }, "admin@example.test", { allowPublish: false }), /news:publish/);
    for (const status of ["draft", "rejected", "failed", "pending_review"]) {
      ctx.app.locals.db.prepare("UPDATE articles SET status = ? WHERE id = ?").run(status, id);
      const visible = await fetch(`${ctx.base}/api/public/news`).then((response) => response.json());
      assert.equal(visible.articles.some((item) => item.id === id), false);
    }
  } finally {
    await ctx.close();
  }
});

test("a second worker cannot take the collection lock and stale jobs are requeued", async () => {
  const ctx = await boot();
  try {
    const db = ctx.app.locals.db;
    assert.equal(tryAcquireLock(db, "collection", "worker-a", 60_000), true);
    assert.equal(tryAcquireLock(db, "collection", "worker-b", 60_000), false);
    const other = new DatabaseSync(path.join(ctx.dataDir, "test.sqlite"));
    try {
      assert.equal(tryAcquireLock(other, "collection", "worker-c", 60_000), false);
    } finally {
      other.close();
    }
    const timestamp = new Date(Date.now() - 60_000).toISOString();
    db.prepare(`INSERT INTO articles (
      id, canonical_url, original_url, original_title, excerpt, title, summary, content, image, category_id,
      source_name, display_date, collected_at, status, url_key, created_at, updated_at
    ) VALUES ('stuck-1', 'https://example.com/stuck', 'https://example.com/stuck', 'Stuck', 'excerpt', 'Stuck', 'Stuck', 'Stuck',
      'assets/images/topic-ai.svg', 'ai', 'Example', '2026-12-14', ?, 'processing', 'https://example.com/stuck', ?, ?)`).run(timestamp, timestamp, timestamp);
    db.prepare(`INSERT INTO processing_jobs (article_id, status, attempts, created_at, updated_at)
      VALUES ('stuck-1', 'processing', 0, ?, ?)`).run(timestamp, timestamp);
    assert.equal(recoverStaleJobs(db, { staleMs: 1000 }), 1);
    const job = db.prepare("SELECT status, attempts, last_error FROM processing_jobs WHERE article_id = 'stuck-1'").get();
    assert.equal(job.status, "pending");
    assert.equal(job.attempts, 1);
    assert.match(job.last_error, /بازیابی/);
  } finally {
    await ctx.close();
  }
});

test("backup verification reads a consistent copy", async () => {
  const ctx = await boot();
  try {
    const { backup } = await import("node:sqlite");
    const destination = path.join(ctx.dataDir, "copy.sqlite");
    await backup(ctx.app.locals.db, destination);
    const report = verifyDatabase(destination);
    assert.equal(report.articles, 0);
    assert.ok(report.migrations.includes("002-ops"));
  } finally {
    await ctx.close();
  }
});
