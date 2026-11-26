import { htmlToText } from '../lib/richText';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useOrders, useRestaurants } from '../hooks';
import { monthLabel } from '../lib/format';
import { Empty } from '../components/ui';
import { OrderRow } from '../components/OrderRow';
import { OrderDialog } from '../components/dialogs';

const RATING_FILTERS = [
  { key: 'all', label: 'All' },
  { key: '4', label: '★ 4+' },
  { key: 'low', label: '★ 1–2' },
  { key: 'unrated', label: 'Not rated' },
] as const;
type RatingFilter = (typeof RATING_FILTERS)[number]['key'];

export function OrdersPage() {
  const orders = useOrders();
  const restaurants = useRestaurants();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [rating, setRating] = useState<RatingFilter>('all');
  const [logging, setLogging] = useState(false);

  const names = useMemo(() => new Map((restaurants ?? []).map((r) => [r.id, r.name])), [restaurants]);
  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (orders ?? []).filter((o) => {
      if (rating === '4' && !(o.rating && o.rating >= 4)) return false;
      if (rating === 'low' && !(o.rating && o.rating <= 2)) return false;
      if (rating === 'unrated' && o.rating) return false;
      if (!q) return true;
      return [htmlToText(o.items), htmlToText(o.description), o.method, names.get(o.restaurantId) ?? ''].some((s) => s.toLowerCase().includes(q));
    });
    const out: { label: string; orders: typeof list }[] = [];
    for (const o of list) {
      const label = monthLabel(o.orderedAt);
      if (out[out.length - 1]?.label !== label) out.push({ label, orders: [] });
      out[out.length - 1].orders.push(o);
    }
    return out;
  }, [orders, names, query, rating]);

  if (!orders || !restaurants) return <div className="page" />;

  return (
    <div className="page">
      <div className="page-title">
        <h1>Orders</h1>
        {restaurants.length > 0 && (
          <button className="btn btn-primary" onClick={() => setLogging(true)}>
            + Order
          </button>
        )}
      </div>
      {orders.length === 0 ? (
        <Empty icon="🧾" title="No orders yet">
          <p className="muted">{restaurants.length ? 'Log your next pickup order and rate it.' : 'Add a restaurant first, then log your orders there.'}</p>
          {restaurants.length > 0 && (
            <button className="btn btn-primary" onClick={() => setLogging(true)}>
              Log an order
            </button>
          )}
        </Empty>
      ) : (
        <>
          <div className="filters">
            <input type="search" placeholder="Search dishes, notes, restaurants" aria-label="Search orders" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <div className="chips chips-scroll" role="group" aria-label="Rating">
            {RATING_FILTERS.map((f) => (
              <button key={f.key} className={`chip${rating === f.key ? ' active' : ''}`} aria-pressed={rating === f.key} onClick={() => setRating(f.key)}>
                {f.label}
              </button>
            ))}
          </div>
          {groups.length === 0 ? (
            <Empty icon="🔎" title="Nothing matches" />
          ) : (
            groups.map((g) => (
              <section key={g.label} className="section">
                <h2 className="group-title">{g.label}</h2>
                <ul className="order-list">
                  {g.orders.map((o) => (
                    <OrderRow key={o.id} order={o} restaurantName={names.get(o.restaurantId)} />
                  ))}
                </ul>
              </section>
            ))
          )}
        </>
      )}
      <OrderDialog open={logging} onClose={() => setLogging(false)} onSaved={(id) => navigate(`/orders/${id}`)} />
    </div>
  );
}
