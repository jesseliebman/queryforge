import type { MetricFormat } from "./types";

export function fmt(v: number | null, f: MetricFormat | undefined): string {
  if (v === null) return "n/a";
  if (f === "percent") return `${(v * 100).toFixed(1)}%`;
  if (f === "currency") return v.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: Math.abs(v) >= 1000 ? 0 : 2 });
  return Math.round(v).toLocaleString("en-US");
}

const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Group names as people say them: "2025-11" becomes "November 2025", "2025-Q4" becomes "Q4 2025". */
export function say(value: string | undefined): string {
  const m = value?.match(/^(\d{4})-(?:Q([1-4])|(\d\d))$/);
  if (!m) return value ?? "";
  return m[2] ? `Q${m[2]} ${m[1]}` : `${MONTH[Number(m[3]) - 1]} ${m[1]}`;
}

export const fmtRange = (r: [number, number]) => `${(r[0] * 100).toFixed(1)}–${(r[1] * 100).toFixed(1)}%`;
