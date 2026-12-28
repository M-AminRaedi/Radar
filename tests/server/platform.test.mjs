import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { once } from "node:events";
import { createApp } from "../../server/app.js";
import { parseFeed } from "../../server/services/rss.js";
import { assertPublicHttpUrl, isBlockedIp } from "../../server/utils/ssrf.js";
import { canonicalUrl } from "../../server/utils/url.js";

const feed = fs.readFileSync(new URL("../fixtures/sample-feed.xml", import.meta.url), "utf8");

function cookiesFrom(response) {
  const list = typeof response.headers.getSetCookie === "function"
    ? response.headers.getSetCookie()
    : [response.headers.get("set-cookie") || ""];
  return list.filter(Boolean).map((item) => item.split(";")[0]).join("; ");
}

async function boot(extra = {}) {
  const dataDir = fs.mkdtempSync(path.join(path.resolve("."), ".tmp-tests-"));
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
      COLLECT_ON_START: "false",
      ...extra.env
    },
    seedSamples: false,
    seedSources: extra.seedSources ?? false,
    enableScheduler: false,
    fetchText: extra.fetchText,
    aiComplete: extra.aiComplete
  });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    app,
    base,
    async close() {
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
      app.locals.db.close();
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  };
}

async function login(base, email, password) {
  const primed = await fetch(`${base}/api/auth/csrf`);
  const token = (await primed.json()).token;
  const jar = cookiesFrom(primed);
  const response = await fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: jar, "x-csrf-token": token },
    body: JSON.stringify({ email, password })
  });
  assert.equal(response.status, 200);
  return { cookie: [jar, cookiesFrom(response)].filter(Boolean).join("; "), csrf: token };
}

function withAuth(auth, headers = {}) {
  return { ...headers, Cookie: auth.cookie, "x-csrf-token": auth.csrf };
}

test("canonical URLs ignore tracking parameters and private addresses stay blocked", async () => {
  assert.equal(canonicalUrl("https://Example.com/news/llm/?utm_source=rss"), "https://example.com/news/llm");
  assert.equal(canonicalUrl("http://www.Example.com/news/llm/?id=7#part"), "https://example.com/news/llm?id=7");
  assert.equal(isBlockedIp("127.0.0.1"), true);
  assert.equal(isBlockedIp("10.1.1.1"), true);
  assert.equal(isBlockedIp("169.254.169.254"), true);
  assert.equal(isBlockedIp("8.8.8.8"), false);
  await assert.rejects(() => assertPublicHttpUrl("http://127.0.0.1/feed"), /خصوصی|مجاز نیست/);
  await assert.rejects(() => assertPublicHttpUrl("http://169.254.169.254/"), /خصوصی/);
  await assert.rejects(() => assertPublicHttpUrl("https://example.com:8080/rss"), /درگاه/);
  await assert.rejects(() => assertPublicHttpUrl("file:///etc/passwd"), /پروتکل/);
  await assert.rejects(() => assertPublicHttpUrl("https://news.example/rss", {
    lookup: async () => [{ address: "10.0.0.8", family: 4 }]
  }), /خصوصی/);
  const allowed = await assertPublicHttpUrl("https://news.example/rss", {
    lookup: async () => [{ address: "93.184.216.34", family: 4 }]
  });
  assert.equal(allowed.url.hostname, "news.example");
});

test("RSS excerpts are plain text and scripts are removed", () => {
  const items = parseFeed(feed);
  assert.equal(items.length, 2);
  assert.equal(items[0].title, "New LLM result & notes");
  assert.equal(items[0].excerpt.includes("<script>"), false);
  assert.equal(items[0].excerpt.includes("alert"), false);
  assert.match(items[0].excerpt, /language models/);
  const atom = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Vision paper</title><link href="https://example.com/atom/1"/><updated>2026-12-02T00:00:00Z</updated><summary>Computer vision notes</summary></entry></feed>`;
  assert.equal(parseFeed(atom)[0].link, "https://example.com/atom/1");
  const wordpress = `<?xml version="1.0"?><rss><channel><item><title>خبر وردپرس</title><link>https://example.com/wp/1</link><description>خلاصهٔ واقعی خبر. The post خبر وردپرس appeared first on دیجیاتو .</description></item></channel></rss>`;
  assert.equal(parseFeed(wordpress)[0].excerpt, "خلاصهٔ واقعی خبر.");
});

test("server auth, editorial publication, and manager limits", async () => {
  const ctx = await boot();
  try {
    const health = await fetch(`${ctx.base}/api/health`);
    assert.equal((await health.json()).backend, "sqlite");
    const anonymous = await fetch(`${ctx.base}/api/admin/articles`);
    assert.equal(anonymous.status, 401);
    const adminAuth = await login(ctx.base, "admin@example.test", "admin-password-1");
    const created = await fetch(`${ctx.base}/api/admin/articles`, {
      method: "POST",
      headers: withAuth(adminAuth, { "Content-Type": "application/json" }),
      body: JSON.stringify({
        title: "خبر آزمایشی سرور",
        summary: "خلاصه‌ای که فقط برای آزمون نوشته شده است.",
        content: "متن تحریریهٔ آزمون.",
        category: "llm",
        source: "آزمون",
        sourceUrl: "https://example.com/editorial/1",
        date: "2026-12-14",
        status: "draft",
        region: "international"
      })
    });
    assert.equal(created.status, 201);
    const id = (await created.json()).article.id;
    const hidden = await fetch(`${ctx.base}/api/public/news`);
    assert.equal((await hidden.json()).articles.some((article) => article.id === id), false);
    const approved = await fetch(`${ctx.base}/api/admin/articles/${id}/status`, {
      method: "POST",
      headers: withAuth(adminAuth, { "Content-Type": "application/json" }),
      body: JSON.stringify({ status: "approved", scheduledAt: "2099-01-01T00:00:00.000Z" })
    });
    assert.equal(approved.status, 200);
    assert.equal((await approved.json()).article.status, "approved");
    const stillHidden = await fetch(`${ctx.base}/api/public/news`);
    assert.equal((await stillHidden.json()).articles.some((article) => article.id === id), false);
    const published = await fetch(`${ctx.base}/api/admin/articles/${id}/status`, {
      method: "POST",
      headers: withAuth(adminAuth, { "Content-Type": "application/json" }),
      body: JSON.stringify({ status: "published" })
    });
    assert.equal(published.status, 200);
    const visible = await fetch(`${ctx.base}/api/public/news`);
    const article = (await visible.json()).articles.find((item) => item.id === id);
    assert.equal(article.title, "خبر آزمایشی سرور");
    assert.equal(article.status, "published");
    const managerAuth = await login(ctx.base, "manager@example.test", "manager-password-1");
    const denied = await fetch(`${ctx.base}/api/admin/articles/${id}`, {
      method: "DELETE",
      headers: withAuth(managerAuth)
    });
    assert.equal(denied.status, 403);
    const sourceDenied = await fetch(`${ctx.base}/api/admin/sources`, {
      method: "POST",
      headers: withAuth(managerAuth, { "Content-Type": "application/json" }),
      body: JSON.stringify({ name: "X", url: "https://example.com/rss.xml" })
    });
    assert.equal(sourceDenied.status, 403);
  } finally {
    await ctx.close();
  }
});

test("collection stores one copy, keeps failures, and works without an AI key", async () => {
  let aiCalls = 0;
  const ctx = await boot({
    fetchText: async () => feed,
    aiComplete: async () => {
      aiCalls += 1;
      throw new Error("should not be called");
    }
  });
  try {
    const adminAuth = await login(ctx.base, "admin@example.test", "admin-password-1");
    const source = await fetch(`${ctx.base}/api/admin/sources`, {
      method: "POST",
      headers: withAuth(adminAuth, { "Content-Type": "application/json" }),
      body: JSON.stringify({
        name: "Example",
        url: "https://example.com/feed.xml",
        kind: "rss",
        region: "international",
        categoryId: "llm"
      })
    });
    assert.equal(source.status, 201);
    const sourceId = (await source.json()).source.id;
    const first = await fetch(`${ctx.base}/api/admin/sources/${sourceId}/fetch`, {
      method: "POST",
      headers: withAuth(adminAuth)
    });
    assert.equal(first.status, 200);
    const firstBody = await first.json();
    assert.equal(firstBody.inserted, 1);
    assert.equal(firstBody.duplicates, 1);
    assert.equal(aiCalls, 0);
    const second = await fetch(`${ctx.base}/api/admin/sources/${sourceId}/fetch`, {
      method: "POST",
      headers: withAuth(adminAuth)
    });
    assert.equal((await second.json()).inserted, 0);
    const articles = await fetch(`${ctx.base}/api/admin/articles`, { headers: withAuth(adminAuth) });
    const stored = (await articles.json()).articles.find((item) => item.originalTitle?.includes("LLM"));
    assert.ok(stored);
    assert.equal(stored.status, "pending_review");
    assert.equal(stored.aiGenerated, false);
    assert.equal(stored.image, "assets/images/cover.svg");
    assert.equal((await fetch(`${ctx.base}/api/public/news`).then((response) => response.json())).articles.some((item) => item.id === stored.id), false);
    const duplicates = await fetch(`${ctx.base}/api/admin/logs/duplicates`, { headers: withAuth(adminAuth) });
    assert.equal((await duplicates.json()).reports.length >= 1, true);
  } finally {
    await ctx.close();
  }
});

test("AI failure keeps the collected article and a missing key does not fail the job", async () => {
  const failing = await boot({
    env: { AI_API_KEY: "test-key" },
    fetchText: async () => feed,
    aiComplete: async () => {
      throw new Error("provider down");
    }
  });
  try {
    const failingAuth = await login(failing.base, "admin@example.test", "admin-password-1");
    const source = await fetch(`${failing.base}/api/admin/sources`, {
      method: "POST",
      headers: withAuth(failingAuth, { "Content-Type": "application/json" }),
      body: JSON.stringify({ name: "Example", url: "https://example.com/ai.xml", categoryId: "ai" })
    });
    const sourceId = (await source.json()).source.id;
    await fetch(`${failing.base}/api/admin/sources/${sourceId}/fetch`, { method: "POST", headers: withAuth(failingAuth) });
    const body = await fetch(`${failing.base}/api/admin/articles`, { headers: withAuth(failingAuth) }).then((response) => response.json());
    const failed = body.articles.find((item) => item.status === "failed");
    assert.ok(failed);
    assert.match(failed.originalTitle, /LLM/);
    assert.match(failed.content, /ناموفق/);
  } finally {
    await failing.close();
  }
});

test("scheduled articles publish when due and collection jobs do not overlap", async () => {
  const ctx = await boot();
  try {
    const scheduleAuth = await login(ctx.base, "admin@example.test", "admin-password-1");
    const created = await fetch(`${ctx.base}/api/admin/articles`, {
      method: "POST",
      headers: withAuth(scheduleAuth, { "Content-Type": "application/json" }),
      body: JSON.stringify({
        title: "خبر زمان‌بندی‌شده",
        summary: "خلاصهٔ زمان‌بندی برای آزمون سامانه.",
        content: "متن زمان‌بندی.",
        category: "ai",
        source: "آزمون",
        sourceUrl: "https://example.com/editorial/schedule",
        status: "draft"
      })
    });
    const id = (await created.json()).article.id;
    await fetch(`${ctx.base}/api/admin/articles/${id}/status`, {
      method: "POST",
      headers: withAuth(scheduleAuth, { "Content-Type": "application/json" }),
      body: JSON.stringify({ status: "approved", scheduledAt: "2000-01-01T00:00:00.000Z" })
    });
    const { publishDueArticles } = await import("../../server/services/articles.js");
    assert.equal(publishDueArticles(ctx.app.locals.db), 1);
    const visible = await fetch(`${ctx.base}/api/public/news`).then((response) => response.json());
    assert.equal(visible.articles.some((item) => item.id === id), true);
    let release;
    const hold = new Promise((resolve) => { release = resolve; });
    const running = ctx.app.locals.gate.run(() => hold);
    await assert.rejects(() => ctx.app.locals.gate.run(async () => "again"), (error) => error.status === 409);
    release();
    await running;
  } finally {
    await ctx.close();
  }
});

test("static pages and the database file are not exposed as server internals", async () => {
  const ctx = await boot();
  try {
    const home = await fetch(`${ctx.base}/`);
    assert.equal(home.status, 200);
    assert.match(await home.text(), /AI Radar|رادار/);
    const dbFile = await fetch(`${ctx.base}/server/data/radar.sqlite`);
    assert.equal(dbFile.status, 404);
    const envFile = await fetch(`${ctx.base}/.env`);
    assert.equal(envFile.status, 404);
  } finally {
    await ctx.close();
  }
});

test("page assets and session checks are not blocked by the login rate limit", async () => {
  const ctx = await boot();
  try {
    for (let index = 0; index < 30; index += 1) {
      const page = await fetch(`${ctx.base}/news.html`);
      assert.equal(page.status, 200);
      const me = await fetch(`${ctx.base}/api/auth/me`);
      assert.equal(me.status, 401);
    }
  } finally {
    await ctx.close();
  }
});
