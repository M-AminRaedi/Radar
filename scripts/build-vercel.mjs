import { cp, mkdir, readdir, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputDir = path.join(rootDir, "dist");
const rootHtmlFiles = (await readdir(rootDir, { withFileTypes: true }))
  .filter((entry) => entry.isFile() && entry.name.endsWith(".html"))
  .map((entry) => entry.name);
const files = [...rootHtmlFiles, "tailwind.css"];
const directories = ["assets", "data", "js"];

await rm(outputDir, { recursive: true, force: true });
await mkdir(outputDir, { recursive: true });

for (const file of files) {
  await cp(path.join(rootDir, file), path.join(outputDir, file));
}

for (const directory of directories) {
  await cp(path.join(rootDir, directory), path.join(outputDir, directory), { recursive: true });
}
