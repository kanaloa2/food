import { Link } from 'react-router-dom';
import type { Order } from '../types';
import { Stars } from './Stars';
import { Thumb } from './ui';
import { formatMoney, formatWhen } from '../lib/format';
import { firstLine } from '../lib/richText';

/** One order in a list: photo, what was ordered, stars, total and when. */
export function OrderRow({ order, restaurantName }: { order: Order; restaurantName?: string }) {
  return (
    <li>
      <Link to={`/orders/${order.id}`} className="order-row">
        <Thumb photo={order.photo} icon="🥡" size="md" />
        <div className="order-main">
          {restaurantName && <p className="order-rest">{restaurantName}</p>}
          <p className="order-items">{firstLine(order.items) || firstLine(order.description) || <span className="muted">No items noted</span>}</p>
          <p className="order-meta">
            <Stars value={order.rating} size="sm" />
            <span className="muted small">{formatWhen(order.orderedAt)}</span>
          </p>
        </div>
        {order.total != null && <span className="order-total">{formatMoney(order.total)}</span>}
      </Link>
    </li>
  );
}
