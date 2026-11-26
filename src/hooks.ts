import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';

export function useRestaurants() {
  return useLiveQuery(() => db.restaurants.toArray(), []);
}

export function useOrders() {
  return useLiveQuery(() => db.orders.orderBy('orderedAt').reverse().toArray(), []);
}

/** undefined = loading, null = not found */
export function useRestaurant(id: string | undefined) {
  return useLiveQuery(async () => (id ? ((await db.restaurants.get(id)) ?? null) : null), [id]);
}

export function useOrder(id: string | undefined) {
  return useLiveQuery(async () => (id ? ((await db.orders.get(id)) ?? null) : null), [id]);
}

export function useRestaurantOrders(id: string | undefined) {
  return useLiveQuery(async () => (id ? (await db.orders.where('restaurantId').equals(id).sortBy('orderedAt')).reverse() : []), [id]);
}
