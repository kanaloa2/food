import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { db } from '../db';
import * as repo from '../lib/repo';
import { SyncEngine } from './engine';
import { FakeSupabase } from '../test/fakeSupabase';

let server: FakeSupabase;
const client = { current: new FakeSupabase() };
const proxy = new Proxy({} as SupabaseClient, {
  get: (_t, prop) => {
    const v = (client.current as unknown as Record<string | symbol, unknown>)[prop];
    return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(client.current) : v;
  },
});
const engine = new SyncEngine(db, proxy, { realtime: false, timers: false, pushDelayMs: 60_000, pullDelayMs: 60_000 });
const settle = () => new Promise((r) => setTimeout(r, 20));

async function seed() {
  const r = await repo.createRestaurant({ name: 'Pho 43', phone: '(480) 555-0123', menuUrl: 'pho43.example.com/menu', cuisine: 'Vietnamese' });
  const o = await repo.createOrder({ restaurantId: r.id, items: 'Pho tai, spring rolls', orderedAt: '2026-11-20T18:30', rating: 5, total: 31.5, method: 'Phone' });
  await settle();
  return { r, o };
}

beforeEach(async () => {
  server = new FakeSupabase();
  client.current = server;
  await engine.start('u1');
});

afterEach(async () => {
  await engine.stop();
});

describe('sync engine', () => {
  it('pushes restaurants before their orders', async () => {
    const { r, o } = await seed();
    await engine.syncNow();
    expect(await db.outbox.count()).toBe(0);
    expect(server.table('food_restaurants').get(r.id)).toMatchObject({ name: 'Pho 43', menu_url: 'https://pho43.example.com/menu', favorite: false });
    expect(server.table('food_orders').get(o.id)).toMatchObject({ restaurant_id: r.id, rating: 5, total: 31.5, ordered_at: '2026-11-20T18:30' });
    expect(engine.getStatus()).toMatchObject({ state: 'idle', pending: 0, rejected: 0 });
  });

  it('deleting a restaurant removes its orders everywhere', async () => {
    const { r } = await seed();
    await engine.syncNow();
    await repo.deleteRestaurant(r.id);
    await settle();
    await engine.syncNow();
    expect(server.rows('food_restaurants')).toHaveLength(0);
    expect(server.rows('food_orders')).toHaveLength(0);
    expect(engine.getStatus().rejected).toBe(0);
  });

  it('pulls ratings changed on another device, as numbers', async () => {
    const { o } = await seed();
    await engine.syncNow();
    server.table('food_orders').get(o.id)!.rating = 3;
    server.table('food_orders').get(o.id)!.total = '12.00';
    await engine.syncNow();
    expect((await db.orders.get(o.id))?.rating).toBe(3);
    expect((await db.orders.get(o.id))?.total).toBe(12);
    await settle();
    expect(await db.outbox.count()).toBe(0);
  });

  it('keeps offline changes until they reach the server', async () => {
    const { o } = await seed();
    await engine.syncNow();
    server.offline = true;
    await repo.setRating(o.id, 2);
    await settle();
    await engine.syncNow();
    expect(engine.getStatus()).toMatchObject({ state: 'offline', pending: 1 });
    server.offline = false;
    await engine.syncNow();
    expect(server.table('food_orders').get(o.id)?.rating).toBe(2);
  });

  it('uploads photos to the food bucket and restores them on a fresh device', async () => {
    const photo = 'data:image/jpeg;base64,' + btoa('fake-jpeg-bytes');
    const r = await repo.createRestaurant({ name: 'Taco spot', photo });
    await settle();
    await engine.syncNow();
    expect(server.table('food_restaurants').get(r.id)?.photo).toMatch(/^u1\/[0-9a-f]{64}\.jpg$/);
    await engine.stop();
    await engine.silently(async () => {
      await db.restaurants.clear();
    });
    await db.photoCache.clear();
    await engine.start('u1');
    expect((await db.restaurants.get(r.id))?.photo).toBe(photo);
  });

  it('does not record changes while signed out', async () => {
    await engine.stop();
    await repo.createRestaurant({ name: 'Local only' });
    await settle();
    expect(await db.outbox.count()).toBe(0);
  });
});
