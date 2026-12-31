# Cloudflare Setup & Deployment Guide

**Biomorphs** runs on **Cloudflare Workers with Static Assets**, backed by **D1** (SQLite) and **R2** (object storage), targeting `https://biomorphs.arunsr.in`.

---

## Provisioned Resources

Configured in [wrangler.jsonc](../wrangler.jsonc):

- **Worker name:** `biomorphs`
- **Custom domain route:** `biomorphs.arunsr.in`
- **D1 Database:** `biomorphs-db` (binding: `biomorphs_db`, ID: `07fb5af0-8caf-4732-b474-6e555c930a9f`)
- **R2 Bucket:** `biomorphs-assets` (binding: `biomorphs_assets`)

---

## Local Development

1. **Install dependencies:**
   ```powershell
   npm install
   ```
2. **Apply D1 migrations locally:**
   ```powershell
   npm run db:migrate:local
   ```
3. **Run full-stack dev servers:**
   - **Terminal 1 (Worker API + local D1/R2 on `:8787`):**
     ```powershell
     npm run dev:worker
     ```
   - **Terminal 2 (Vite SPA on `:5173`, proxies `/api` to `:8787`):**
     ```powershell
     npm run dev
     ```
   Open `http://localhost:5173`.

---

## First Remote Deployment (One-Time)

Once merged to `main` (and after running `npx wrangler login`):

1. **Apply D1 migrations remotely:**
   ```powershell
   npm run db:migrate:remote
   ```
2. **Build & deploy Worker + Static Assets + Custom Domain:**
   ```powershell
   npm run deploy
   ```
   Cloudflare automatically creates the `biomorphs` Worker, attaches the DNS record & TLS certificate for `biomorphs.arunsr.in`, and binds `biomorphs_db` + `biomorphs_assets`.

### Optional: Automatic Git Deploys
In **Cloudflare Dashboard → Workers & Pages → biomorphs → Settings → Builds**, connect `arunsrin/biomorphs` (`main` branch):
- **Build command:** `npm run build`
- **Deploy command:** `npx wrangler deploy`
- *(Run `npm run db:migrate:remote` whenever a new file is added under `migrations/`.)*

---

## PR Preview Deployments & Staging Isolation

`wrangler.jsonc` enables `preview_urls: true` (serving `https://<branch>-biomorphs.<subdomain>.workers.dev` with automatic `X-Robots-Tag: noindex`) and binds PR previews strictly to **isolated staging resources** so preprod data never mixes with production:

- **Staging D1 Database:** `biomorphs-db-preview` (binding: `biomorphs_db`, ID: `c9509abb-7da4-4663-8998-37b5e17d5bed`)
- **Staging R2 Bucket:** `biomorphs-assets-preview` (binding: `biomorphs_assets`)

### Applying Migrations to Staging
```bash
npm run db:migrate:preview
```
*(Runs `wrangler d1 migrations apply biomorphs-db --remote --preview`, which resolves `preview_database_id` in `wrangler.jsonc`. Run both `npm run db:migrate:preview` and `npm run db:migrate:remote` whenever a new SQL migration is added under `migrations/`.)*

> **Safety Note (`wrangler preview` vs. `wrangler versions upload`):** Only `npx wrangler preview` reads the `previews` block for isolated staging bindings. Do **not** configure non-production Workers Builds to run `npx wrangler versions upload` — it ignores `previews` and would bind PR builds to **production** `biomorphs-db` and `biomorphs-assets`.

> **Wrangler `4.177.0` Display Quirks:**
> - `npx wrangler deploy --dry-run` prints `preview_database_id` (`c9509abb-...`) in the bindings table even though real deploys (`usePreviewIds: false`) bind production `database_id` (`07fb5af0-...`).
> - `npm run db:migrate:remote` can log `"Executing on preview database biomorphs-db (07fb5af0-...)"` when `preview_database_id` is configured; the UUID in parentheses confirms the actual database targeted.

- `preview_urls: true` takes effect after the first production `npx wrangler deploy` on `main` (or when **Preview** is toggled on under **Workers & Pages → biomorphs → Settings → Domains & Routes → Worker URL**).

---

## Optional: Google OAuth (`auth_identities`)

Local username/password accounts work out of the box with zero extra secrets. To optionally enable **Continue with Google** via the existing `auth_identities` table:

1. Create an OAuth 2.0 Web Client in Google Cloud Console with authorized redirect URI:
   - Production: `https://biomorphs.arunsr.in/api/auth/google/callback`
   - Preview/local (optional): `http://localhost:5173/api/auth/google/callback`
2. Configure the two Worker secrets:
   ```powershell
   npx wrangler secret put GOOGLE_CLIENT_ID
   npx wrangler secret put GOOGLE_CLIENT_SECRET
   ```
   When either secret is unset, `/api/auth/providers` returns `{ local: true, google: false }` and the Google button stays hidden in the UI.

---

## Verification Commands

```bash
npm run typecheck
npm run lint
npm test
npm run build
npx wrangler deploy --dry-run
```
