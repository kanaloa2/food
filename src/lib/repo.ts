import { db, newId } from '../db';
import type { Order, Restaurant } from '../types';
import { LOCAL_DT, normalizeUrl, nowLocal } from './format';

export class ValidationError extends Error {
  constructor(
    message: string,
    public field?: string,
  ) {
    super(message);
  }
}

export interface RestaurantInput {
  name: string;
  cuisine?: string;
  phone?: string;
  phoneExt?: string;
  menuUrl?: string;
  website?: string;
  address?: string;
  description?: string;
  photo?: string;
  favorite?: boolean;
}

function cleanUrl(raw: string | undefined, field: string): string {
  try {
    return normalizeUrl(raw ?? '');
  } catch (e) {
    throw new ValidationError((e as Error).message, field);
  }
}

function restaurantFields(input: RestaurantInput) {
  const name = input.name.trim();
  if (!name) throw new ValidationError('Give the restaurant a name.', 'name');
  return {
    name,
    cuisine: (input.cuisine ?? '').trim(),
    phone: (input.phone ?? '').trim(),
    phoneExt: (input.phoneExt ?? '').trim(),
    menuUrl: cleanUrl(input.menuUrl, 'menuUrl'),
    website: cleanUrl(input.website, 'website'),
    address: (input.address ?? '').trim(),
    description: (input.description ?? '').trim(),
  };
}

export async function createRestaurant(input: RestaurantInput): Promise<Restaurant> {
  const now = Date.now();
  const r: Restaurant = {
    id: newId(),
    ...restaurantFields(input),
    favorite: !!input.favorite,
    createdAt: now,
    updatedAt: now,
    ...(input.photo ? { photo: input.photo } : {}),
  };
  await db.restaurants.add(r);
  return r;
}

export async function updateRestaurant(id: string, input: RestaurantInput): Promise<void> {
  const existing = await db.restaurants.get(id);
  if (!existing) throw new ValidationError('That restaurant no longer exists.');
  const next: Restaurant = {
    ...existing,
    ...restaurantFields(input),
    favorite: input.favorite ?? existing.favorite,
    updatedAt: Date.now(),
  };
  if (input.photo) next.photo = input.photo;
  else delete next.photo;
  await db.restaurants.put(next);
}

export async function setFavorite(id: string, favorite: boolean): Promise<void> {
  await db.restaurants.update(id, { favorite, updatedAt: Date.now() });
}

/** Deletes a restaurant and all of its orders. */
export async function deleteRestaurant(id: string): Promise<void> {
  await db.transaction('rw', [db.restaurants, db.orders], async () => {
    // Children first, so the server never sees an order whose restaurant is gone.
    await db.orders.where('restaurantId').equals(id).delete();
    await db.restaurants.delete(id);
  });
}

export interface OrderInput {
  restaurantId: string;
  items?: string;
  orderedAt?: string;
  rating?: number | null;
  total?: number | null;
  method?: string;
  description?: string;
  photo?: string;
}

/** Parses a typed price like "$24.50" or "24,50". '' → null. */
export function parseMoney(raw: string | undefined): number | null {
  const s = (raw ?? '').trim().replace(/[$\s]/g, '');
  if (!s) return null;
  const n = Number(s.replace(/,(\d{2})$/, '.$1').replace(/,/g, ''));
  if (!Number.isFinite(n) || n < 0) throw new ValidationError('Enter the total as a number, like 24.50.', 'total');
  if (n >= 100_000_000) throw new ValidationError('That total is too large.', 'total');
  return Math.round(n * 100) / 100;
}

function orderFields(input: OrderInput) {
  const orderedAt = (input.orderedAt ?? '').trim() || nowLocal();
  if (!LOCAL_DT.test(orderedAt)) throw new ValidationError('Pick when you ordered.', 'orderedAt');
  const rating = input.rating ?? null;
  if (rating !== null && (!Number.isInteger(rating) || rating < 1 || rating > 5))
    throw new ValidationError('Ratings are 1 to 5 stars.', 'rating');
  const total = input.total ?? null;
  if (total !== null && (!Number.isFinite(total) || total < 0)) throw new ValidationError('Totals can’t be negative.', 'total');
  return {
    restaurantId: input.restaurantId,
    items: (input.items ?? '').trim(),
    orderedAt,
    rating,
    total,
    method: (input.method ?? '').trim(),
    description: (input.description ?? '').trim(),
  };
}

export async function createOrder(input: OrderInput): Promise<Order> {
  if (!(await db.restaurants.get(input.restaurantId))) throw new ValidationError('Pick a restaurant.', 'restaurantId');
  const now = Date.now();
  const o: Order = { id: newId(), ...orderFields(input), createdAt: now, updatedAt: now, ...(input.photo ? { photo: input.photo } : {}) };
  await db.orders.add(o);
  return o;
}

export async function updateOrder(id: string, input: OrderInput): Promise<void> {
  const existing = await db.orders.get(id);
  if (!existing) throw new ValidationError('That order no longer exists.');
  if (!(await db.restaurants.get(input.restaurantId))) throw new ValidationError('Pick a restaurant.', 'restaurantId');
  const next: Order = { ...existing, ...orderFields(input), updatedAt: Date.now() };
  if (input.photo) next.photo = input.photo;
  else delete next.photo;
  await db.orders.put(next);
}

export async function setRating(id: string, rating: number | null): Promise<void> {
  if (rating !== null && (!Number.isInteger(rating) || rating < 1 || rating > 5)) throw new ValidationError('Ratings are 1 to 5 stars.');
  await db.orders.update(id, { rating, updatedAt: Date.now() });
}

export async function deleteOrder(id: string): Promise<void> {
  await db.orders.delete(id);
}

/** Values to start a new order from a previous one: same items and method, now, not rated yet. */
export function reorderDraft(o: Order): OrderInput {
  return { restaurantId: o.restaurantId, items: o.items, method: o.method, orderedAt: nowLocal(), rating: null, total: o.total, description: o.description };
}

/** Deletes everything this account has in Pickup, on every device. */
export async function deleteAllData(): Promise<void> {
  await db.transaction('rw', [db.restaurants, db.orders], async () => {
    await db.orders.clear();
    await db.restaurants.clear();
  });
}
