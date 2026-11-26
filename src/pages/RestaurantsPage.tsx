import { useSyncStatus } from '../sync';
import { shownPhoto } from '../lib/photo';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useOrders, useRestaurants } from '../hooks';
import { cuisinesInUse, filterRestaurants, SORT_LABELS, SORTS, statsByRestaurant, type Sort } from '../lib/stats';
import { ago } from '../lib/format';
import { RestaurantDialog, OrderDialog } from '../components/dialogs';
import { Empty } from '../components/ui';
import { Stars } from '../components/Stars';
import { ActionLinks } from '../components/ActionLinks';

const SORT_KEY = 'pickup.sort';

function readSort(): Sort {
  try {
    const s = localStorage.getItem(SORT_KEY) as Sort | null;
    return s && (SORTS as readonly string[]).includes(s) ? s : 'recent';
  } catch {
    return 'recent';
  }
}

export function RestaurantsPage() {
  const restaurants = useRestaurants();
  const orders = useOrders();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [cuisine, setCuisine] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [sort, setSortState] = useState<Sort>(readSort);
  const [adding, setAdding] = useState(false);
  const [logging, setLogging] = useState(false);

  const setSort = (s: Sort) => {
    setSortState(s);
    try {
      localStorage.setItem(SORT_KEY, s);
    } catch {
      /* not saved */
    }
  };

  const stats = useMemo(() => statsByRestaurant(orders ?? []), [orders]);
  const syncStatus = useSyncStatus();
  const cuisines = useMemo(() => cuisinesInUse(restaurants ?? []), [restaurants]);
  const shown = useMemo(
    () => filterRestaurants(restaurants ?? [], stats, { query, cuisine, favoritesOnly, sort }),
    [restaurants, stats, query, cuisine, favoritesOnly, sort],
  );

  if (!restaurants || !orders) return <div className="page" />;
  const firstLoad = restaurants.length === 0 && !syncStatus.lastSyncedAt && syncStatus.state === 'syncing';

  return (
    <div className="page">
      <div className="page-title">
        <h1>Restaurants</h1>
        <div className="row-actions">
          {restaurants.length > 0 && (
            <button className="btn btn-secondary" onClick={() => setLogging(true)}>
              + Order
            </button>
          )}
          <button className="btn btn-primary" onClick={() => setAdding(true)}>
            + Restaurant
          </button>
        </div>
      </div>

      {firstLoad ? (
        <Empty icon="⏳" title="Loading your restaurants…" />
      ) : restaurants.length === 0 ? (
        <Empty icon="🥡" title="No restaurants yet">
          <p className="muted">Add the places you order pickup from, with their phone number and menu link, then log each order and rate it.</p>
          <div className="row-actions center-actions">
            <button className="btn btn-primary" onClick={() => setAdding(true)}>
              Add a restaurant
            </button>
            <Link className="btn btn-ghost" to="/settings">
              Import from Dataverse
            </Link>
          </div>
        </Empty>
      ) : (
        <>
          <div className="filters">
            <input type="search" placeholder="Search restaurants" aria-label="Search restaurants" value={query} onChange={(e) => setQuery(e.target.value)} />
            <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
              {SORTS.map((s) => (
                <option key={s} value={s}>
                  {SORT_LABELS[s]}
                </option>
              ))}
            </select>
          </div>
          <div className="chips chips-scroll" role="group" aria-label="Filter">
            <button className={`chip${favoritesOnly ? ' active' : ''}`} aria-pressed={favoritesOnly} onClick={() => setFavoritesOnly(!favoritesOnly)}>
              ♥ Favorites
            </button>
            {cuisines.map((c) => (
              <button key={c} className={`chip${cuisine === c ? ' active' : ''}`} aria-pressed={cuisine === c} onClick={() => setCuisine(cuisine === c ? '' : c)}>
                {c}
              </button>
            ))}
          </div>

          {shown.length === 0 ? (
            <Empty icon="🔎" title="Nothing matches">
              <button
                className="btn btn-ghost"
                onClick={() => {
                  setQuery('');
                  setCuisine('');
                  setFavoritesOnly(false);
                }}
              >
                Clear filters
              </button>
            </Empty>
          ) : (
            <div className="card-grid">
              {shown.map((r) => {
                const s = stats.get(r.id);
                return (
                  <article key={r.id} className="card rest-card" onClick={() => navigate(`/restaurants/${r.id}`)}>
                    {shownPhoto(r.photo) ? <img className="card-cover" src={shownPhoto(r.photo)} alt="" loading="lazy" /> : <div className="card-cover card-cover-empty" aria-hidden>🍽️</div>}
                    <div className="card-body">
                      <h2>
                        <Link to={`/restaurants/${r.id}`} onClick={(e) => e.stopPropagation()}>
                          {r.name}
                        </Link>
                        {r.favorite && (
                          <span className="fav" aria-label="Favorite">
                            {' '}
                            ♥
                          </span>
                        )}
                      </h2>
                      <p className="muted small">
                        {[r.cuisine, s?.orders ? `${s.orders} order${s.orders === 1 ? '' : 's'}` : 'No orders yet', s?.lastOrderedAt ? `last ${ago(s.lastOrderedAt)}` : '']
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                      <Stars value={s?.avgRating ?? null} count={s?.rated} size="sm" />
                      <div className="card-actions">
                        <ActionLinks r={r} compact />
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      <RestaurantDialog open={adding} onClose={() => setAdding(false)} onSaved={(id) => navigate(`/restaurants/${id}`)} />
      <OrderDialog open={logging} onClose={() => setLogging(false)} onSaved={(id) => navigate(`/orders/${id}`)} />
    </div>
  );
}
