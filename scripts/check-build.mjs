// Last step of `npm run build`, so a deploy stops if the wrong app is at the front.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Each page must have its own title and address, and load a script that holds words only that app has. */
const SITE = "https://jesseliebman.github.io/queryforge/";
const PAGES = [
  { dir: "dist", url: SITE, title: "QueryForge · What connects, and what can't", words: "What this report can't tell you" },
  { dir: "dist/second-version", url: `${SITE}second-version/`, title: "QueryForge · Which players stay? (earlier version)", words: "The winner depends on the meaning." },
];
const problems = [];
const scripts = PAGES.map(({ dir, url, title }) => {
  const file = join(dir, "index.html");
  if (!existsSync(file)) { problems.push(`${file} is missing`); return ""; }
  const html = readFileSync(file, "utf8"), src = /<script type="module"[^>]* src="([^"]+)"/.exec(html)?.[1];
  if (!html.includes(`<title>${title}</title>`)) problems.push(`${file} is not "${title}"`);
  if (!html.includes(`<link rel="canonical" href="${url}" />`)) problems.push(`${file} does not say its address is ${url}`);
  if (!src || !existsSync(join(dir, src))) { problems.push(`${file} does not load a script that is there`); return ""; }
  return readFileSync(join(dir, src), "utf8");
});
PAGES.forEach(({ dir, words }, i) => {
  if (scripts[i] && !scripts[i].includes(words)) problems.push(`${dir} does not load the app that says "${words}"`);
  else if (scripts.some((s, j) => j !== i && s.includes(words))) problems.push(`"${words}" is in both apps, so it can't tell them apart`);
});
if (problems.length) { console.error(`Wrong build:\n- ${problems.join("\n- ")}`); process.exit(1); }
console.log("Build checked: the current app is the front page, with the earlier one in second-version/.");
