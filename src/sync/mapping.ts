import type { TableName } from '../db';

/** Postgres table for each local table. */
export const REMOTE_TABLE: Record<TableName, string> = {
  restaurants: 'food_restaurants',
  orders: 'food_orders',
};

/** The fields that sync, per table (local camelCase names). Anything else stays local. */
export const COLUMNS: Record<TableName, readonly string[]> = {
  restaurants: ['id', 'name', 'cuisine', 'phone', 'phoneExt', 'menuUrl', 'website', 'address', 'description', 'photo', 'favorite', 'createdAt', 'updatedAt'],
  orders: ['id', 'restaurantId', 'items', 'orderedAt', 'rating', 'total', 'method', 'description', 'photo', 'createdAt', 'updatedAt'],
};

export const HAS_PHOTO: Record<TableName, boolean> = {
  restaurants: true,
  orders: true,
};

const toSnake = (k: string) => k.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase());
const toCamel = (k: string) => k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());

type Row = Record<string, unknown>;

/** Text columns that are NOT NULL on the server: missing locally = ''. */
const TEXT = new Set(['cuisine', 'phone', 'phoneExt', 'menuUrl', 'website', 'address', 'description', 'items', 'method']);
/** Nullable number columns. */
const NUMBER = new Set(['rating', 'total']);

/**
 * Local row → Postgres row. user_id is deliberately omitted: the database fills it
 * from the signed-in user (auth.uid()), and RLS rejects any attempt to set someone else's.
 */
export function toRemote(table: TableName, row: Row): Row {
  const out: Row = {};
  for (const k of COLUMNS[table]) {
    let v = row[k];
    if (v === undefined || v === null) v = TEXT.has(k) ? '' : k === 'favorite' ? false : null;
    out[toSnake(k)] = v;
  }
  return out;
}

/** Postgres row → local row. */
export function fromRemote(table: TableName, row: Row): Row {
  const out: Row = {};
  for (const k of COLUMNS[table]) {
    const v = row[toSnake(k)];
    if (v === null || v === undefined) {
      if (k === 'photo') continue; // absent photo = no property, as created locally
      out[k] = TEXT.has(k) ? '' : k === 'favorite' ? false : null;
    } else if (NUMBER.has(k)) {
      // numeric columns can arrive as strings; keep them numbers locally.
      const n = Number(v);
      out[k] = Number.isFinite(n) ? n : null;
    } else {
      out[k] = v;
    }
  }
  return out;
}

export { toSnake, toCamel };
