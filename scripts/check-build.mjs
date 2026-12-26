// Last step of `npm run build`, so a deploy stops if the app isn't at the front or an old address leads nowhere.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const problems = [], read = (file) => (existsSync(file) ? readFileSync(file, "utf8") : (problems.push(`${file} is missing`), ""));
const html = read("dist/index.html"), src = /<script type="module"[^>]* src="([^"]+)"/.exec(html)?.[1];
if (!html.includes("<title>QueryForge · What connects, and what can't</title>")) problems.push("dist/index.html has the wrong title");
if (!html.includes('<link rel="canonical" href="https://jesseliebman.github.io/queryforge/" />')) problems.push("dist/index.html has the wrong address");
if (!src || !read(join("dist", src)).includes("What this report can't tell you")) problems.push("dist/index.html does not load the app");
const old = read("dist/second-version/index.html");
if (!old.includes("../#step=stay") || /type="module"/.test(old)) problems.push('dist/second-version/ should only send people to "Which players stay?"');
if (problems.length) { console.error(`Wrong build:\n- ${problems.join("\n- ")}`); process.exit(1); }
console.log('Build checked: one app at the front, and the old address leads to "Which players stay?".');
