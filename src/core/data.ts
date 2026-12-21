import type { OrderRow } from "./types";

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

const REGIONS = ["Northeast", "Midwest", "South", "West"] as const;
const REGION_W = [0.27, 0.2, 0.25, 0.28];
const CHANNELS = ["Web", "Mobile App", "Marketplace"] as const;
const CHANNEL_W = [0.5, 0.33, 0.17];
const CATEGORIES = ["Outerwear", "Footwear", "Camping", "Apparel", "Accessories"] as const;
const BASE_PRICE: Record<string, number> = { Outerwear: 140, Footwear: 95, Camping: 120, Apparel: 55, Accessories: 28 };
const REFUND_P: Record<string, number> = { Outerwear: 0.07, Footwear: 0.15, Camping: 0.06, Apparel: 0.1, Accessories: 0.04 };

function pick<T>(items: readonly T[], weights: number[], r: number): T {
  const total = weights.reduce((s, w) => s + w, 0);
  let x = r * total;
  for (let i = 0; i < items.length; i++) {
    x -= weights[i] as number;
    if (x < 0) return items[i] as T;
  }
  return items[items.length - 1] as T;
}

/** Category mix by month index (0-11): outerwear is wintry, camping is summery. */
function categoryWeights(m: number): number[] {
  const winter = [1.9, 1.5, 0.9, 0.5, 0.3, 0.2, 0.2, 0.3, 0.6, 1.1, 1.7, 2.0][m] as number;
  const summer = [0.3, 0.4, 0.8, 1.3, 1.8, 2.0, 2.0, 1.7, 1.1, 0.6, 0.4, 0.3][m] as number;
  return [winter, 1, summer, 1.1, 0.7];
}

const SEASONAL = [0.85, 0.8, 0.9, 0.95, 1.0, 1.0, 0.95, 1.0, 1.0, 1.1, 1.55, 1.6];
const NEW_SHARE = [0.4, 0.33, 0.45, 0.3, 0.3, 0.3, 0.3, 0.32, 0.35, 0.33, 0.5, 0.42];

const pad = (n: number) => String(n).padStart(2, "0");
const round2 = (n: number) => Math.round(n * 100) / 100;

export const DEFAULT_SEED = 20251221;

export function generateOrders(seed: number = DEFAULT_SEED): OrderRow[] {
  const rand = mulberry32(seed);
  const rows: OrderRow[] = [];
  let id = 1;
  for (let m = 0; m < 12; m++) {
    const days = new Date(Date.UTC(2025, m + 1, 0)).getUTCDate();
    for (let d = 1; d <= days; d++) {
      const dow = new Date(Date.UTC(2025, m, d)).getUTCDay();
      const weekday = dow === 0 || dow === 6 ? 1.15 : 1.0;
      const lambda = 17 * (SEASONAL[m] as number) * weekday * (0.85 + rand() * 0.3);
      const count = Math.max(1, Math.round(lambda));
      for (let k = 0; k < count; k++) {
        const region = pick(REGIONS, REGION_W, rand());
        // Marketplace skews a bit toward the South in this fictional business.
        const channelW = region === "South" ? [0.45, 0.3, 0.25] : CHANNEL_W;
        const channel = pick(CHANNELS, channelW, rand());
        const category = pick(CATEGORIES, categoryWeights(m), rand());
        const units = 1 + Math.floor(rand() * rand() * 4);
        const price = (BASE_PRICE[category] as number) * (0.85 + rand() * 0.3);
        const gross = round2(units * price);
        const promo = m === 10 ? 0.55 : 0.25;
        const discount = rand() < promo ? round2(gross * (0.05 + rand() * 0.25)) : 0;
        const refundP = (REFUND_P[category] as number) * (channel === "Marketplace" ? 1.5 : 1);
        const refund = rand() < refundP ? round2((gross - discount) * (0.4 + rand() * 0.6)) : 0;
        rows.push({
          order_id: id++,
          order_date: `2025-${pad(m + 1)}-${pad(d)}`,
          month: `2025-${pad(m + 1)}`,
          quarter: `2025-Q${Math.floor(m / 3) + 1}`,
          region,
          channel,
          category,
          customer_type: rand() < (NEW_SHARE[m] as number) ? "New" : "Returning",
          units,
          gross_amount: gross,
          discount_amount: discount,
          refund_amount: refund,
        });
      }
    }
  }
  return rows;
}
