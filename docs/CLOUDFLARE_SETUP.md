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

## Verification Commands

```powershell
npm run typecheck
npm run lint
npm test
npm run build
npx wrangler deploy --dry-run
```
