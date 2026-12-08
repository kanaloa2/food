import { editorToStored, htmlToText } from '../lib/richText';
import { useLiveQuery } from 'dexie-react-hooks';
import { EntityDialog, type FieldDef, type Values } from './EntityDialog';
import * as repo from '../lib/repo';
import { db } from '../db';
import { CUISINES, ORDER_METHODS, type Order, type Restaurant } from '../types';
import { nowLocal, telHref } from '../lib/format';

interface Base<T> {
  open: boolean;
  onClose: () => void;
  existing?: T;
  onSaved?: (id: string) => void;
}

export function RestaurantDialog({ open, onClose, existing, onSaved }: Base<Restaurant>) {
  const fields: FieldDef[] = [
    { key: 'name', label: 'Name', type: 'text', required: true, placeholder: 'Pho 43', autoFocus: !existing },
    { key: 'phone', label: 'Phone', type: 'tel', placeholder: '(480) 555-0123', hint: 'Used by the Call button to phone in an order.' },
    { key: 'phoneExt', label: 'Phone extension', type: 'text', placeholder: 'Opt 1', hint: 'What to press after it answers.' },
    { key: 'menuUrl', label: 'Menu link', type: 'url', placeholder: 'https://…/menu' },
    { key: 'cuisine', label: 'Cuisine', type: 'combo', options: CUISINES, placeholder: 'Or type your own' },
    { key: 'address', label: 'Address', type: 'text', placeholder: '123 Main St, Scottsdale' },
    { key: 'website', label: 'Website', type: 'url', placeholder: 'https://…' },
    { key: 'photo', label: 'Photo', type: 'photo' },
    { key: 'description', label: 'Notes', type: 'richtext', placeholder: 'Best dishes, parking, pickup window…' },
    { key: 'favorite', label: 'Favorite', type: 'checkbox' },
  ];
  const initial: Values = existing
    ? {
        name: existing.name,
        phone: existing.phone,
        phoneExt: existing.phoneExt ?? '',
        menuUrl: existing.menuUrl,
        cuisine: existing.cuisine,
        address: existing.address,
        website: existing.website,
        description: existing.description,
        photo: existing.photo ?? '',
        favorite: existing.favorite ? '1' : '',
      }
    : { name: '', phone: '', phoneExt: '', menuUrl: '', cuisine: '', address: '', website: '', description: '' };
  return (
    <EntityDialog
      open={open}
      onClose={onClose}
      title={existing ? 'Edit restaurant' : 'New restaurant'}
      submitLabel={existing ? 'Save' : 'Add restaurant'}
      fields={fields}
      initial={initial}
      onSubmit={async (v) => {
        const input: repo.RestaurantInput = {
          name: v.name ?? '',
          phone: v.phone,
          phoneExt: v.phoneExt,
          menuUrl: v.menuUrl,
          cuisine: v.cuisine,
          address: v.address,
          website: v.website,
          description: editorToStored(v.description),
          photo: v.photo,
          favorite: !!v.favorite,
        };
        if (existing) {
          await repo.updateRestaurant(existing.id, input);
          onSaved?.(existing.id);
        } else {
          onSaved?.((await repo.createRestaurant(input)).id);
        }
      }}
    />
  );
}

/**
 * Log or edit an order. With `restaurantId` the restaurant is fixed; otherwise you pick one.
 * `draft` pre-fills a new order (Order again).
 */
export function OrderDialog({
  open,
  onClose,
  existing,
  onSaved,
  restaurantId,
  draft,
}: Base<Order> & { restaurantId?: string; draft?: repo.OrderInput }) {
  const restaurants = useLiveQuery(() => db.restaurants.orderBy('name').toArray(), []) ?? [];
  const fixed = existing?.restaurantId ?? draft?.restaurantId ?? restaurantId;
  const fields: FieldDef[] = [
    ...(fixed
      ? []
      : [
          {
            key: 'restaurantId',
            label: 'Restaurant',
            type: 'select' as const,
            options: ['', ...restaurants.map((r) => r.id)],
            labels: { '': 'Pick a restaurant', ...Object.fromEntries(restaurants.map((r) => [r.id, r.name])) },
          },
        ]),
    {
      key: 'callLine',
      type: 'custom',
      render: (v) => {
        const r = restaurants.find((x) => x.id === (fixed ?? v.restaurantId));
        return r ? <CallLine r={r} /> : null;
      },
    },
    { key: 'items', label: 'Title', type: 'text', placeholder: 'Friday dinner' },
    { key: 'description', label: 'What you ordered', type: 'richtext', placeholder: 'Pad see ew, spring rolls, Thai iced tea. Ask for extra sauce…' },
    { key: 'orderedAt', label: 'When', type: 'datetime' },
    { key: 'rating', label: 'Rating', type: 'rating' },
    { key: 'total', label: 'Total', type: 'money', placeholder: '24.50' },
    { key: 'method', label: 'Ordered by', type: 'combo', options: ORDER_METHODS, placeholder: 'Or type your own' },
    { key: 'photo', label: 'Photo', type: 'photo' },
  ];
  const src = existing ?? draft;
  const initial: Values = {
    restaurantId: fixed ?? (restaurants.length === 1 ? restaurants[0].id : ''),
    items: htmlToText(src?.items),
    orderedAt: src?.orderedAt ?? nowLocal(),
    rating: src?.rating ? String(src.rating) : '',
    total: src?.total != null ? src.total.toFixed(2) : '',
    method: src?.method ?? '',
    description: src?.description ?? '',
    photo: existing?.photo,
  };
  return (
    <EntityDialog
      open={open}
      onClose={onClose}
      title={existing ? 'Edit order' : draft ? 'Order again' : 'Log an order'}
      submitLabel={existing ? 'Save' : 'Save order'}
      fields={fields}
      initial={initial}
      onSubmit={async (v) => {
        const input: repo.OrderInput = {
          restaurantId: fixed ?? v.restaurantId ?? '',
          items: keepRich(v.items, existing?.items),
          orderedAt: v.orderedAt,
          rating: v.rating ? Number(v.rating) : null,
          total: repo.parseMoney(v.total),
          method: v.method,
          description: editorToStored(v.description),
          photo: v.photo,
        };
        if (existing) {
          await repo.updateOrder(existing.id, input);
          onSaved?.(existing.id);
        } else {
          onSaved?.((await repo.createOrder(input)).id);
        }
      }}
    />
  );
}

/** Keeps imported rich text when the edit left its words unchanged; otherwise saves the new text. */
function keepRich(edited: string | undefined, original: string | undefined): string | undefined {
  if (original && edited !== undefined && edited.trim() === htmlToText(original).trim()) return original;
  return edited;
}

/** The restaurant's number (and extension) to call the order in, right in the order form. */
function CallLine({ r }: { r: Restaurant }) {
  const tel = telHref(r.phone, r.phoneExt);
  if (!tel) {
    return <p className="call-line muted">No phone number saved for {r.name} yet. You can add it on the restaurant's page.</p>;
  }
  return (
    <a className="call-line" href={tel} aria-label={`Call ${r.name} at ${r.phone}`}>
      <span aria-hidden>📞</span>
      <span>
        <strong>{r.phone}</strong>
        {r.phoneExt && <span className="muted"> · {r.phoneExt}</span>}
      </span>
      <span className="call-line-action">Call</span>
    </a>
  );
}
