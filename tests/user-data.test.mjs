import assert from "node:assert/strict";
import test from "node:test";
import { createLocalUserDataStore } from "../js/user-data.js";

function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key)
  };
}

test("reading history is per-user, deduplicates short repeats, and can be cleared", () => {
  const storage = memoryStorage();
  const clock = { value: Date.parse("2026-03-01T10:00:00.000Z") };
  let user = { id: "user-1" };
  const data = createLocalUserDataStore({ storage, getUser: () => user, now: () => clock.value });
  const article = { id: "news-1", title: "عنوان", category: "ai" };

  data.recordArticleView(article);
  clock.value += 60_000;
  data.recordArticleView(article);
  assert.equal(data.getReadingHistory().length, 1);

  clock.value += 11 * 60_000;
  data.recordArticleView(article);
  assert.equal(data.getReadingHistory().length, 2);

  user = { id: "user-2" };
  assert.deepEqual(data.getReadingHistory(), []);
  user = { id: "user-1" };
  data.clearReadingHistory();
  assert.deepEqual(data.getReadingHistory(), []);
});

test("interest preferences reject unknown categories and persist for the current user", () => {
  const data = createLocalUserDataStore({
    storage: memoryStorage(),
    getUser: () => ({ id: "user-1" })
  });

  data.saveInterests(["ai", "llm"], ["ai", "llm", "robotics"]);
  assert.deepEqual(data.getInterests(), ["ai", "llm"]);
  assert.throws(() => data.saveInterests(["not-a-category"], ["ai"]), /دسته‌بندی/);
});

test("site settings and local activity are persisted with validation", () => {
  const data = createLocalUserDataStore({
    storage: memoryStorage(),
    getUser: () => ({ id: "staff-1", email: "admin@example.test" }),
    now: () => Date.parse("2026-03-01T10:00:00.000Z")
  });

  data.saveSiteSettings({ title: "رادار تازه", description: "آخرین خبرهای هوش مصنوعی در یک‌جا" });
  assert.equal(data.getSiteSettings().title, "رادار تازه");
  data.saveSiteSettings({ heroTitle: "نبض تازه فناوری", newsletterTitle: "خبرنامه رادار" });
  assert.equal(data.getSiteSettings().heroTitle, "نبض تازه فناوری");
  assert.equal(data.getSiteSettings().newsletterTitle, "خبرنامه رادار");
  assert.throws(() => data.saveSiteSettings({ title: "x", description: "کوتاه" }), /عنوان سایت/);
  data.recordActivity({ action: "ویرایش خبر", entity: "خبر آزمایشی", actor: "admin@example.test" });
  assert.equal(data.getActivityLog()[0].entity, "خبر آزمایشی");
});
