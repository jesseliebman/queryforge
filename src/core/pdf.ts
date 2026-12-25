/**
 * Just enough PDF to make the partner's report for real and read it back. The file opens in any PDF viewer.
 * The reader handles plain, uncompressed text placed cell by cell, which is how the writer makes it. It isn't a general PDF reader.
 */
const esc = (s: string) => s.replace(/[\\()]/g, "\\$&");

export function writePdf(rows: string[][]): string {
  const [title, about, ...grid] = rows;
  const put = (x: number, y: number, s: string, size = 10, font = "F1") => `BT /${font} ${size} Tf 1 0 0 1 ${x} ${y} Tm (${esc(s)}) Tj ET`;
  const wide = Math.max(1, ...grid.map((r) => r.length)), gap = 500 / wide;
  const draw = [
    "0.93 0.96 0.94 rg 0 712 612 80 re f", "0.10 0.29 0.22 rg",
    put(56, 752, title?.[0] ?? "", 20, "F2"), put(56, 730, about?.[0] ?? ""),
    ...grid.flatMap((r, i) => {
      const y = 684 - i * 23, strong = i === 0 || i === grid.length - 1;
      return [`0.80 0.85 0.82 rg 56 ${y - 8} 500 0.7 re f 0.10 0.15 0.13 rg`, ...r.map((c, k) => put(56 + k * gap, y, c, 10, strong ? "F2" : "F1"))];
    }),
  ].join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>",
    `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`,
  ];
  let out = "%PDF-1.4\n";
  const at = objects.map((o, i) => { const start = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return start; });
  const table = out.length;
  return `${out}xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`;
}

/** The text on the page, as rows from top to bottom and cells from left to right. */
export function readPdf(text: string): string[][] {
  const lines = new Map<number, [number, string][]>();
  for (const m of text.matchAll(/1 0 0 1 ([\d.]+) ([\d.]+) Tm \(((?:\\.|[^\\)])*)\) Tj/g)) {
    const y = Number(m[2]);
    lines.set(y, [...(lines.get(y) ?? []), [Number(m[1]), m[3]!.replace(/\\(.)/g, "$1")]]);
  }
  return [...lines].sort((a, b) => b[0] - a[0]).map(([, cells]) => cells.sort((a, b) => a[0] - b[0]).map((c) => c[1]));
}
