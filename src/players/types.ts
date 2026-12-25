export type MetricStatus = "certified" | "draft";
export type MetricFormat = "currency" | "integer" | "percent";

export type Cell = string | number;
/** One synthetic player. Flags are 0/1 so they can be summed and counted by definition. */
export type Row = Record<string, Cell>;

export type Term = { column: string; sign: 1 | -1 };
export type Condition = { column: string; equals: Cell };

export type MetricDefinition =
  | { kind: "sum"; terms: Term[] }
  | { kind: "count"; where?: Condition[] }
  | { kind: "ratio"; numerator: string; denominator: string };

export interface RawMetric {
  id: string;
  label: string;
  description: string;
  owner: string;
  status: MetricStatus;
  additive: boolean;
  definition: MetricDefinition;
  dimensions: string[];
  /** Dimensions deliberately disallowed, with the governed reason shown when someone tries. */
  blockedDimensions?: Record<string, string>;
  /** Values of a blocked dimension that may still be filtered to on their own, because that compares nothing across it. */
  allowedFilters?: Record<string, string[]>;
  /** What to say instead when such a filter is on, because the usual limits and story no longer fit. */
  whenFiltered?: { limits: string[]; story: Pick<NonNullable<RawMetric["story"]>, "but" | "so" | "open"> };
  synonyms: string[];
  caveats: string[];
  format: MetricFormat;
  /** Leaf metric whose group total is the number of players actually measured (the effective sample). */
  sampleBase?: string;
  /** Players must be at least `days` old at the as-of date; `column` is the 0/1 maturity flag. */
  maturity?: { column: string; days: number };
  /** Short lower-case name used in headlines, for example "day-90 retention". */
  shortLabel?: string;
  /** The next question a reader should ask once they have this result. */
  nextDecision?: string;
  /** The decision this metric can inform. */
  informs?: string;
  /** What this metric can never establish by itself. */
  limits?: string[];
  /** Evidence that would improve a decision made from this metric. */
  evidenceNeeded?: string[];
  /** Shown whenever this metric is used: why it is not enough on its own. */
  decisionCaution?: string;
  /** Plain-language story for a comparison between groups. Placeholders: {top} {bottom} {more}. */
  story?: { headline?: string; perTen?: string; but: string; so: string; open: { question: string; note: string } };
  /** Next steps in proportion to the evidence. Placeholders: {tooNew} {tooNewPct}. */
  nextSteps?: { title: string; detail: string }[];
}

export interface RawDimension {
  label: string;
  column: string;
  values: string[];
  synonyms: string[];
  /** Other everyday names for a value, for example "cartoon" for the TV show. */
  valueSynonyms?: Record<string, string[]>;
}

export interface RawConceptOption {
  metricId: string;
  /** Plain-language reading shown to the visitor. */
  plain: string;
}

/** An ambiguous business word that must be resolved to a governed metric before analysis. */
export interface RawConcept {
  id: string;
  label: string;
  triggers: string[];
  prompt: string;
  options: RawConceptOption[];
}

export interface RawDataset {
  name: string;
  company: string;
  table: string;
  rowLabel: string;
  asOf: string;
  period: string;
}

export interface RawComparability {
  covariates: string[];
  /** Largest allowed gap, in share of players, between a group's mix and the overall mix. */
  maxShareGap: number;
}

export interface RawRegistry {
  dataset: RawDataset;
  dimensions: Record<string, RawDimension>;
  concepts: RawConcept[];
  comparability: RawComparability;
  metrics: RawMetric[];
}

export interface Registry extends RawRegistry {
  byId: Map<string, RawMetric>;
}

export interface Filter {
  dimension: string;
  values: string[];
}

export interface QuerySpec {
  metrics: string[];
  dimensions: string[];
  filters: Filter[];
  /** Set when the question asks for the low end, so the answer leads with the lowest group. */
  rank?: "lowest";
  /** Explicit override: allow draft (uncertified) metrics. Always adds a warning. */
  allowDraft?: boolean;
}

export type CheckStatus = "pass" | "warn" | "fail";

export interface Check {
  code: string;
  status: CheckStatus;
  title: string;
  message: string;
}

export interface ResultColumn {
  id: string;
  label: string;
  kind: "dimension" | "metric";
  format?: MetricFormat;
}

export interface Calculation {
  numerator: number;
  denominator: number;
}

export interface ResultRow {
  dims: Record<string, string>;
  values: Record<string, number | null>;
  /** Players measured in this cell (the effective sample), not rows scanned. */
  n: number;
  /** 95% Wilson range for ratio-of-counts metrics. */
  ranges: Record<string, [number, number]>;
  /** Components behind each ratio, so the arithmetic can be audited. */
  calc: Record<string, Calculation>;
}

export interface LineageEntry {
  metricId: string;
  label: string;
  owner: string;
  status: MetricStatus;
  role: "requested" | "component";
  definition: string;
}

export interface QueryResult {
  columns: ResultColumn[];
  rows: ResultRow[];
  sql: string;
  lineage: LineageEntry[];
  rowsScanned: number;
  rowsMatched: number;
  checks: Check[];
}

export interface ExecutionOutcome {
  /** false when validation produced an error; result is then absent. */
  executed: boolean;
  checks: Check[];
  result?: QueryResult;
}
