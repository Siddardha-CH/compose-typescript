// @vitest-environment node
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { expect, it } from "vitest";
import type { InlineConfig } from "vite";
import { buildFixture, fixture } from "./build-support.ts";

/** The code that every page of the site downloads. */
const startFileOf = async (name: string, config: InlineConfig = {}): Promise<string> => {
  const site = await buildFixture(fixture(name), {}, config);
  try {
    const html = await site.read((await readdir(join(site.dir, "dist"))).includes("index.html") ? "index.html" : "404.html");
    return await site.read(/<script type="module" crossorigin src="\/([^"]+)">/.exec(html)![1]);
  } finally {
    await site.dispose();
  }
};

/** What Vite adds for browsers without modulepreload: it follows the page and fetches those files itself. */
const POLYFILL = /\.observe\(document,\{childList/;

it("every page downloads only what every page needs", async () => {
  const code = await startFileOf("split");
  // Methods of mutableStateListOf(), which this site does not use.
  expect(code).not.toContain("copyWithin");
  // The page asks for the same files at the same moment.
  expect(code).not.toMatch(POLYFILL);
}, 60_000);

it("leaves modulePreload to an app that has set it", async () => {
  expect(await startFileOf("split", { build: { modulePreload: { polyfill: true } } })).toMatch(POLYFILL);
}, 60_000);

/** Not a goal, but a reason to look at `bundleReport` when something makes the start of every app larger. */
it("the start file of an app without a design system stays small", async () => {
  expect(gzipSync(await startFileOf("no-look")).length).toBeLessThan(22_000);
}, 60_000);
