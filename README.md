# Biomorphs: The Evolutionary Watchmaker

An interactive, semi-educational evolutionary sandbox web application built with **React 19**, **TypeScript**, **Vite**, **HTML5 Canvas 2D**, and **Cloudflare Workers** (**Hono + D1 + R2**).

Guide blind mutation and cumulative selection across generations, test organisms in a living 2D biosphere, explore daily biome shifts, and save or share evolved lineages at `https://biomorphs.arunsr.in`.

---

## Documentation

- [SPEC.md](./SPEC.md) — Living product & technical specification
- [docs/DESIGN_DECISIONS.md](./docs/DESIGN_DECISIONS.md) — Architecture Decision Records (ADRs)
- [docs/ROADMAP.md](./docs/ROADMAP.md) — Phased iterative milestone plan
- [docs/CLOUDFLARE_SETUP.md](./docs/CLOUDFLARE_SETUP.md) — Local dev, D1/R2 migrations & deployment guide
- [docs/research/DAWKINS_EVOLUTION_STUDY.md](./docs/research/DAWKINS_EVOLUTION_STUDY.md) — Evolutionary fidelity study
- [AGENTS.md](./AGENTS.md) — Git worktree, testing, and development workflow rules

---

## Quick Start

```powershell
npm install
npm run db:migrate:local
npm run dev:worker   # Terminal 1: Hono API + local D1/R2 on :8787
npm run dev          # Terminal 2: Vite dev server on :5173 (proxies /api)
```

## Verification

```powershell
npm run typecheck
npm run lint
npm test
npm run build
```
