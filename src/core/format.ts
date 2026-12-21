import type { MetricFormat } from "./types";

export function fmt(v: number | null, f: MetricFormat | undefined): string {
  if (v === null) return "n/a";
  if (f === "percent") return `${(v * 100).toFixed(1)}%`;
  if (f === "currency") return v.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: Math.abs(v) >= 1000 ? 0 : 2 });
  return Math.round(v).toLocaleString("en-US");
}

export const fmtRange = (r: [number, number]) => `${(r[0] * 100).toFixed(1)}–${(r[1] * 100).toFixed(1)}%`;
