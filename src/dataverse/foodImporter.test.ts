import { describe, expect, it } from 'vitest';
import { db } from '../db';
import * as repo from '../lib/repo';
import { applyPlan, buildPlan, guessColumns, guessTables, stableId, toLocalDateTime, toStars, upgradeSavedRestaurant, type Mapping, type TableMeta } from './foodImporter';
import { FORMATTED } from './api';
import type { TableInfo } from './api';

const cfg = { envUrl: 'https://org.crm.dynamics.com', clientId: 'x', tenantId: 'y' };

const tables: TableInfo[] = [
  { logicalName: 'cr1_trip', displayName: 'Trip', entitySet: 'cr1_trips', isCustom: true },
  { logicalName: 'cr1_restaurant', displayName: 'Restaurant', entitySet: 'cr1_restaurants', isCustom: true },
  { logicalName: 'cr1_foodorder', displayName: 'Food Order', entitySet: 'cr1_foodorders', isCustom: true },
];

const rest: TableMeta = {
  logicalName: 'cr1_restaurant',
  displayName: 'Restaurant',
  entitySet: 'cr1_restaurants',
  primaryId: 'cr1_restaurantid',
  primaryName: 'cr1_name',
  image: { column: 'cr1_logo', full: true },
  columns: [
    { name: 'cr1_name', label: 'Name', type: 'String' },
    { name: 'cr1_phoneext', label: 'Phone Ext', type: 'String' },
    { name: 'cr1_phonenumber', label: 'Phone Number', type: 'String' },
    { name: 'cr1_menuurl', label: 'Menu URL', type: 'String' },
    { name: 'cr1_website', label: 'Website', type: 'String' },
    { name: 'cr1_address', label: 'Address', type: 'Memo' },
    { name: 'cr1_cuisine', label: 'Cuisine', type: 'Picklist' },
    { name: 'cr1_favorite', label: 'Favorite', type: 'Boolean' },
    { name: 'statecode', label: 'Status', type: 'State' },
  ],
};

const order: TableMeta = {
  logicalName: 'cr1_foodorder',
  displayName: 'Food Order',
  entitySet: 'cr1_foodorders',
  primaryId: 'cr1_foodorderid',
  primaryName: 'cr1_name',
  image: { column: 'cr1_photo', full: false },
  columns: [
    { name: 'cr1_name', label: 'Name', type: 'String' },
    { name: 'cr1_restaurant', label: 'Restaurant', type: 'Lookup', targets: ['cr1_restaurant'] },
    { name: 'cr1_orderdate', label: 'Order Date', type: 'DateTime' },
    { name: 'cr1_items', label: 'Items', type: 'Memo' },
    { name: 'cr1_rating', label: 'Rating', type: 'Picklist' },
    { name: 'cr1_total', label: 'Total', type: 'Money' },
    { name: 'cr1_notes', label: 'Notes', type: 'Memo' },
    { name: 'createdon', label: 'Created On', type: 'DateTime' },
  ],
};

const G1 = '11111111-1111-1111-1111-111111111111';
const G2 = '22222222-2222-2222-2222-222222222222';

describe('Dataverse import', () => {
  it('finds the restaurant and order tables and matches columns', () => {
    expect(guessTables(tables)).toEqual({ restaurantTable: 'cr1_restaurant', orderTable: 'cr1_foodorder' });
    const g = guessColumns(rest, order);
    expect(g.restaurant).toMatchObject({
      name: 'cr1_name',
      phone: 'cr1_phonenumber',
      phoneExt: 'cr1_phoneext',
      menuUrl: 'cr1_menuurl',
      website: 'cr1_website',
      address: 'cr1_address',
      cuisine: 'cr1_cuisine',
      favorite: 'cr1_favorite',
    });
    expect(g.order).toMatchObject({
      restaurant: 'cr1_restaurant',
      restaurantName: '',
      orderedAt: 'cr1_orderdate',
      items: 'cr1_items',
      rating: 'cr1_rating',
      total: 'cr1_total',
      description: 'cr1_notes',
    });
  });

  it('converts dates and ratings', () => {
    expect(toLocalDateTime('2026-05-01')).toBe('2026-05-01T12:00');
    expect(toLocalDateTime('2026-05-01T18:30:00')).toBe('2026-05-01T18:30');
    expect(toLocalDateTime(null)).toBeNull();
    expect(toStars({ r: 4, ['r' + FORMATTED]: '4 stars' }, 'r', 'Picklist')).toBe(4);
    expect(toStars({ r: 100000003, ['r' + FORMATTED]: '★★★' }, 'r', 'Picklist')).toBe(3);
    expect(toStars({ r: 8 }, 'r', 'Integer')).toBe(4);
    expect(toStars({ r: 0 }, 'r', 'Integer')).toBeNull();
    expect(toStars({ r: 90 }, 'r', 'Decimal')).toBe(5);
  });

  it('plans, imports, merges by name and re-imports without duplicates', async () => {
    const existing = await repo.createRestaurant({ name: 'Pho 43', description: 'Ask for extra basil' });
    const m: Mapping = { restaurantTable: 'cr1_restaurant', orderTable: 'cr1_foodorder', ...guessColumns(rest, order) };
    const src = {
      restaurants: [
        {
          cr1_restaurantid: G1,
          cr1_name: 'Pho 43',
          cr1_phonenumber: '480-555-0123',
          cr1_phoneext: 'Opt 1',
          cr1_menuurl: 'pho43.example.com/menu',
          cr1_website: 'not a link',
          cr1_cuisine: 3,
          ['cr1_cuisine' + FORMATTED]: 'Vietnamese',
          cr1_favorite: true,
          cr1_logoid: 'img',
        },
        { cr1_restaurantid: G2, cr1_name: '' },
      ],
      orders: [
        {
          cr1_foodorderid: G2,
          _cr1_restaurant_value: G1,
          ['_cr1_restaurant_value' + FORMATTED]: 'Pho 43',
          cr1_orderdate: '2026-05-01T18:30:00',
          cr1_items: 'Pho tai',
          cr1_rating: 5,
          ['cr1_rating' + FORMATTED]: '5',
          cr1_total: 18.456,
          cr1_photoid: 'img',
        },
        { cr1_foodorderid: G1, _cr1_restaurant_value: null, cr1_items: 'Orphan' },
      ],
    };
    const plan = await buildPlan(src, m, { restaurant: rest, order });
    expect(plan.restaurants).toHaveLength(1);
    expect(plan.restaurants[0]).toMatchObject({ phone: '480-555-0123', phoneExt: 'Opt 1', menuUrl: 'https://pho43.example.com/menu', website: '', cuisine: 'Vietnamese', favorite: true });
    expect(plan.orders).toHaveLength(1);
    expect(plan.orders[0]).toMatchObject({ items: 'Pho tai', rating: 5, total: 18.46, orderedAt: '2026-05-01T18:30' });
    expect(plan.photos.map((p) => p.record)).toEqual([`cr1_restaurants(${G1})`, `cr1_foodorders(${G2})`]);
    expect(plan.warnings.join(' ')).toMatch(/no name/);
    expect(plan.warnings.join(' ')).toMatch(/1 order had no restaurant/);

    const fetcher = (async (url: string) =>
      url.includes('/cr1_logo/') || url.includes('/cr1_photo/')
        ? new Response(new Blob(['jpeg'], { type: 'image/jpeg' }), { status: 200 })
        : new Response('{}', { status: 404 })) as typeof fetch;
    const result = await applyPlan(cfg, plan, { includePhotos: true, deps: { fetcher, token: 't' }, resize: async () => 'data:image/jpeg;base64,eA==' });
    expect(result).toMatchObject({ restaurants: 1, orders: 1, merged: 1, photos: 2, photoFailures: 0 });

    const all = await db.restaurants.toArray();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ id: existing.id, phone: '480-555-0123', description: 'Ask for extra basil', photo: 'data:image/jpeg;base64,eA==' });
    const orders = await db.orders.toArray();
    expect(orders[0]).toMatchObject({ restaurantId: existing.id, id: await stableId(`dv-order|${G2}`) });

    // Importing again updates the same records.
    await applyPlan(cfg, plan, { includePhotos: false });
    expect(await db.restaurants.count()).toBe(1);
    expect(await db.orders.count()).toBe(1);
    expect((await db.orders.toArray())[0].photo).toBe('data:image/jpeg;base64,eA==');
  });

  it('creates restaurants from a text column when there is no restaurant table', async () => {
    const m: Mapping = { restaurantTable: '', orderTable: 'cr1_foodorder', restaurant: {}, order: { restaurantName: 'cr1_name', items: 'cr1_items' } };
    const plan = await buildPlan(
      { restaurants: [], orders: [{ cr1_foodorderid: G1, cr1_name: 'Taco Bus', cr1_items: 'Al pastor' }, { cr1_foodorderid: G2, cr1_name: 'taco bus', cr1_items: 'Carnitas' }] },
      m,
      { restaurant: null, order },
    );
    expect(plan.restaurants.map((r) => r.name)).toEqual(['Taco Bus']);
    expect(new Set(plan.orders.map((o) => o.restaurantId)).size).toBe(1);
    expect(plan.warnings.join(' ')).toMatch(/no order date/);
  });

  it('moves an extension column saved as the phone over to the extension', () => {
    expect(upgradeSavedRestaurant({ name: 'cr282_name', phone: 'cr282_phoneext' }, { phone: 'cr282_phone', phoneExt: 'cr282_phoneext' })).toEqual({
      name: 'cr282_name',
      phone: 'cr282_phone',
      phoneExt: 'cr282_phoneext',
    });
    const fine = { phone: 'cr282_phone', phoneExt: '' };
    expect(upgradeSavedRestaurant(fine, {})).toBe(fine);
  });
});
