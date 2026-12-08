import { describe, expect, it } from 'vitest';
import { formatRating, mapsHref, normalizeUrl, safeUrl, telHref } from './format';
import * as repo from './repo';
import { db } from '../db';
import { filterRestaurants, statsByRestaurant } from './stats';
import { fromRemote, toRemote } from '../sync/mapping';

describe('format', () => {
  it('makes call links from typed phone numbers', () => {
    expect(telHref('(480) 555-0123')).toBe('tel:4805550123');
    expect(telHref('+1 480.555.0123')).toBe('tel:+14805550123');
    expect(telHref('')).toBeNull();
    expect(telHref('n/a')).toBeNull();
    expect(telHref('(480) 555-0123', 'Opt 1')).toBe('tel:4805550123,1');
    expect(telHref('480-555-0123', '')).toBe('tel:4805550123');
  });
  it('only accepts web links', () => {
    expect(normalizeUrl('pho43.com/menu')).toBe('https://pho43.com/menu');
    expect(() => normalizeUrl('javascript:alert(1)')).toThrow();
    expect(safeUrl('localhost')).toBe('');
    expect(normalizeUrl('')).toBe('');
  });
  it('formats ratings and directions', () => {
    expect(formatRating(4)).toBe('4');
    expect(formatRating(4.25)).toBe('4.3');
    expect(mapsHref('1 Main St')).toContain('query=1%20Main%20St');
    expect(mapsHref(' ')).toBeNull();
  });
});

describe('repo', () => {
  it('validates restaurants and orders', async () => {
    await expect(repo.createRestaurant({ name: ' ' })).rejects.toThrow('name');
    await expect(repo.createRestaurant({ name: 'X', menuUrl: 'ftp://x.com' })).rejects.toThrow();
    const r = await repo.createRestaurant({ name: 'X' });
    await expect(repo.createOrder({ restaurantId: r.id, rating: 6 })).rejects.toThrow('1 to 5');
    await expect(repo.createOrder({ restaurantId: 'nope' })).rejects.toThrow('restaurant');
    const o = await repo.createOrder({ restaurantId: r.id, total: repo.parseMoney('$24.50') });
    expect(o.total).toBe(24.5);
    expect(o.orderedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  });
  it('parses money', () => {
    expect(repo.parseMoney('')).toBeNull();
    expect(repo.parseMoney('1,234.5')).toBe(1234.5);
    expect(repo.parseMoney('12,50')).toBe(12.5);
    expect(() => repo.parseMoney('-3')).toThrow();
  });
  it('starts a reorder from the last order, unrated', async () => {
    const r = await repo.createRestaurant({ name: 'X' });
    const o = await repo.createOrder({ restaurantId: r.id, items: 'Burrito', rating: 4, method: 'App' });
    expect(repo.reorderDraft(o)).toMatchObject({ restaurantId: r.id, items: 'Burrito', method: 'App', rating: null, description: o.description });
    await repo.deleteRestaurant(r.id);
    expect(await db.orders.count()).toBe(0);
  });
});

describe('stats', () => {
  it('averages ratings and sorts restaurants', async () => {
    const a = await repo.createRestaurant({ name: 'Alpha', cuisine: 'Thai' });
    const b = await repo.createRestaurant({ name: 'Bravo', cuisine: 'Pizza', favorite: true });
    await repo.createOrder({ restaurantId: a.id, rating: 3, orderedAt: '2026-01-01T12:00', items: 'Pad thai' });
    await repo.createOrder({ restaurantId: a.id, rating: 5, orderedAt: '2026-02-01T12:00', items: 'Curry' });
    await repo.createOrder({ restaurantId: b.id, rating: 5, orderedAt: '2026-03-01T12:00' });
    const orders = await db.orders.toArray();
    const stats = statsByRestaurant(orders);
    expect(stats.get(a.id)).toMatchObject({ orders: 2, rated: 2, avgRating: 4, lastOrderedAt: '2026-02-01T12:00' });
    expect(stats.get(a.id)?.best?.items).toBe('Curry');
    const list = await db.restaurants.toArray();
    expect(filterRestaurants(list, stats, { query: '', cuisine: '', favoritesOnly: false, sort: 'recent' }).map((r) => r.name)).toEqual(['Bravo', 'Alpha']);
    expect(filterRestaurants(list, stats, { query: 'thai', cuisine: '', favoritesOnly: false, sort: 'name' }).map((r) => r.name)).toEqual(['Alpha']);
    expect(filterRestaurants(list, stats, { query: '', cuisine: '', favoritesOnly: true, sort: 'name' }).map((r) => r.name)).toEqual(['Bravo']);
  });
});

describe('mapping', () => {
  it('round-trips an order', () => {
    const remote = toRemote('orders', { id: 'o', restaurantId: 'r', items: 'x', orderedAt: '2026-01-01T12:00', rating: null, total: 9.5, method: '', description: '', createdAt: 1, updatedAt: 2 });
    expect(remote).toMatchObject({ restaurant_id: 'r', ordered_at: '2026-01-01T12:00', rating: null, total: 9.5 });
    expect(fromRemote('orders', { ...remote, total: '9.50', rating: null })).toMatchObject({ restaurantId: 'r', total: 9.5, rating: null });
  });
});
