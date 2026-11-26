import { htmlToText } from './richText';
import type { Order, Restaurant } from '../types';

export interface RestaurantStats {
  orders: number;
  rated: number;
  /** Average stars over rated orders, or null. */
  avgRating: number | null;
  /** Latest orderedAt, or null. */
  lastOrderedAt: string | null;
  totalSpent: number;
  /** Highest-rated order (latest wins ties), for "your go-to". */
  best: Order | null;
}

export function statsFor(orders: Order[]): RestaurantStats {
  let sum = 0;
  let rated = 0;
  let spent = 0;
  let last: string | null = null;
  let best: Order | null = null;
  for (const o of orders) {
    if (o.rating) {
      sum += o.rating;
      rated++;
      if (!best || o.rating > best.rating! || (o.rating === best.rating && o.orderedAt > best.orderedAt)) best = o;
    }
    if (o.total) spent += o.total;
    if (!last || o.orderedAt > last) last = o.orderedAt;
  }
  return { orders: orders.length, rated, avgRating: rated ? sum / rated : null, lastOrderedAt: last, totalSpent: Math.round(spent * 100) / 100, best };
}

export function statsByRestaurant(orders: Order[]): Map<string, RestaurantStats> {
  const groups = new Map<string, Order[]>();
  for (const o of orders) {
    if (!groups.has(o.restaurantId)) groups.set(o.restaurantId, []);
    groups.get(o.restaurantId)!.push(o);
  }
  return new Map([...groups].map(([id, os]) => [id, statsFor(os)]));
}

export const SORTS = ['recent', 'rating', 'most', 'name'] as const;
export type Sort = (typeof SORTS)[number];
export const SORT_LABELS: Record<Sort, string> = {
  recent: 'Recent',
  rating: 'Top rated',
  most: 'Most ordered',
  name: 'A to Z',
};

const EMPTY: RestaurantStats = { orders: 0, rated: 0, avgRating: null, lastOrderedAt: null, totalSpent: 0, best: null };

/** Filters by search text (name, cuisine, address, notes), cuisine and favorites, then sorts. */
export function filterRestaurants(
  list: Restaurant[],
  stats: Map<string, RestaurantStats>,
  opts: { query?: string; cuisine?: string; favoritesOnly?: boolean; sort?: Sort },
): Restaurant[] {
  const q = (opts.query ?? '').trim().toLowerCase();
  const out = list.filter((r) => {
    if (opts.favoritesOnly && !r.favorite) return false;
    if (opts.cuisine && r.cuisine.toLowerCase() !== opts.cuisine.toLowerCase()) return false;
    if (!q) return true;
    return [r.name, r.cuisine, r.address, htmlToText(r.description)].some((s) => s.toLowerCase().includes(q));
  });
  const st = (r: Restaurant) => stats.get(r.id) ?? EMPTY;
  const byName = (a: Restaurant, b: Restaurant) => a.name.localeCompare(b.name);
  const sorters: Record<Sort, (a: Restaurant, b: Restaurant) => number> = {
    recent: (a, b) => (st(b).lastOrderedAt ?? '').localeCompare(st(a).lastOrderedAt ?? '') || b.createdAt - a.createdAt,
    rating: (a, b) => (st(b).avgRating ?? -1) - (st(a).avgRating ?? -1) || st(b).rated - st(a).rated || byName(a, b),
    most: (a, b) => st(b).orders - st(a).orders || byName(a, b),
    name: byName,
  };
  return out.sort(sorters[opts.sort ?? 'recent']);
}

/** Cuisines in use, most common first. */
export function cuisinesInUse(list: Restaurant[]): string[] {
  const counts = new Map<string, { label: string; n: number }>();
  for (const r of list) {
    const c = r.cuisine.trim();
    if (!c) continue;
    const k = c.toLowerCase();
    const e = counts.get(k) ?? { label: c, n: 0 };
    e.n++;
    counts.set(k, e);
  }
  return [...counts.values()].sort((a, b) => b.n - a.n || a.label.localeCompare(b.label)).map((e) => e.label);
}
