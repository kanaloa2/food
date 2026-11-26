import { db } from '../db';
import type { Order, Restaurant } from '../types';
import { resizeImage } from '../lib/photo';
import { safeUrl } from '../lib/format';
import { describeTables, dvGet, dvGetAll, dvGetBlob, FORMATTED, type ColumnSummary, type DvDeps, type TableInfo } from './api';
import type { DataverseConfig } from './config';

/*
 * Import restaurants and pickup orders from Dataverse.
 *
 * The importer doesn't assume a fixed schema. It finds a restaurants table and an orders
 * table by name, matches their columns to Pickup's fields by name and type, and lets you
 * change any of those choices before importing:
 *
 *   Restaurant table  → Restaurant (name, phone, menu link, website, address, cuisine, notes, favorite, image)
 *   Order table       → Order (restaurant lookup, items, date, rating, total, method, notes, image)
 *
 * With no restaurants table, orders can name their restaurant in a text column instead, and a
 * restaurant is created for each name.
 */

type Json = Record<string, unknown>;

export const RESTAURANT_FIELDS = ['name', 'phone', 'phoneExt', 'menuUrl', 'website', 'address', 'cuisine', 'description', 'favorite'] as const;
export type RestaurantField = (typeof RESTAURANT_FIELDS)[number];
export const ORDER_FIELDS = ['restaurant', 'restaurantName', 'items', 'orderedAt', 'rating', 'total', 'method', 'description'] as const;
export type OrderField = (typeof ORDER_FIELDS)[number];

export const FIELD_LABELS: Record<RestaurantField | OrderField, string> = {
  name: 'Name',
  phone: 'Phone',
  phoneExt: 'Phone extension',
  menuUrl: 'Menu link',
  website: 'Website',
  address: 'Address',
  cuisine: 'Cuisine',
  description: 'Notes',
  favorite: 'Favorite',
  restaurant: 'Restaurant (lookup)',
  restaurantName: 'Restaurant name (text)',
  items: 'What was ordered',
  orderedAt: 'Order date',
  rating: 'Rating',
  total: 'Total',
  method: 'Ordered by',
};

/** Which tables and columns to read. Column values are Dataverse logical names; '' = not imported. */
export interface Mapping {
  restaurantTable: string;
  orderTable: string;
  restaurant: Partial<Record<RestaurantField, string>>;
  order: Partial<Record<OrderField, string>>;
}

export const EMPTY_MAPPING: Mapping = { restaurantTable: '', orderTable: '', restaurant: {}, order: {} };

/** An image column on a table, as found in Dataverse metadata. */
export interface ImageColumn {
  column: string;
  /** Whether full-size images are stored (otherwise only the standard 144px version exists). */
  full: boolean;
}

export interface TableMeta {
  logicalName: string;
  displayName: string;
  entitySet: string;
  primaryId: string;
  primaryName: string;
  columns: ColumnSummary[];
  image: ImageColumn | null;
}

// ---------- reading metadata ----------

async function imageColumn(c: DataverseConfig, table: string, deps: DvDeps): Promise<ImageColumn | null> {
  try {
    const res = await dvGet<{ value: Json[] }>(
      c,
      `EntityDefinitions(LogicalName='${table}')/Attributes/Microsoft.Dynamics.CRM.ImageAttributeMetadata?$select=LogicalName,CanStoreFullImage,IsPrimaryImage`,
      deps,
    );
    const cols = res.value ?? [];
    const pick = cols.find((a) => a.IsPrimaryImage === true) ?? cols[0];
    return pick ? { column: String(pick.LogicalName), full: pick.CanStoreFullImage === true } : null;
  } catch {
    return null;
  }
}

/** Columns, primary id/name and image column of one table. */
export async function loadTableMeta(c: DataverseConfig, t: TableInfo, deps: DvDeps = {}): Promise<TableMeta> {
  const [summary] = await describeTables(c, [t], deps);
  if (summary.error) throw new Error(`Couldn’t read ${t.displayName}: ${summary.error}`);
  return {
    logicalName: t.logicalName,
    displayName: t.displayName,
    entitySet: t.entitySet,
    primaryId: summary.primaryId,
    primaryName: summary.primaryName,
    // Image columns are read separately; their helper columns aren't useful here.
    columns: summary.columns.filter((col) => col.type !== 'Virtual' && col.type !== 'Uniqueidentifier'),
    image: await imageColumn(c, t.logicalName, deps),
  };
}

// ---------- guessing the mapping ----------

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
/** Logical name without its publisher prefix: cr282_food_restaurant → foodrestaurant. */
const bare = (logical: string) => squash(logical.includes('_') ? logical.slice(logical.indexOf('_') + 1) : logical);

/** Picks the most likely restaurants and orders tables (by display or logical name). */
export function guessTables(tables: TableInfo[]): { restaurantTable: string; orderTable: string } {
  const score = (t: TableInfo, words: RegExp[]) => {
    const names = [squash(t.displayName), bare(t.logicalName)];
    for (let i = 0; i < words.length; i++) if (names.some((n) => words[i].test(n))) return words.length - i;
    return 0;
  };
  const best = (words: RegExp[], not?: string) =>
    tables
      .filter((t) => t.logicalName !== not)
      .map((t) => ({ t, s: score(t, words) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s || a.t.displayName.length - b.t.displayName.length)[0]?.t.logicalName ?? '';
  const orderTable = best([/order/, /pickup/, /meal/, /purchase/]);
  const restaurantTable = best([/restaurant/, /eatery|diner|cafe/, /vendor|store|shop|place|spot/], orderTable);
  return { restaurantTable, orderTable };
}

const TEXT = ['String', 'Memo'];
const NUMBER = ['Integer', 'Decimal', 'Double', 'Money', 'BigInt'];
const CHOICE = ['Picklist', 'State', 'Status'];
const LOOKUP = ['Lookup', 'Customer', 'Owner'];

interface Rule {
  words: RegExp;
  types: string[];
  avoid?: RegExp;
}

/** Words for an extension or menu option column. */
const EXT = /ext|extension|option|opt\b|press|dial/;

const RESTAURANT_RULES: Record<Exclude<RestaurantField, 'name'>, Rule> = {
  phone: { words: /phone|tel|mobile|cell|number/, types: TEXT, avoid: EXT },
  phoneExt: { words: EXT, types: [...TEXT, ...NUMBER, ...CHOICE] },
  menuUrl: { words: /menu/, types: TEXT },
  website: { words: /website|web|url|site|link|homepage/, types: TEXT, avoid: /menu/ },
  address: { words: /address|street|location|city/, types: TEXT },
  cuisine: { words: /cuisine|category|type|style|genre|food/, types: [...TEXT, ...CHOICE] },
  description: { words: /note|description|comment|detail|about/, types: TEXT },
  favorite: { words: /fav/, types: ['Boolean'] },
};

const ORDER_RULES: Record<Exclude<OrderField, 'restaurant'>, Rule> = {
  restaurantName: { words: /restaurant|place|vendor|store|shop|eatery/, types: TEXT },
  orderedAt: { words: /orderdate|date|ordered|pickup|when|time|day/, types: ['DateTime'], avoid: /createdon|modifiedon/ },
  items: { words: /item|dish|food|meal|what|order|menu/, types: TEXT, avoid: /note|comment|review/ },
  rating: { words: /rating|star|score|grade/, types: [...NUMBER, ...CHOICE] },
  total: { words: /total|price|cost|amount|paid|spent|bill/, types: NUMBER },
  method: { words: /method|how|channel|via|source|orderedby|type/, types: [...TEXT, ...CHOICE] },
  description: { words: /note|comment|description|review|feedback/, types: TEXT },
};

function pick(cols: ColumnSummary[], rule: Rule, used: Set<string>): string {
  const hit = cols.find((col) => {
    if (used.has(col.name) || !rule.types.includes(col.type)) return false;
    const n = squash(col.label) + ' ' + bare(col.name);
    return rule.words.test(n) && !(rule.avoid && rule.avoid.test(n));
  });
  if (hit) used.add(hit.name);
  return hit?.name ?? '';
}

/** Matches columns to Pickup fields by name and type. */
export function guessColumns(rest: TableMeta | null, order: TableMeta | null): Pick<Mapping, 'restaurant' | 'order'> {
  const restaurant: Mapping['restaurant'] = {};
  if (rest) {
    const used = new Set<string>([rest.primaryName]);
    restaurant.name = rest.primaryName;
    // Menu before website, so a "Menu URL" column isn't taken as the website.
    for (const f of ['menuUrl', 'phone', 'phoneExt', 'website', 'address', 'cuisine', 'description', 'favorite'] as const) {
      restaurant[f] = pick(rest.columns, RESTAURANT_RULES[f], used);
    }
  }
  const out: Mapping['order'] = {};
  if (order) {
    const used = new Set<string>();
    out.restaurant = rest ? (order.columns.find((col) => LOOKUP.includes(col.type) && col.targets?.includes(rest.logicalName))?.name ?? '') : '';
    if (out.restaurant) used.add(out.restaurant);
    out.restaurantName = out.restaurant ? '' : pick(order.columns, ORDER_RULES.restaurantName, used);
    out.orderedAt = pick(order.columns, ORDER_RULES.orderedAt, used) || (order.columns.some((c) => c.name === 'createdon') ? 'createdon' : '');
    for (const f of ['rating', 'total', 'description', 'method'] as const) out[f] = pick(order.columns, ORDER_RULES[f], used);
    // What was ordered: a matching text column, else the table's primary name column.
    out.items = pick(order.columns, ORDER_RULES.items, used) || (used.has(order.primaryName) ? '' : order.primaryName);
  }
  return { restaurant, order: out };
}

/**
 * Saved column choices from before Pickup had a Phone extension field could have the extension
 * column picked as the phone. Hand that column to the extension and let the guess pick the phone.
 */
export function upgradeSavedRestaurant(saved: Mapping['restaurant'], guessed: Mapping['restaurant']): Mapping['restaurant'] {
  if ('phoneExt' in saved || !saved.phone || !EXT.test(saved.phone.toLowerCase())) return saved;
  return { ...saved, phone: guessed.phone ?? '', phoneExt: saved.phone };
}

/** Keeps only columns that still exist (a saved mapping may refer to deleted columns). */
export function cleanMapping(m: Mapping, rest: TableMeta | null, order: TableMeta | null): Mapping {
  const keep = <K extends string>(cols: Partial<Record<K, string>>, meta: TableMeta | null) =>
    Object.fromEntries(Object.entries(cols).filter(([, v]) => !v || meta?.columns.some((c) => c.name === v))) as Partial<Record<K, string>>;
  return { ...m, restaurant: keep(m.restaurant, rest), order: keep(m.order, order) };
}

// ---------- reading rows ----------

/** The Web API property for a column (lookups are exposed as _name_value). */
export function propFor(meta: TableMeta, column: string): string {
  const col = meta.columns.find((c) => c.name === column);
  return col && LOOKUP.includes(col.type) ? `_${column}_value` : column;
}

export interface Source {
  restaurants: Json[];
  orders: Json[];
}

async function readTable(c: DataverseConfig, meta: TableMeta, columns: string[], deps: DvDeps): Promise<Json[]> {
  const props = new Set([meta.primaryId, ...columns.filter(Boolean).map((col) => propFor(meta, col))]);
  if (meta.image) props.add(`${meta.image.column}id`);
  const hasState = meta.columns.some((col) => col.name === 'statecode');
  return dvGetAll(c, `${meta.entitySet}?$select=${[...props].join(',')}${hasState ? '&$filter=statecode eq 0' : ''}`, deps);
}

export async function fetchSource(
  c: DataverseConfig,
  m: Mapping,
  metas: { restaurant: TableMeta | null; order: TableMeta | null },
  deps: DvDeps = {},
  onProgress?: (msg: string) => void,
): Promise<Source> {
  const say = onProgress ?? (() => {});
  let restaurants: Json[] = [];
  let orders: Json[] = [];
  if (metas.restaurant) {
    say('Reading restaurants…');
    restaurants = await readTable(c, metas.restaurant, Object.values(m.restaurant) as string[], deps);
  }
  if (metas.order) {
    say('Reading orders…');
    orders = await readTable(c, metas.order, Object.values(m.order) as string[], deps);
  }
  return { restaurants, orders };
}

// ---------- converting values ----------

/** A stable UUID from text, so re-importing updates records instead of duplicating them. */
export async function stableId(text: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  h[6] = (h[6] & 0x0f) | 0x50; // version 5-style
  h[8] = (h[8] & 0x3f) | 0x80; // RFC 4122 variant
  const hex = [...h.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Dataverse date/time → local "YYYY-MM-DDTHH:mm" (UTC values are shown in this device's time zone). */
export function toLocalDateTime(v: unknown): string | null {
  if (typeof v !== 'string' || !v) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return `${v}T12:00`; // date-only column: midday, so it never shifts a day
  if (/(Z|[+-]\d{2}:\d{2})$/.test(v)) {
    const d = new Date(v);
    if (isNaN(d.getTime())) return null;
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v) ? v.slice(0, 16) : null;
}

/** Display text of a value: the formatted value for choices and lookups, else the raw value. */
export function textOf(row: Json, prop: string): string {
  const f = row[prop + FORMATTED];
  const v = typeof f === 'string' && f ? f : row[prop];
  if (v === null || v === undefined) return '';
  return String(v).trim();
}

export function numberOf(row: Json, prop: string): number | null {
  const v = row[prop];
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() && Number.isFinite(Number(v))) return Number(v);
  return null;
}

/**
 * Any rating → 1–5 stars. Choice columns use the number in their label ("4 stars") or their
 * value; 0–10 and 0–100 scales are scaled down. 0 or nothing = not rated.
 */
export function toStars(row: Json, prop: string, type: string): number | null {
  let v: number | null = null;
  if (CHOICE.includes(type)) {
    const label = row[prop + FORMATTED];
    const m = typeof label === 'string' ? /(\d+(\.\d+)?)/.exec(label) : null;
    v = m ? Number(m[1]) : numberOf(row, prop);
    if (!m && v !== null && (label === undefined || /★/.test(String(label)))) v = typeof label === 'string' ? (label.match(/★/g)?.length ?? v) : v;
  } else {
    v = numberOf(row, prop);
  }
  if (v === null || v <= 0) return null;
  if (v > 10) v = v / 20;
  else if (v > 5) v = v / 2;
  return Math.min(5, Math.max(1, Math.round(v)));
}

function boolOf(row: Json, prop: string): boolean {
  const v = row[prop];
  return v === true || v === 1 || (typeof v === 'string' && /^(true|yes|1)$/i.test(v));
}

// ---------- planning ----------

export interface PhotoJob {
  table: 'restaurants' | 'orders';
  id: string;
  /** Dataverse record, e.g. "cr282_restaurants(<guid>)". */
  record: string;
  image: ImageColumn;
}

export interface Plan {
  restaurants: Restaurant[];
  orders: Order[];
  photos: PhotoJob[];
  /** Fields that will be imported, per table (for the preview). */
  fields: { restaurant: RestaurantField[]; order: OrderField[] };
  warnings: string[];
}

export async function buildPlan(src: Source, m: Mapping, metas: { restaurant: TableMeta | null; order: TableMeta | null }): Promise<Plan> {
  const now = Date.now();
  const warnings: string[] = [];
  const photos: PhotoJob[] = [];
  const restaurants: Restaurant[] = [];
  const byDvId = new Map<string, string>();
  const byName = new Map<string, string>();
  const rm = metas.restaurant;
  const om = metas.order;

  const restCol = (f: RestaurantField) => (rm && m.restaurant[f] ? propFor(rm, m.restaurant[f]!) : '');
  const typeOf = (meta: TableMeta | null, col?: string) => meta?.columns.find((c) => c.name === col)?.type ?? '';

  let badLinks = 0;
  if (rm) {
    for (const row of src.restaurants) {
      const dvId = String(row[rm.primaryId]);
      const get = (f: RestaurantField) => (restCol(f) ? textOf(row, restCol(f)) : '');
      const name = get('name');
      if (!name) {
        warnings.push(`Skipped a restaurant with no name (${dvId}).`);
        continue;
      }
      const menuUrl = safeUrl(get('menuUrl'));
      const website = safeUrl(get('website'));
      if ((get('menuUrl') && !menuUrl) || (get('website') && !website)) badLinks++;
      const id = await stableId(`dv-restaurant|${dvId}`);
      byDvId.set(dvId, id);
      byName.set(name.toLowerCase(), id);
      restaurants.push({
        id,
        name,
        phone: get('phone'),
        phoneExt: get('phoneExt'),
        menuUrl,
        website,
        address: get('address'),
        cuisine: get('cuisine'),
        description: get('description'),
        favorite: restCol('favorite') ? boolOf(row, restCol('favorite')) : false,
        createdAt: now,
        updatedAt: now,
      });
      if (rm.image && row[`${rm.image.column}id`]) photos.push({ table: 'restaurants', id, record: `${rm.entitySet}(${dvId})`, image: rm.image });
    }
  }
  if (badLinks) warnings.push(`${badLinks} restaurant link${badLinks === 1 ? '' : 's'} weren’t web addresses and were left out.`);

  const orders: Order[] = [];
  let noRestaurant = 0;
  let noDate = 0;
  if (om) {
    const col = (f: OrderField) => (m.order[f] ? propFor(om, m.order[f]!) : '');
    for (const row of src.orders) {
      const dvId = String(row[om.primaryId]);
      let restaurantId: string | undefined;
      if (col('restaurant')) restaurantId = byDvId.get(textOf({ v: row[col('restaurant')] }, 'v'));
      if (!restaurantId && col('restaurantName')) {
        const name = textOf(row, col('restaurantName'));
        if (name) {
          restaurantId = byName.get(name.toLowerCase());
          if (!restaurantId) {
            restaurantId = await stableId(`dv-restaurant-name|${name.toLowerCase()}`);
            byName.set(name.toLowerCase(), restaurantId);
            restaurants.push({ id: restaurantId, name, phone: '', menuUrl: '', website: '', address: '', cuisine: '', description: '', favorite: false, createdAt: now, updatedAt: now });
          }
        }
      }
      // A lookup to a restaurant that's inactive or deleted: fall back to its display name.
      if (!restaurantId && col('restaurant')) {
        const name = textOf(row, col('restaurant'));
        const known = name ? byName.get(name.toLowerCase()) : undefined;
        if (known) restaurantId = known;
      }
      if (!restaurantId) {
        noRestaurant++;
        continue;
      }
      let orderedAt = col('orderedAt') ? toLocalDateTime(row[col('orderedAt')]) : null;
      if (!orderedAt) {
        noDate++;
        orderedAt = toLocalDateTime(row.createdon) ?? toLocalDateTime(new Date().toISOString())!;
      }
      const total = col('total') ? numberOf(row, col('total')) : null;
      const id = await stableId(`dv-order|${dvId}`);
      orders.push({
        id,
        restaurantId,
        items: col('items') ? textOf(row, col('items')) : '',
        orderedAt,
        rating: col('rating') ? toStars(row, col('rating'), typeOf(om, m.order.rating)) : null,
        total: total !== null && total >= 0 ? Math.round(total * 100) / 100 : null,
        method: col('method') ? textOf(row, col('method')) : '',
        description: col('description') ? textOf(row, col('description')) : '',
        createdAt: now,
        updatedAt: now,
      });
      if (om.image && row[`${om.image.column}id`]) photos.push({ table: 'orders', id, record: `${om.entitySet}(${dvId})`, image: om.image });
    }
  }
  if (noRestaurant) warnings.push(`${noRestaurant} order${noRestaurant === 1 ? '' : 's'} had no restaurant Pickup could match and will be skipped.`);
  if (noDate) warnings.push(`${noDate} order${noDate === 1 ? '' : 's'} had no order date, so the date the record was created is used.`);

  return {
    restaurants,
    orders,
    photos,
    fields: {
      restaurant: RESTAURANT_FIELDS.filter((f) => rm && m.restaurant[f]),
      order: ORDER_FIELDS.filter((f) => om && m.order[f]),
    },
    warnings,
  };
}

// ---------- applying ----------

export interface ApplyResult {
  restaurants: number;
  orders: number;
  /** Restaurants matched by name to ones already in Pickup. */
  merged: number;
  photos: number;
  photoFailures: number;
  firstPhotoError?: string;
}

/** Downloads one record's image: full size if stored, then the standard image, then the inline copy. */
export async function downloadImage(c: DataverseConfig, job: PhotoJob, deps?: DvDeps): Promise<Blob | null> {
  const { record, image } = job;
  let lastError: unknown = null;
  const attempts = [...(image.full ? [`${record}/${image.column}/$value?size=full`] : []), `${record}/${image.column}/$value`];
  for (const path of attempts) {
    try {
      const blob = await dvGetBlob(c, path, deps);
      if (blob) return blob;
    } catch (e) {
      lastError = e;
    }
  }
  try {
    const row = await dvGet<Json>(c, `${record}?$select=${image.column}`, deps);
    const b64 = row[image.column];
    if (typeof b64 === 'string' && b64) {
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new Blob([bytes], { type: 'image/jpeg' });
    }
  } catch (e) {
    lastError = e;
  }
  if (lastError) throw lastError;
  return null;
}

/** Imported text wins when it has a value; otherwise what's already in Pickup stays. */
const prefer = (imported: string, old: string | undefined) => imported || old || '';

/**
 * Writes the plan into Pickup (and, through sync, to the account). Re-importing updates the
 * same records. A restaurant you already added by hand with the same name is updated rather
 * than duplicated. Anything Dataverse leaves empty keeps the value already in Pickup.
 */
export async function applyPlan(
  c: DataverseConfig,
  plan: Plan,
  opts: { includePhotos: boolean; deps?: DvDeps; onProgress?: (msg: string) => void; resize?: (b: Blob) => Promise<string> },
): Promise<ApplyResult> {
  const say = opts.onProgress ?? (() => {});
  const resize = opts.resize ?? ((b: Blob) => resizeImage(b));
  const photoFor = new Map<string, string>();
  let photos = 0;
  let photoFailures = 0;
  let firstPhotoError: string | undefined;

  if (opts.includePhotos && plan.photos.length) {
    let done = 0;
    const queue = [...plan.photos];
    const worker = async () => {
      for (let job = queue.shift(); job; job = queue.shift()) {
        try {
          const blob = await downloadImage(c, job, opts.deps);
          if (blob) {
            photoFor.set(job.id, await resize(blob));
            photos++;
          }
        } catch (e) {
          photoFailures++;
          firstPhotoError ??= (e as Error).message;
        }
        say(`Downloading photos… ${++done} of ${plan.photos.length}`);
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
  }

  say('Saving…');
  let merged = 0;
  await db.transaction('rw', [db.restaurants, db.orders], async () => {
    const existing = await db.restaurants.toArray();
    const byId = new Map(existing.map((r) => [r.id, r]));
    const byName = new Map(existing.map((r) => [r.name.trim().toLowerCase(), r]));
    const remap = new Map<string, string>();
    const restaurants: Restaurant[] = plan.restaurants.map((r) => {
      let old = byId.get(r.id);
      if (!old) {
        old = byName.get(r.name.toLowerCase());
        if (old) {
          remap.set(r.id, old.id);
          merged++;
        }
      }
      const photo = photoFor.get(r.id) ?? old?.photo;
      const out: Restaurant = {
        id: old?.id ?? r.id,
        name: r.name,
        // Drop an old phone value that was really the extension (from an earlier import).
        phone: prefer(r.phone, old?.phone && old.phone === r.phoneExt ? '' : old?.phone),
        phoneExt: prefer(r.phoneExt ?? '', old?.phoneExt),
        menuUrl: prefer(r.menuUrl, old?.menuUrl),
        website: prefer(r.website, old?.website),
        address: prefer(r.address, old?.address),
        cuisine: prefer(r.cuisine, old?.cuisine),
        description: prefer(r.description, old?.description),
        favorite: plan.fields.restaurant.includes('favorite') ? r.favorite : (old?.favorite ?? false),
        createdAt: old?.createdAt ?? r.createdAt,
        updatedAt: r.updatedAt,
      };
      if (photo) out.photo = photo;
      return out;
    });
    await db.restaurants.bulkPut(restaurants);

    const oldOrders = await db.orders.bulkGet(plan.orders.map((o) => o.id));
    const orders: Order[] = plan.orders.map((o, i) => {
      const old = oldOrders[i];
      const photo = photoFor.get(o.id) ?? old?.photo;
      const out: Order = {
        ...o,
        restaurantId: remap.get(o.restaurantId) ?? o.restaurantId,
        items: prefer(o.items, old?.items),
        method: prefer(o.method, old?.method),
        description: prefer(o.description, old?.description),
        rating: o.rating ?? old?.rating ?? null,
        total: o.total ?? old?.total ?? null,
        createdAt: old?.createdAt ?? o.createdAt,
      };
      if (photo) out.photo = photo;
      return out;
    });
    await db.orders.bulkPut(orders);
  });

  return { restaurants: plan.restaurants.length, orders: plan.orders.length, merged, photos, photoFailures, firstPhotoError };
}
