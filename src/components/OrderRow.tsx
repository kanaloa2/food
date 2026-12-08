import { Link } from 'react-router-dom';
import type { Order } from '../types';
import { Stars } from './Stars';
import { Thumb } from './ui';
import { formatMoney, formatWhen } from '../lib/format';
import { firstLine, oneLine } from '../lib/richText';

/** One order in a list: photo, title, what was in it, stars, total and when. */
export function OrderRow({ order, restaurantName, onReorder }: { order: Order; restaurantName?: string; onReorder?: (o: Order) => void }) {
  const title = firstLine(order.items);
  const notes = oneLine(order.description);
  return (
    <li className="order-li">
      <Link to={`/orders/${order.id}`} className="order-row">
        <Thumb photo={order.photo} icon="🥡" size="md" />
        <div className="order-main">
          {restaurantName && <p className="order-rest">{restaurantName}</p>}
          <p className="order-items">{title || <span className="muted">Order</span>}</p>
          {notes ? <p className="order-notes">{notes}</p> : <p className="order-notes muted">Nothing noted</p>}
          <p className="order-meta">
            <Stars value={order.rating} size="sm" />
            <span className="muted small">{formatWhen(order.orderedAt)}</span>
            {order.total != null && <span className="order-total">{formatMoney(order.total)}</span>}
          </p>
        </div>
      </Link>
      {onReorder && (
        <button className="btn btn-small btn-secondary order-reorder" onClick={() => onReorder(order)} aria-label={`Order ${title || 'this'} again with today's date`}>
          ↻ Reorder
        </button>
      )}
    </li>
  );
}
