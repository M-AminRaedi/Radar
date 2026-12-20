import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { after, test } from "node:test";
import handler from "../api/[...path].js";

const originalOrigin = process.env.RADAR_API_ORIGIN;
const backend = createServer((req, res) => {
  const chunks = [];
  req.on("data", (chunk) => chunks.push(chunk));
  req.on("end", () => {
    res.writeHead(201, {
      "content-type": "application/json",
      "set-cookie": ["radar_session=sample; Path=/; HttpOnly", "radar_csrf=token; Path=/"]
    });
    res.end(JSON.stringify({
      method: req.method,
      url: req.url,
      cookie: req.headers.cookie,
      csrf: req.headers["x-csrf-token"],
      body: Buffer.concat(chunks).toString("utf8")
    }));
  });
});
backend.listen(0, "127.0.0.1");
await once(backend, "listening");
process.env.RADAR_API_ORIGIN = `http://127.0.0.1:${backend.address().port}`;

const proxy = createServer(handler);
proxy.listen(0, "127.0.0.1");
await once(proxy, "listening");
const proxyOrigin = `http://127.0.0.1:${proxy.address().port}`;

after(async () => {
  if (originalOrigin === undefined) delete process.env.RADAR_API_ORIGIN;
  else process.env.RADAR_API_ORIGIN = originalOrigin;
  proxy.close();
  backend.close();
  await Promise.all([once(proxy, "close"), once(backend, "close")]);
});

test("proxies API methods, query, cookies, CSRF headers and response cookies", async () => {
  const response = await fetch(`${proxyOrigin}/api/auth/login?from=vercel`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: "radar_csrf=token",
      "x-csrf-token": "token"
    },
    body: JSON.stringify({ email: "staff@example.test" })
  });

  assert.equal(response.status, 201);
  assert.deepEqual(response.headers.getSetCookie().length, 2);
  assert.deepEqual(await response.json(), {
    method: "POST",
    url: "/api/auth/login?from=vercel",
    cookie: "radar_csrf=token",
    csrf: "token",
    body: JSON.stringify({ email: "staff@example.test" })
  });
});

test("returns an explicit configuration error when the backend origin is missing", async () => {
  delete process.env.RADAR_API_ORIGIN;
  const response = await fetch(`${proxyOrigin}/api/health`);
  assert.equal(response.status, 503);
  assert.match((await response.json()).message, /RADAR_API_ORIGIN/);
  process.env.RADAR_API_ORIGIN = `http://127.0.0.1:${backend.address().port}`;
});
