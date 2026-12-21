import raw from "../registry/metrics.json";
import type { RawMetric, RawRegistry, Registry } from "./types";

export class RegistryError extends Error {
  constructor(public problems: string[]) {
    super(`Invalid metric registry:\n- ${problems.join("\n- ")}`);
  }
}

/** Validates a raw registry and returns an indexed one. Throws RegistryError listing every problem. */
export function loadRegistry(input: RawRegistry): Registry {
  const problems: string[] = [];
  const byId = new Map<string, RawMetric>();
  for (const m of input.metrics) {
    if (byId.has(m.id)) problems.push(`duplicate metric id "${m.id}"`);
    byId.set(m.id, m);
  }
  const dims = new Set(Object.keys(input.dimensions));
  for (const m of input.metrics) {
    for (const d of m.dimensions) if (!dims.has(d)) problems.push(`metric "${m.id}" lists unknown dimension "${d}"`);
    if (m.definition.kind === "ratio") {
      for (const ref of [m.definition.numerator, m.definition.denominator]) {
        if (!byId.has(ref)) problems.push(`metric "${m.id}" references missing metric "${ref}"`);
        else if ((byId.get(ref) as RawMetric).definition.kind === "ratio")
          problems.push(`metric "${m.id}" references ratio "${ref}"; ratios must reference sum/count metrics`);
      }
    }
  }
  if (problems.length === 0) {
    // Detect uncovered dimension gaps: a ratio is only valid on dimensions both components support.
    for (const m of input.metrics) {
      if (m.definition.kind !== "ratio") continue;
      for (const ref of [m.definition.numerator, m.definition.denominator]) {
        const comp = byId.get(ref) as RawMetric;
        for (const d of m.dimensions)
          if (!comp.dimensions.includes(d))
            problems.push(`metric "${m.id}" allows "${d}" but component "${ref}" does not`);
      }
    }
  }
  if (problems.length) throw new RegistryError(problems);
  return { dimensions: input.dimensions, metrics: input.metrics, byId };
}

export const registry: Registry = loadRegistry(raw as unknown as RawRegistry);

/** Metric ids a metric depends on (leaf components), including itself when it is a leaf. */
export function leafIds(reg: Registry, id: string): string[] {
  const m = reg.byId.get(id);
  if (!m) return [];
  if (m.definition.kind === "ratio") return [...leafIds(reg, m.definition.numerator), ...leafIds(reg, m.definition.denominator)];
  return [id];
}

/** A metric is effectively draft if it or any component is draft. */
export function isEffectivelyDraft(reg: Registry, id: string): boolean {
  const m = reg.byId.get(id);
  if (!m) return false;
  if (m.status === "draft") return true;
  return m.definition.kind === "ratio" && [m.definition.numerator, m.definition.denominator].some((r) => isEffectivelyDraft(reg, r));
}
