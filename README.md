# Pickup

Track the restaurants you order pickup from and the orders you place: photos, menu links, a Call button to phone in
an order, star ratings, totals and notes. Works offline as an installable web app and syncs to your account.

Live: https://kanaloa2.github.io/food/

## How it's built

- Vite + React + TypeScript PWA. Data lives in IndexedDB (Dexie) on the device and syncs to Supabase.
- Supabase project `hpyjxwmfxjopbvojagqe` (shared with Packlist, so the same email and password sign in to both).
  Pickup's data is in its own tables, `food_restaurants` and `food_orders`, and photos are in the private
  `food-photos` storage bucket. Row level security means each account only ever sees its own rows and photos.
  The schema is in `supabase/migrations/`.
- Import from Dataverse (Settings): signs in with Microsoft (MSAL popup), finds your restaurant and order tables,
  matches columns to Pickup's fields (you can change any of them), previews, then imports with images.
  Re-importing updates the same records.

## Develop

```
npm ci
npm run dev
npm test
```

## Deploy

- GitHub Pages: every push to `main` runs the tests, builds with `BASE_PATH=/food/` and publishes.
- Cloudflare Worker `food`: Workers Builds runs `npx wrangler deploy` on each push to `main`, which builds the app and serves `dist/` as static assets
  (see `wrangler.jsonc`).

## One-time setup outside the code

1. **Supabase Auth → URL Configuration → Redirect URLs:** add `https://kanaloa2.github.io/food/**` (and the Worker
   URL if you use it) so sign-up confirmation and password-reset emails can return to Pickup.
2. **Entra app registration (for Dataverse import) → Authentication → Single-page application:** add
   `https://kanaloa2.github.io/food/auth-redirect.html` (and the Worker's `/auth-redirect.html` if used) as a
   redirect URI. Pickup reuses Packlist's Dataverse connection settings, so the IDs don't need typing in again.
