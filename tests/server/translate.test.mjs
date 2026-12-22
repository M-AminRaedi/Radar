import assert from "node:assert/strict";
import test from "node:test";
import { translateToPersian } from "../../server/services/translate.js";
import { buildBrief } from "../../server/services/pipeline.js";

test("translation keeps only a Persian result from the provider", async () => {
  const translated = await translateToPersian("Introducing OpenAI Voyager", {
    fetchText: async () => JSON.stringify({
      responseStatus: 200,
      responseData: { translatedText: "معرفی OpenAI Voyager" }
    })
  });
  assert.equal(translated, "معرفی OpenAI Voyager");
  await assert.rejects(() => translateToPersian("Hello world", {
    fetchText: async () => JSON.stringify({
      responseStatus: 200,
      responseData: { translatedText: "MYMEMORY WARNING: quota" }
    })
  }), /ترجمه/);
});

test("without a model key, an English article is translated when fallback is on", async () => {
  const brief = await buildBrief({
    original_title: "Introducing OpenAI Voyager",
    excerpt: "OpenAI Voyager gives researchers access to new AI capabilities.",
    source_name: "OpenAI",
    category_id: "ai"
  }, {
    aiApiKey: "",
    translateFallback: true,
    translateText: async (text) => text.includes("Voyager") && text.startsWith("Introducing")
      ? "معرفی OpenAI Voyager"
      : "اویجر دسترسی پژوهشگران به قابلیت‌های تازه را می‌دهد."
  });
  assert.equal(brief.title, "معرفی OpenAI Voyager");
  assert.match(brief.summary, /پژوهشگران/);
  assert.equal(brief.aiGenerated, true);
  assert.match(brief.content, /ترجمه/);
});
