import assert from "node:assert/strict";
import test from "node:test";
import { createUserDashboardModel } from "../js/dashboard.js";
import { createAuthStore } from "../js/auth-store.js";

function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key)
  };
}

test("user dashboard shows saved articles in newest-first order and ignores missing ids", () => {
  const news = [
    { id: "older", date: "2026-01-01" },
    { id: "newest", date: "2026-03-01" },
    { id: "middle", date: "2026-02-01" },
    { id: "not-saved", date: "2026-04-01" },
    { id: "oldest", date: "2025-12-01" }
  ];

  const dashboard = createUserDashboardModel(news, ["older", "newest", "middle", "missing", "oldest"]);

  assert.equal(dashboard.newsCount, 5);
  assert.equal(dashboard.savedCount, 4);
  assert.deepEqual(dashboard.latestSaved.map((article) => article.id), ["newest", "middle", "older"]);
});

test("user dashboard returns an empty saved list when there are no matching favorites", () => {
  const dashboard = createUserDashboardModel([{ id: "one", date: "2026-01-01" }], ["missing"]);

  assert.equal(dashboard.newsCount, 1);
  assert.equal(dashboard.savedCount, 0);
  assert.deepEqual(dashboard.latestSaved, []);
});

test("user dashboard counts read history and recommends published news from selected interests", () => {
  const news = [
    { id: "ai-new", title: "AI update", category: "ai", date: "2026-03-01" },
    { id: "llm-new", title: "LLM update", category: "llm", date: "2026-02-01" },
    { id: "draft", title: "Draft", category: "ai", date: "2026-04-01", status: "draft" },
    { id: "other", title: "Other", category: "robotics", date: "2026-05-01" }
  ];

  const dashboard = createUserDashboardModel(
    news,
    [],
    [{ articleId: "other", viewedAt: "2026-03-02T10:00:00.000Z" }],
    ["ai", "llm"]
  );

  assert.equal(dashboard.readCount, 1);
  assert.deepEqual(dashboard.recommendations.map((article) => article.id), ["ai-new", "llm-new"]);
  assert.equal(dashboard.newsCount, 3);
});

test("public local registration creates a user account from email", async () => {
  const store = createAuthStore(memoryStorage(), { iterations: 1000 });
  const created = await store.register({ email: "user@example.test", password: "pass1234word" });

  assert.equal(created.role, "user");
  assert.equal(created.email, "user@example.test");
  assert.equal(created.profileComplete, false);
});

test("user can complete first name, last name, and phone after email login", async () => {
  const store = createAuthStore(memoryStorage(), { iterations: 1000, allowRegistration: true });
  const created = await store.register({
    email: "reader@example.test",
    password: "pass1234word"
  });

  const updated = store.updateProfile({
    firstName: "محمد",
    lastName: "امینی",
    phone: "09123456789"
  });

  assert.equal(updated.name, "محمد امینی");
  assert.equal(updated.phone, "09123456789");
  assert.equal(updated.email, created.email);
  assert.equal(updated.role, "user");
  assert.equal(updated.profileComplete, true);
  assert.equal(store.getSessionUser().name, "محمد امینی");
});
