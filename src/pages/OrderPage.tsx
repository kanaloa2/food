import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useOrder, useRestaurant } from '../hooks';
import * as repo from '../lib/repo';
import { formatMoney, formatWhen, telHref } from '../lib/format';
import { firstLine } from '../lib/richText';
import { Crumbs, Hero, NotFound } from '../components/ui';
import { OrderDialog, RestaurantDialog } from '../components/dialogs';
import { StarInput } from '../components/Stars';
import { ActionLinks } from '../components/ActionLinks';

export function OrderPage() {
  const { orderId } = useParams();
  const order = useOrder(orderId);
  const r = useRestaurant(order?.restaurantId);
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [again, setAgain] = useState(false);
  const [editingPlace, setEditingPlace] = useState(false);

  if (order === undefined || (order && r === undefined)) return <div className="page" />;
  if (order === null || r === null || !r) return <NotFound what="Order" />;

  const tel = telHref(r.phone, r.phoneExt);
  const phoneNote = !tel && r.phone.trim() ? r.phone.trim() : '';

  return (
    <div className="page narrow">
      <Crumbs items={[{ label: 'Restaurants', to: '/' }, { label: r.name, to: `/restaurants/${r.id}` }, { label: 'Order' }]} />
      <Hero
        photo={order.photo}
        icon="🥡"
        kicker={<Link to={`/restaurants/${r.id}`}>{r.name}</Link>}
        title={firstLine(order.items) || 'Order'}
        subtitle={[formatWhen(order.orderedAt), order.method, formatMoney(order.total)].filter(Boolean).join(' · ')}
        description={order.description}
        actions={
          <>
            <button className="btn btn-primary" onClick={() => setAgain(true)}>
              Order again
            </button>
            {tel ? (
              <a className="btn btn-primary call-number" href={tel} aria-label={`Call ${r.name} at ${r.phone}`}>
                📞 {r.phone}
                {r.phoneExt && <span className="call-ext"> · {r.phoneExt}</span>}
              </a>
            ) : (
              <button className="btn btn-secondary" onClick={() => setEditingPlace(true)} title={phoneNote ? `Saved as “${phoneNote}”, which isn’t a phone number` : undefined}>
                📞 Add phone number
              </button>
            )}
            <ActionLinks r={r} compact noCall />
            <button className="btn btn-ghost" onClick={() => setEditing(true)}>
              Edit
            </button>
          </>
        }
      />

      <section className="panel">
        <h2>Your rating</h2>
        <StarInput label="Your rating" value={order.rating} onChange={(v) => repo.setRating(order.id, v)} />
      </section>

      <section className="panel danger-zone">
        <button
          className="btn btn-danger"
          onClick={async () => {
            if (confirm('Delete this order? This can’t be undone.')) {
              await repo.deleteOrder(order.id);
              navigate(`/restaurants/${r.id}`);
            }
          }}
        >
          Delete order
        </button>
      </section>

      <RestaurantDialog open={editingPlace} onClose={() => setEditingPlace(false)} existing={r} />
      <OrderDialog open={editing} onClose={() => setEditing(false)} existing={order} />
      <OrderDialog open={again} onClose={() => setAgain(false)} draft={repo.reorderDraft(order)} onSaved={(id) => navigate(`/orders/${id}`)} />
    </div>
  );
}
