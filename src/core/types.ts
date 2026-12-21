export type MetricStatus = "certified" | "draft";
export type MetricFormat = "currency" | "integer" | "percent";

export type Term = { column: "gross_amount" | "discount_amount" | "refund_amount" | "units"; sign: 1 | -1 };

export type MetricDefinition =
  | { kind: "sum"; terms: Term[] }
  | { kind: "count"; where?: { column: "customer_type"; equals: string } }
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
  synonyms: string[];
  caveats: string[];
  format: MetricFormat;
}

export interface RawDimension {
  label: string;
  column: string;
  values: string[];
  synonyms: string[];
}

export interface RawRegistry {
  dimensions: Record<string, RawDimension>;
  metrics: RawMetric[];
}

export interface Registry {
  dimensions: Record<string, RawDimension>;
  metrics: RawMetric[];
  byId: Map<string, RawMetric>;
}

/** One synthetic order. Amounts are dollars rounded to cents. */
export interface OrderRow {
  order_id: number;
  order_date: string; // YYYY-MM-DD
  month: string; // YYYY-MM
  quarter: string; // YYYY-Qn
  region: string;
  channel: string;
  category: string;
  customer_type: string;
  units: number;
  gross_amount: number;
  discount_amount: number;
  refund_amount: number;
}

export interface Filter {
  dimension: string;
  values: string[];
}

export interface QuerySpec {
  metrics: string[];
  dimensions: string[];
  filters: Filter[];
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

export interface ResultRow {
  dims: Record<string, string>;
  values: Record<string, number | null>;
  /** Orders contributing to this cell. */
  n: number;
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
  /** false when pre-execution validation produced an error; result is then absent. */
  executed: boolean;
  checks: Check[];
  result?: QueryResult;
}
