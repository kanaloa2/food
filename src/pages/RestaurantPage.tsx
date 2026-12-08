import { firstLine, htmlToText, oneLine } from '../lib/richText';
import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useRestaurant, useRestaurantOrders } from '../hooks';
import * as repo from '../lib/repo';
import { statsFor } from '../lib/stats';
import { ago, displayUrl, formatMoney } from '../lib/format';
import { Crumbs, Empty, Hero, NotFound, SectionHeader } from '../components/ui';
import { RestaurantDialog, OrderDialog } from '../components/dialogs';
import { ActionLinks } from '../components/ActionLinks';
import { Stars } from '../components/Stars';
import { OrderRow } from '../components/OrderRow';

export function RestaurantPage() {
  const { restaurantId } = useParams();
  const r = useRestaurant(restaurantId);
  const orders = useRestaurantOrders(restaurantId);
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [logging, setLogging] = useState(false);
  const [draft, setDraft] = useState<repo.OrderInput | undefined>();
  const [query, setQuery] = useState('');
  const shown = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return orders ?? [];
    return (orders ?? []).filter((o) => {
      const text = [htmlToText(o.items), htmlToText(o.description), o.method].join(' ').toLowerCase();
      return words.every((w) => text.includes(w));
    });
  }, [orders, query]);

  if (r === undefined || orders === undefined) return <div className="page" />;
  if (r === null) return <NotFound what="Restaurant" />;

  const s = statsFor(orders);

  return (
    <div className="page">
      <Crumbs items={[{ label: 'Restaurants', to: '/' }, { label: r.name }]} />
      <Hero
        photo={r.photo}
        icon="🍽️"
        kicker={r.cuisine || undefined}
        title={r.name}
        subtitle={
          <>
            <Stars value={s.avgRating} count={s.rated} />
            {r.phone && <span className="hero-phone"> · {r.phone}{r.phoneExt ? `, ${r.phoneExt}` : ''}</span>}
          </>
        }
        description={r.description}
        actions={
          <>
            <ActionLinks r={r} />
            <button
              className="btn btn-secondary"
              onClick={() => {
                setDraft(undefined);
                setLogging(true);
              }}
            >
              + Log order
            </button>
            <button className="btn btn-ghost" aria-pressed={r.favorite} onClick={() => repo.setFavorite(r.id, !r.favorite)}>
              {r.favorite ? '♥ Favorite' : '♡ Favorite'}
            </button>
            <button className="btn btn-ghost" onClick={() => setEditing(true)}>
              Edit
            </button>
          </>
        }
      />

      {(r.address || r.menuUrl || r.website) && (
        <section className="panel details">
          {r.address && (
            <p>
              <span className="label">Address</span> {r.address}
            </p>
          )}
          {r.menuUrl && (
            <p>
              <span className="label">Menu</span>{' '}
              <a href={r.menuUrl} target="_blank" rel="noopener noreferrer">
                {displayUrl(r.menuUrl)}
              </a>
            </p>
          )}
          {r.website && (
            <p>
              <span className="label">Website</span>{' '}
              <a href={r.website} target="_blank" rel="noopener noreferrer">
                {displayUrl(r.website)}
              </a>
            </p>
          )}
        </section>
      )}

      {s.orders > 0 && (
        <div className="stat-row">
          <div className="stat">
            <span className="stat-num">{s.orders}</span>
            <span className="stat-label">order{s.orders === 1 ? '' : 's'}</span>
          </div>
          <div className="stat">
            <span className="stat-num">{s.lastOrderedAt ? ago(s.lastOrderedAt) : '–'}</span>
            <span className="stat-label">last order</span>
          </div>
          {s.totalSpent > 0 && (
            <div className="stat">
              <span className="stat-num">{formatMoney(s.totalSpent)}</span>
              <span className="stat-label">spent</span>
            </div>
          )}
        </div>
      )}

      {s.best && (s.best.items || s.best.description) && (
        <section className="panel go-to">
          <p className="kicker">Your go-to</p>
          <p>
            {firstLine(s.best.items)} <Stars value={s.best.rating} size="sm" />
          </p>
          {s.best.description && <p className="order-notes">{oneLine(s.best.description)}</p>}
          <button
            className="btn btn-small btn-secondary"
            onClick={() => {
              setDraft(repo.reorderDraft(s.best!));
              setLogging(true);
            }}
          >
            Order this again
          </button>
        </section>
      )}

      <section className="section">
        <SectionHeader title="Orders" count={orders.length} />
        {orders.length === 0 ? (
          <Empty icon="🥡" title="No orders yet">
            <p className="muted">Log what you got and rate it, so next time you know what to order.</p>
            <button className="btn btn-primary" onClick={() => setLogging(true)}>
              Log an order
            </button>
          </Empty>
        ) : (
          <>
            <div className="filters">
              <input
                type="search"
                placeholder="Search what you ordered, like burrito"
                aria-label={`Search ${r.name} orders`}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            {shown.length === 0 ? (
              <Empty icon="🔎" title="No orders match">
                <p className="muted">Nothing you ordered here mentions “{query.trim()}”.</p>
              </Empty>
            ) : (
              <ul className="order-list">
                {shown.map((o) => (
                  <OrderRow
                    key={o.id}
                    order={o}
                    onReorder={(prev) => {
                      setDraft(repo.reorderDraft(prev));
                      setLogging(true);
                    }}
                  />
                ))}
              </ul>
            )}
          </>
        )}
      </section>

      <section className="panel danger-zone">
        <button
          className="btn btn-danger"
          onClick={async () => {
            const n = orders.length;
            if (confirm(`Delete ${r.name}${n ? ` and its ${n} order${n === 1 ? '' : 's'}` : ''}? This can’t be undone.`)) {
              await repo.deleteRestaurant(r.id);
              navigate('/');
            }
          }}
        >
          Delete restaurant
        </button>
      </section>

      <RestaurantDialog open={editing} onClose={() => setEditing(false)} existing={r} />
      <OrderDialog
        open={logging}
        onClose={() => setLogging(false)}
        restaurantId={r.id}
        draft={draft}
        onSaved={(id) => navigate(`/orders/${id}`)}
      />
    </div>
  );
}
