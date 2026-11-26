import { HashRouter, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { useEffect } from 'react';
import { RestaurantsPage } from './pages/RestaurantsPage';
import { RestaurantPage } from './pages/RestaurantPage';
import { OrdersPage } from './pages/OrdersPage';
import { OrderPage } from './pages/OrderPage';
import { SettingsPage } from './pages/SettingsPage';
import { Empty } from './components/ui';
import { AuthGate } from './auth/AuthGate';
import { SyncIndicator } from './components/SyncIndicator';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <AuthGate>
      <Shell />
    </AuthGate>
  );
}

function Shell() {
  return (
    <HashRouter>
      <ScrollToTop />
      <header className="topbar">
        <div className="topbar-inner">
          <NavLink to="/" className="brand" end>
            <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width={28} height={28} />
            Pickup
          </NavLink>
          <div className="topbar-right">
            <SyncIndicator />
            <nav className="topnav" aria-label="Main">
              <NavLink to="/" end>
                Restaurants
              </NavLink>
              <NavLink to="/orders">Orders</NavLink>
              <NavLink to="/settings">Settings</NavLink>
            </nav>
          </div>
        </div>
      </header>
      <main className="main">
        <Routes>
          <Route path="/" element={<RestaurantsPage />} />
          <Route path="/restaurants/:restaurantId" element={<RestaurantPage />} />
          <Route path="/orders" element={<OrdersPage />} />
          <Route path="/orders/:orderId" element={<OrderPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Empty icon="🧭" title="Page not found" />} />
        </Routes>
      </main>
      <nav className="tabbar" aria-label="Main">
        <NavLink to="/" end>
          <span aria-hidden>🍽️</span>Restaurants
        </NavLink>
        <NavLink to="/orders">
          <span aria-hidden>🥡</span>Orders
        </NavLink>
        <NavLink to="/settings">
          <span aria-hidden>⚙️</span>Settings
        </NavLink>
      </nav>
    </HashRouter>
  );
}
