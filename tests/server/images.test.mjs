import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { once } from "node:events";
import { createApp } from "../../server/app.js";
import { parseFeed } from "../../server/services/rss.js";
import { extractHtmlImageCandidates, isPlaceholderImage } from "../../server/services/images.js";

function jpegBytes(seed) {
  return Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    Buffer.alloc(1800, seed),
    Buffer.from([0xff, 0xd9])
  ]);
}

function cookiesFrom(response) {
  const list = typeof response.headers.getSetCookie === "function"
    ? response.headers.getSetCookie()
    : [response.headers.get("set-cookie") || ""];
  return list.filter(Boolean).map((item) => item.split(";")[0]).join("; ");
}

async function boot(extra = {}) {
  const dataDir = fs.mkdtempSync(path.join(path.resolve("."), ".tmp-tests-"));
  const rootDir = extra.rootDir || dataDir;
  fs.mkdirSync(path.join(rootDir, "assets/images/articles"), { recursive: true });
  const app = await createApp({
    dataDir,
    rootDir,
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
    enableScheduler: false,
    fetchText: extra.fetchText,
    fetchBuffer: extra.fetchBuffer
  });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    app,
    base,
    rootDir,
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

function withAuth(auth, headers = {}) {
  return { ...headers, Cookie: auth.cookie, "x-csrf-token": auth.csrf };
}

test("feed and article pages expose the article image candidates", () => {
  const feed = `<?xml version="1.0"?><rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel>
    <item>
      <title>Robot photo</title>
      <link>https://example.com/news/robot</link>
      <enclosure url="https://cdn.example.com/robot-full.jpg" type="image/jpeg" length="24000"/>
      <media:thumbnail url="https://cdn.example.com/robot-thumb.jpg"/>
      <description><![CDATA[<p>Lab photo</p><img src="https://cdn.example.com/robot-body.jpg" width="640" height="360"/>]]></description>
    </item>
  </channel></rss>`;
  const item = parseFeed(feed)[0];
  assert.equal(item.images[0], "https://cdn.example.com/robot-full.jpg");
  assert.equal(item.images.includes("https://cdn.example.com/robot-body.jpg"), true);
  assert.equal(item.images.at(-1), "https://cdn.example.com/robot-thumb.jpg");

  const html = `<html><head>
    <meta property="og:image" content="https://cdn.example.com/story-full.webp"/>
    <meta name="twitter:image" content="/logo-icon.png"/>
  </head><body>
    <img src="/logo-icon.png" width="32" height="32"/>
    <img src="/photos/story-full.webp" width="1200" height="800"/>
  </body></html>`;
  const candidates = extractHtmlImageCandidates(html, "https://example.com/news/story");
  assert.equal(candidates[0], "https://cdn.example.com/story-full.webp");
  assert.equal(candidates.includes("https://example.com/photos/story-full.webp"), true);
  assert.equal(candidates.includes("https://example.com/logo-icon.png"), false);
  assert.equal(isPlaceholderImage("assets/images/topic-ai.svg"), true);
});

test("collection stores each article photo locally and skips a reused image", async () => {
  const feed = `<?xml version="1.0"?><rss version="2.0"><channel>
    <item>
      <title>First vision paper</title>
      <link>https://example.com/news/vision-1</link>
      <guid>vision-1</guid>
      <enclosure url="https://cdn.example.com/vision-1.jpg" type="image/jpeg"/>
      <description>Computer vision notes for the first paper.</description>
    </item>
    <item>
      <title>Second robotics paper</title>
      <link>https://example.com/news/robot-2</link>
      <guid>robot-2</guid>
      <enclosure url="https://cdn.example.com/robot-2.jpg" type="image/jpeg"/>
      <description>Robotics notes for the second paper.</description>
    </item>
    <item>
      <title>Third paper reuses a photo</title>
      <link>https://example.com/news/reuse-3</link>
      <guid>reuse-3</guid>
      <enclosure url="https://cdn.example.com/vision-1-copy.jpg" type="image/jpeg"/>
      <description>This item repeats the first photograph.</description>
    </item>
  </channel></rss>`;
  const files = {
    "https://cdn.example.com/vision-1.jpg": jpegBytes(11),
    "https://cdn.example.com/robot-2.jpg": jpegBytes(22),
    "https://cdn.example.com/vision-1-copy.jpg": jpegBytes(11)
  };
  const ctx = await boot({
    fetchText: async (url) => {
      if (String(url).includes("feed.xml")) return feed;
      return "<html><head><title>Article</title></head><body><p>No extra image.</p></body></html>";
    },
    fetchBuffer: async (url) => {
      if (!files[url]) throw new Error(`unexpected image url ${url}`);
      return { buffer: files[url], headers: { "content-type": "image/jpeg" } };
    }
  });
  try {
    const auth = await login(ctx.base);
    const source = await fetch(`${ctx.base}/api/admin/sources`, {
      method: "POST",
      headers: withAuth(auth, { "Content-Type": "application/json" }),
      body: JSON.stringify({
        name: "Example",
        url: "https://example.com/feed.xml",
        kind: "rss",
        categoryId: "vision"
      })
    });
    assert.equal(source.status, 201);
    const sourceId = (await source.json()).source.id;
    const collected = await fetch(`${ctx.base}/api/admin/sources/${sourceId}/fetch`, {
      method: "POST",
      headers: withAuth(auth)
    });
    assert.equal(collected.status, 200);
    assert.equal((await collected.json()).inserted, 3);
    const articles = (await fetch(`${ctx.base}/api/admin/articles`, { headers: withAuth(auth) }).then((response) => response.json())).articles;
    const first = articles.find((item) => item.originalTitle === "First vision paper");
    const second = articles.find((item) => item.originalTitle === "Second robotics paper");
    const third = articles.find((item) => item.originalTitle === "Third paper reuses a photo");
    assert.match(first.image, /^assets\/images\/articles\/[a-f0-9]{64}\.jpg$/);
    assert.match(second.image, /^assets\/images\/articles\/[a-f0-9]{64}\.jpg$/);
    assert.notEqual(first.image, second.image);
    assert.equal(third.image, "assets/images/cover.svg");
    assert.equal(fs.existsSync(path.join(ctx.rootDir, first.image)), true);
    assert.equal(fs.existsSync(path.join(ctx.rootDir, second.image)), true);
    assert.equal(first.image.includes("topic-"), false);
  } finally {
    await ctx.close();
  }
});
