import raw from "../registry/metrics.json";
import type { Filter, RawMetric, RawRegistry, Registry } from "./types";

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
    for (const d of Object.keys(m.blockedDimensions ?? {})) {
      if (!dims.has(d)) problems.push(`metric "${m.id}" blocks unknown dimension "${d}"`);
      if (m.dimensions.includes(d)) problems.push(`metric "${m.id}" both allows and blocks dimension "${d}"`);
    }
    for (const [d, values] of Object.entries(m.allowedFilters ?? {})) {
      if (!m.blockedDimensions?.[d]) problems.push(`metric "${m.id}" allows a filter on "${d}", which it does not block`);
      for (const v of values) if (!input.dimensions[d]?.values.includes(v)) problems.push(`metric "${m.id}" allows a filter on unknown value "${v}"`);
    }
    if (m.sampleBase && !byId.has(m.sampleBase)) problems.push(`metric "${m.id}" has missing sampleBase "${m.sampleBase}"`);
    if (m.definition.kind === "ratio") {
      for (const ref of [m.definition.numerator, m.definition.denominator]) {
        if (!byId.has(ref)) problems.push(`metric "${m.id}" references missing metric "${ref}"`);
        else if ((byId.get(ref) as RawMetric).definition.kind === "ratio")
          problems.push(`metric "${m.id}" references ratio "${ref}"; ratios must reference sum/count metrics`);
      }
    }
  }
  for (const c of input.concepts) {
    if (c.options.length < 2) problems.push(`concept "${c.id}" needs at least two options`);
    for (const o of c.options) if (!byId.has(o.metricId)) problems.push(`concept "${c.id}" references missing metric "${o.metricId}"`);
  }
  for (const v of input.comparability.covariates) if (!Object.values(input.dimensions).some((d) => d.column === v)) problems.push(`comparability covariate "${v}" is not a dimension column`);
  if (problems.length === 0) {
    // A ratio is only valid on dimensions both components support.
    for (const m of input.metrics) {
      if (m.definition.kind !== "ratio") continue;
      for (const ref of [m.definition.numerator, m.definition.denominator]) {
        const comp = byId.get(ref) as RawMetric;
        for (const d of m.dimensions)
          if (!comp.dimensions.includes(d)) problems.push(`metric "${m.id}" allows "${d}" but component "${ref}" does not`);
      }
    }
  }
  if (problems.length) throw new RegistryError(problems);
  return { ...input, byId };
}

export const registry: Registry = loadRegistry(raw as unknown as RawRegistry);

/** One value of a blocked dimension, on its own, where the registry says that is not misleading. */
export const filterAllowed = (m: RawMetric, f: Filter) => f.values.length === 1 && !!m.allowedFilters?.[f.dimension]?.includes(f.values[0]!);

/** The metric as it reads for this query: its limits and story change when an allowed filter takes away what they warn about. */
export function metricFor(reg: Registry, id: string, filters: Filter[]): RawMetric {
  const m = reg.byId.get(id)!;
  if (!m.whenFiltered || !filters.some((f) => filterAllowed(m, f))) return m;
  return { ...m, limits: m.whenFiltered.limits, ...(m.story && { story: { ...m.story, ...m.whenFiltered.story } }) };
}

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

/** Stable fingerprint of the registry contents (FNV-1a), recorded in audit records. */
export function registryFingerprint(reg: Registry): string {
  const text = JSON.stringify({ dataset: reg.dataset, dimensions: reg.dimensions, concepts: reg.concepts, comparability: reg.comparability, metrics: reg.metrics });
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}
