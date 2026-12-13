import assert from "node:assert/strict";
import test from "node:test";
import { createSupabaseClient } from "../js/supabase-client.js";

test("unconfigured client fails clearly without making a network request", async () => {
  let called = false;
  const client = createSupabaseClient({
    url: "",
    anonKey: "",
    fetchImpl: async () => {
      called = true;
      throw new Error("unexpected network request");
    }
  });

  assert.equal(client.isConfigured, false);
  await assert.rejects(client.request("rest/v1/news"), /Supabase هنوز تنظیم نشده است/);
  assert.equal(called, false);
});

test("request sends the public key and caller access token", async () => {
  let captured;
  const client = createSupabaseClient({
    url: "https://radar-test.supabase.co/",
    anonKey: "public-anon-key",
    fetchImpl: async (url, options) => {
      captured = { url: String(url), options };
      return new Response(JSON.stringify([{ id: "n-1" }]), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      });
    }
  });

  const result = await client.request("rest/v1/news?select=id", {
    accessToken: "user-access-token"
  });

  assert.deepEqual(result, [{ id: "n-1" }]);
  assert.equal(captured.url, "https://radar-test.supabase.co/rest/v1/news?select=id");
  assert.equal(captured.options.headers.apikey, "public-anon-key");
  assert.equal(captured.options.headers.Authorization, "Bearer user-access-token");
});

test("publishable keys are not sent as bearer tokens for anonymous requests", async () => {
  let captured;
  const client = createSupabaseClient({
    url: "https://radar-test.supabase.co",
    anonKey: "sb_publishable_public-key",
    fetchImpl: async (_url, options) => {
      captured = options;
      return new Response("[]", { status: 200 });
    }
  });

  await client.request("rest/v1/news", {
    headers: { Authorization: "unexpected-credential" }
  });

  assert.equal(captured.headers.apikey, "sb_publishable_public-key");
  assert.equal(captured.headers.Authorization, undefined);
});

test("legacy anon JWT remains the bearer identity for anonymous requests", async () => {
  let captured;
  const anonJwt = "eyJhbGciOi.test.legacy";
  const client = createSupabaseClient({
    url: "https://radar-test.supabase.co",
    anonKey: anonJwt,
    fetchImpl: async (_url, options) => {
      captured = options;
      return new Response("[]", { status: 200 });
    }
  });

  await client.request("rest/v1/news");

  assert.equal(captured.headers.Authorization, `Bearer ${anonJwt}`);
});

test("JSON writes are serialized and return Supabase JSON responses", async () => {
  let captured;
  const client = createSupabaseClient({
    url: "https://radar-test.supabase.co",
    anonKey: "public-anon-key",
    fetchImpl: async (_url, options) => {
      captured = options;
      return new Response(JSON.stringify({ id: "n-1" }), {
        status: 201,
        headers: { "Content-Type": "application/json" }
      });
    }
  });

  const result = await client.request("rest/v1/news", {
    method: "POST",
    body: { title: "خبر" },
    prefer: "return=representation"
  });

  assert.deepEqual(result, { id: "n-1" });
  assert.equal(captured.headers["Content-Type"], "application/json");
  assert.equal(captured.headers.Prefer, "return=representation");
  assert.equal(captured.body, JSON.stringify({ title: "خبر" }));
});

test("HTTP errors preserve the server message and status", async () => {
  const client = createSupabaseClient({
    url: "https://radar-test.supabase.co",
    anonKey: "public-anon-key",
    fetchImpl: async () => new Response(JSON.stringify({ message: "row-level security denied" }), {
      status: 403,
      headers: { "Content-Type": "application/json" }
    })
  });

  await assert.rejects(client.request("rest/v1/news"), (error) => {
    assert.match(error.message, /row-level security denied/);
    assert.equal(error.status, 403);
    return true;
  });
});

test("client rejects absolute request URLs", async () => {
  let called = false;
  const client = createSupabaseClient({
    url: "https://radar-test.supabase.co",
    anonKey: "public-anon-key",
    fetchImpl: async () => {
      called = true;
      return new Response("[]");
    }
  });

  await assert.rejects(client.request("https://attacker.example/rest/v1/news"), /relative Supabase path/);
  assert.equal(called, false);
});
