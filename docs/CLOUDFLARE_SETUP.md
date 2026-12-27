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

`wrangler.jsonc` enables `preview_urls: true` (serving `https://<branch>-biomorphs.<subdomain>.workers.dev` with automatic `X-Robots-Tag: noindex`) and defines a separate `previews` block.

- **Important:** `previews` **never inherits** production bindings (`biomorphs-db` or `biomorphs-assets`). Leaving `previews: {}` prevents PR previews from reading or mutating production data, though `/api/*` endpoints will degrade (`503` on `/api/health`).
- `preview_urls: true` takes effect after the first production `npx wrangler deploy` (or when **Preview** is toggled on under **Workers & Pages → biomorphs → Settings → Domains & Routes → Worker URL**).

### Optional: Isolated Staging D1 & R2 for Full-Stack PR Previews
To test auth, Cryo-Vault sync, and `/s/<slug>` links inside PR previews without touching production data, provision dedicated staging resources:

```bash
npx wrangler d1 create biomorphs-db-preview
npx wrangler r2 bucket create biomorphs-assets-preview
npx wrangler d1 migrations apply biomorphs-db-preview --remote
```

Then wire the returned `database_id` into `previews.d1_databases` and `biomorphs-assets-preview` into `previews.r2_buckets` in `wrangler.jsonc`.

---

## Verification Commands

```bash
npm run typecheck
npm run lint
npm test
npm run build
npx wrangler deploy --dry-run
npx wrangler versions upload --dry-run
```
