# Design Decisions & Architecture Decision Records (ADRs)

This document captures key architectural choices, rationale, and trade-offs for **Biomorphs** (Web + Cloudflare).

---

## ADR-001: Web App (React 19 + TypeScript + Vite) vs. Native Android

- **Decision:** Pivot from native Kotlin/Android to a fresh **React 19 + TypeScript + Vite** web application with HTML5 Canvas 2D.
- **Rationale:**
  - Eliminates Android SDK/Gradle/emulator/Play Console friction, especially on Windows 11 ARM64.
  - Instant cross-platform reach (desktop, tablet, phone) via a single URL (`https://biomorphs.arunsr.in`).
  - Canvas 2D delivers smooth 60fps procedural rendering with trivial PNG export (`canvas.toBlob()`).
- **Trade-off:** No native Play Billing or system-level haptics on iOS Safari; mitigated by Web Audio API chimes, Vibration API fallback where supported, and future web payment options if ever needed.

---

## ADR-002: Fresh Clean Architecture (Reference-Only Web Prototype)

- **Decision:** Build the codebase fresh in this repository rather than copying `../tools/src/tools/biomorphs` verbatim.
- **Rationale:**
  - Keeps us free from early prototype constraints and lets us design clean domain boundaries, versioned schemas, and D1/R2 sync from day one.
  - The prototype remains a handy reference for visual inspiration and evolutionary mechanics.

---

## ADR-003: Pure-TypeScript Shared Domain Core

- **Decision:** Keep `src/domain/` (`genetics`, `fitness`, `ecosystem`, `daily`) free of React, DOM, and Cloudflare Workers imports.
- **Rationale:**
  - Enables fast deterministic unit testing in Vitest without browser or DOM mocks.
  - Allows sharing exact validation/fitness/seed logic between the browser client and the Cloudflare Worker API.

---

## ADR-004: Modular CSS + Custom Properties (No Tailwind, No PWA)

- **Decision:** Use modular CSS files and CSS custom properties (`src/styles/`) instead of Tailwind CSS, and omit PWA/service-worker scaffolding.
- **Rationale:**
  - Cleaner JSX, zero utility-framework dependency, easy theming around the Canvas arena, and aligns with the author's existing web preferences.
  - Omitting PWA avoids service-worker cache-invalidation bugs during rapid iteration.

---

## ADR-005: Cloudflare Workers with Static Assets + Hono + Plain Typed SQL

- **Decision:** Deploy both the Vite SPA and `/api/*` backend inside a single **Cloudflare Worker with Static Assets** (`wrangler.jsonc`), using **Hono** for routing and **plain typed SQL** against **Cloudflare D1** plus **Cloudflare R2** for binary specimen assets.
- **Rationale:**
  - Single repo, single deploy, generous free tier (unlimited static asset requests, 100k Worker requests/day, D1 5 GB / 5M reads/day, R2 10 GB/mo with zero egress).
  - Hono is tiny, TypeScript-native, and built for Workers.
  - Plain SQL migrations keep D1 queries transparent, fast, and free of ORM build/bundle overhead.

---

## ADR-006: Guest-First Play + Local Accounts (Extensible Auth Schema)

- **Decision:** Make `https://biomorphs.arunsr.in` publicly accessible with immediate guest play (browser-local state). Provide **local accounts** (username + password + one-time hashed recovery code) backed by D1 sessions (`HttpOnly; Secure; SameSite=Lax` cookie) instead of requiring Google OAuth setup upfront.
- **Rationale:**
  - Zero third-party console setup (no Google Cloud project, consent screen, or OAuth secrets).
  - Uses native Web Crypto (`PBKDF2-SHA256` with per-user random salt, constant-time compare) inside Cloudflare Workers.
  - Storing credentials in `auth_identities(provider, ...)` preserves a clean seam to add Google OAuth or Passkeys later without rewriting user/data tables.

---

## ADR-007: Public Read-Only Share Links (`/s/<slug>`) & R2 Snapshots

- **Decision:** Design `specimens` in D1 from day one with `share_slug`, `is_public`, and `snapshot_r2_key` referencing the `biomorphs-assets` R2 bucket.
- **Rationale:**
  - Lets logged-in users toggle any saved species public with zero migration pain later.
  - R2 serves exported PNG specimen cards and future Open Graph social preview images with zero egress cost.

---

## ADR-008: Responsive Arena & 2-Way Breeding Duel Starting Point

- **Decision:** Use a responsive viewport for Living Biosphere (wide horizontal sightlines on desktop, adaptive HUD on mobile) and start the Breeding Lab with a **2-way offspring duel** (optionally expandable to an N-way grid later).
- **Rationale:**
  - Binary comparison ("Pick A or B") lowers cognitive friction and keeps `+pros`/`-cons` comparisons scannable across screen sizes.

---

## ADR-009: Synthesized Web Audio + Optional Vibration

- **Decision:** Use lightweight Web Audio API harmonic synthesis (plus `navigator.vibrate` where supported) with a persistent mute toggle.
- **Rationale:**
  - Zero binary bloat, instant playback, works without external audio assets.

---

## ADR-010: Blind Variation & Developmental Gradient Strategy (Dawkins Fidelity)

- **Decision:** Enforce that `mutateGenome` never inspects `EcosystemConfig` or fitness targets, model explicit evolutionary trade-offs in fitness/metabolism, and include additive **Arthromorph developmental gradient genes** plus an unlockable **1986 Watchmaker Exhibit** (9-gene recursive tree). See [DAWKINS_EVOLUTION_STUDY.md](./research/DAWKINS_EVOLUTION_STUDY.md).
- **Rationale:**
  - Honors Dawkins' *The Blind Watchmaker* and *Climbing Mount Improbable*: mutations are blind while selection is cumulative and non-random.

---

## ADR-011: Ethical Soft Monetization Seam (Deferred)

- **Decision:** Keep core gameplay 100% free and ad-free. Defer any monetization behind an `EntitlementRepository` interface defaulting to free-only; any future unlock is strictly cosmetic with zero fitness impact.
- **Rationale:**
  - Protects educational integrity and keeps the app joyful while iterating on core mechanics.
