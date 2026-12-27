import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { encoding: "utf8" }).split("\n").filter(Boolean);

it("holds only the documents a visitor needs", () => {
  const allowed = ["README.md"];
  const documents = files.filter((f) => /\.(md|mdx|docx?|pdf|rtf)$/i.test(f) || /^(docs|notes|\.claude)\//.test(f) || /(^|\/)private/i.test(f));
  expect(documents.sort()).toEqual(allowed);
});
it("has no notes about people in its code or tests", () => {
  const code = files.filter((f) => /\.(ts|mjs|js|css|html|yml|json)$/.test(f) && f !== "tests/files.test.ts" && f !== "package-lock.json");
  const note = /\bJesse('s rule| (said|says|chose|approved|confirmed|asked|wants|wanted|decided))\b/;
  expect(code.filter((f) => note.test(readFileSync(f, "utf8")))).toEqual([]);
});
