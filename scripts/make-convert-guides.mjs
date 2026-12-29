/**
 * Writes references/guide.md of the skills that convert a project. It is the page of the documentation for people who come from there,
 * so that both say the same. The text "How to work" is in both skills and has to be equal, see tests/convert-skills.test.ts.
 *
 *   node scripts/make-convert-guides.mjs            after a change of one of the pages
 *   node scripts/make-convert-guides.mjs --check    ends with an error when a file is out of date
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { FRAMEWORK, writeOrCheck } from "./framework-api.mjs";

const SITE = "https://ahmadnathanfirdaus.github.io/compose-typescript";
const PAGES = { "convert-from-jetpack-compose": "compose", "convert-from-react": "react" };

/** The links of the website begin with "/", or with the name of one of its three parts. */
const absolute = (text) => text.replace(/\]\((?:(framework|ui|material):)?(\/[^)]*)\)/g, (_, part, path) => `](${SITE}${part && part !== "framework" ? `/${part}` : ""}${path})`);

writeOrCheck(Object.fromEntries(Object.entries(PAGES).map(([skill, page]) => {
  const [, title, body] = /^---\ntitle: (.*)\n[\s\S]*?\n---\n([\s\S]*)$/.exec(readFileSync(join(FRAMEWORK, `website/content/docs/${page}.md`), "utf8"));
  return [join(FRAMEWORK, `skills/${skill}/references/guide.md`), `# ${title}\n\nFrom ${SITE}/docs/${page}. Written by scripts/make-convert-guides.mjs, so change the page and not this file.\n\n${absolute(body)}`];
})), "node scripts/make-convert-guides.mjs");
