import type { Row } from "./types";

/** Deterministic PRNG (mulberry32) so the dataset and tests are stable. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const AS_OF = "2025-12-31";
export const DEFAULT_SEED = 20251221;
export const GENERATOR_VERSION = "moosetail-players-1";

const CHANNELS = ["TV Show", "App Store Search", "Movie Trailer", "Social Ads", "Friend Invite", "Podcast"] as const;
type Channel = (typeof CHANNELS)[number];
/** Share of daily sign-ups by channel. Podcast is deliberately tiny so thin-sample handling is real. */
const CHANNEL_W: Record<Channel, number> = { "TV Show": 0.16, "App Store Search": 0.34, "Movie Trailer": 0.2, "Social Ads": 0.22, "Friend Invite": 0.07, Podcast: 0.003 };
const W_SUM = Object.values(CHANNEL_W).reduce((s, w) => s + w, 0);
const PLATFORMS = ["iOS", "Android", "PC"] as const;
const PLATFORM_W = [0.44, 0.33, 0.23];

/** Probability of being active at day 30, by channel (all invented). */
const P30: Record<Channel, number> = { "TV Show": 0.8, "App Store Search": 0.72, "Movie Trailer": 0.6, "Social Ads": 0.52, "Friend Invite": 0.66, Podcast: 0.74 };
/** Probability of being active at day 90 given active at day 30. */
const P90_GIVEN_30: Record<Channel, number> = { "TV Show": 0.77, "App Store Search": 0.74, "Movie Trailer": 0.7, "Social Ads": 0.66, "Friend Invite": 0.72, Podcast: 0.75 };
/** Share who buy a Season Pass, by channel. Social Ads leans that way, which is a confounder on purpose. */
const ANNUAL: Record<Channel, number> = { "TV Show": 0.16, "App Store Search": 0.17, "Movie Trailer": 0.16, "Social Ads": 0.45, "Friend Invite": 0.2, Podcast: 0.15 };

/** Seasonality in total daily sign-ups by month (index 0 = Jan). A back-to-school bump in Aug/Sep, a January resolution bump. */
const SEASONAL = [1.25, 1.0, 0.95, 0.9, 0.9, 0.88, 0.95, 1.15, 1.2, 1.0, 1.0, 0.95];

/** November promotion: Social Ads sign-ups jump and skew to discounted Season Passes. */
export const PROMO_MONTH = 11;
const PROMO_SOCIAL_MULT = 3.4;
const PROMO_SOCIAL_ANNUAL = 0.72;
const PROMO_SOCIAL_P30 = 0.41;

const pad = (n: number) => String(n).padStart(2, "0");
const DAY = 86_400_000;

function pick<T>(items: readonly T[], weights: number[], r: number): T {
  const total = weights.reduce((s, w) => s + w, 0);
  let x = r * total;
  for (let i = 0; i < items.length; i++) {
    x -= weights[i] as number;
    if (x < 0) return items[i] as T;
  }
  return items[items.length - 1] as T;
}

/** Whole days from `from` (YYYY-MM-DD) to the as-of date. */
export function daysUntilAsOf(from: string, asOf: string = AS_OF): number {
  return Math.round((Date.parse(asOf + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / DAY);
}

export function generatePlayers(seed: number = DEFAULT_SEED): Row[] {
  const rand = mulberry32(seed);
  const rows: Row[] = [];
  let id = 1;
  for (let m = 0; m < 12; m++) {
    const days = new Date(Date.UTC(2025, m + 1, 0)).getUTCDate();
    const month = m + 1;
    for (let d = 1; d <= days; d++) {
      const date = `2025-${pad(month)}-${pad(d)}`;
      const dow = new Date(Date.UTC(2025, m, d)).getUTCDay();
      const weekday = dow === 0 || dow === 6 ? 1.12 : 1.0;
      const base = 24 * (SEASONAL[m] as number) * weekday * (0.88 + rand() * 0.24);
      const weights = CHANNELS.map((c) => CHANNEL_W[c] * (c === "Social Ads" && month === PROMO_MONTH ? PROMO_SOCIAL_MULT : 1));
      const wTotal = weights.reduce((s, w) => s + w, 0);
      // Daily volume scales with the channel mix so the promo adds players rather than reshuffling them.
      const count = Math.max(1, Math.round(base * (wTotal / W_SUM)));
      const age = daysUntilAsOf(date);
      for (let k = 0; k < count; k++) {
        const channel = pick(CHANNELS, weights, rand());
        const promo = channel === "Social Ads" && month === PROMO_MONTH;
        const annual = rand() < (promo ? PROMO_SOCIAL_ANNUAL : ANNUAL[channel]);
        const plan = annual ? "Season Pass" : "Free";
        const platform = pick(PLATFORMS, PLATFORM_W, rand());
        const mature30 = age >= 30 ? 1 : 0;
        const mature90 = age >= 90 ? 1 : 0;
        const p30 = (promo ? PROMO_SOCIAL_P30 : P30[channel]) * (platform === "PC" ? 0.93 : 1);
        const active30 = mature30 && rand() < p30 ? 1 : 0;
        const active90 = mature90 && active30 && rand() < P90_GIVEN_30[channel] ? 1 : 0;
        // Season Pass players pay up front, so "paid at day 90" is nearly automatic for them whether or not they use the product.
        const paid90 = mature90 && (annual ? rand() < 0.97 : active90 && rand() < 0.31) ? 1 : 0;
        rows.push({
          player_id: id++,
          signup_date: date,
          signup_month: `2025-${pad(month)}`,
          signup_quarter: `2025-Q${Math.floor(m / 3) + 1}`,
          channel,
          plan,
          platform,
          mature_d30: mature30,
          mature_d90: mature90,
          active_d30: active30,
          active_d90: active90,
          paid_d90: paid90,
        });
      }
    }
  }
  return rows;
}
