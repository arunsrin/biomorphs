# Biomorphs (Web + Cloudflare) — Iterative Roadmap

This roadmap is structured as **small, testable vertical slices**. Every slice ends with passing checks (`typecheck`, `lint`, `test`, `build`) and working software before advancing.

---

## Phase 0: Pivot, Spec & Cloudflare Foundation
**Goal:** Align on web architecture, provision Cloudflare D1/R2 resources, rewrite living docs, and refocus the Todoist backlog.
- [x] Evaluate pivot from Android to Web + Cloudflare
- [x] Provision Cloudflare D1 (`biomorphs-db`) & R2 (`biomorphs-assets`)
- [x] Research Dawkins' *The Blind Watchmaker* biomorphs & evolutionary biology fidelity — see [DAWKINS_EVOLUTION_STUDY.md](./research/DAWKINS_EVOLUTION_STUDY.md)
- [x] Rewrite `AGENTS.md`, `SPEC.md`, `docs/DESIGN_DECISIONS.md`, `docs/ROADMAP.md`, `docs/CLOUDFLARE_SETUP.md`, `README.md`
- [x] Rename Todoist project to `Biomorphs 🧬` and rewrite tasks for Web + Cloudflare

---

## Phase 1: Walking Skeleton, Backend Auth & Pure-TS Genetics Core
**Goal:** Live-deployable React + Hono + D1/R2 scaffold with local accounts, plus the deterministic pure-TS genetics/fitness engine and Canvas 2D renderer.
- **Slice 1.1 — Full-Stack Scaffold & Local Auth:** Vite + React 19 + TS + modular CSS + Hono Worker + `wrangler.jsonc` (`biomorphs-db`, `biomorphs-assets`, `biomorphs.arunsr.in`) + D1 initial schema migration + local auth (`register`, `login`, `logout`, `me`, `recover`) + health probe + Vitest/ESLint/build checks.
- **Slice 1.2 — Pure-TS Genetics, Fitness & DNA Codec:** Fresh `BiomorphGenome` v1, strictly blind `mutateGenome` (no `EcosystemConfig` dependency), Arthromorph allometric gradient genes, `calculateFitness` (with explicit trade-offs), 6 Terrains / 5 Climates / 5 Threats, and Base64 DNA codec under `src/domain/` with seeded Vitest tests.
- **Slice 1.3 — Procedural Biomorph Canvas 2D Renderer:** Pure Canvas 2D renderer (segments, articulated limbs, wing membranes, glow orbs, antennae, eyes, mouthparts, dorsal serrations, markings, breathing pulse) usable for live cards, thumbnails, and 1024×1024 PNG exports.

---

## Phase 2: Core Gameplay Loop & Cloud Persistence
**Goal:** Full playable Breeding Lab + Living Biosphere loop for both guests and signed-in accounts, with D1/R2 sync and public share links.
- **Slice 2.1 — Breeding Lab UI & 2-Way Offspring Duel:** Biome selector/randomizer, side-by-side duel cards, `+pros`/`-cons` diagnostic chips, mutation intensity selector, New Genesis, keyboard shortcuts, and guest/account header bar.
- **Slice 2.2 — Lineage Strip, Mount Improbable Curve & Cloud Sync:** Scrollable ancestor timeline with thumbnails, cumulative fitness sparkline, rewind/branching, guest localStorage/IndexedDB persistence, D1 sync API, and guest→account merge flow on login.
- **Slice 2.3 — Living Biosphere Simulation Engine:** Pure-TS `src/domain/ecosystem` (prey archetypes, threat predators, rivals, flora, ambient particles, carrying capacity, combat/apex predation, extinction debrief) with deterministic Vitest simulation tests.
- **Slice 2.4 — Living Biosphere Screen & HUD:** Full-bleed responsive Canvas 2D loop, click/tap-to-steer targeting, `1x / 2x / 3x` speed, Pause/Resume, energy bar, event ticker, and Extinction Debrief modal.
- **Slice 2.5 — DNA Share/Import, R2 PNG Snapshots & Public `/s/<slug>` Links:** Base64 DNA import/export modal, PNG export uploaded to R2 (`biomorphs-assets`) when saving signed-in specimens, and public read-only `/s/<slug>` specimen view with dynamic Open Graph meta tags.

---

## Phase 3: Educational Depth & Daily Habit Loop
**Goal:** Turn the sandbox into an engaging, semi-educational daily habit.
- **Slice 3.1 — Educational Field Notes & Trait "Why?" Inspector:** Contextual 1–2 sentence Field Notes triggered after key events (genetic drift, evolutionary trade-offs, cumulative selection, selection pressure) plus interactive trait explanations.
- **Slice 3.2 — Species Codex (Unlockable Encyclopedia):** D1 + guest-synced codex tracking discovered mouthparts, appendages, eye clusters, biome hazards, and Dawkins concepts.
- **Slice 3.3 — Daily Biome Expedition & Research Streaks:** Deterministic UTC-date seeded daily biome + adaptation challenge, streak counter, Field Stamp calendar, and optional D1 leaderboard table.
- **Slice 3.4 — Cryo-Vault, Biomorph Land & Ambient Terrarium:** Save/name/organize favorite lineages, explore 1-mutation neighbors (*Biomorph Land*), inspect branching phylogenetic trees, and watch saved species coexist in an ambient terrarium view.
- **Slice 3.5 — 1986 Watchmaker Exhibit (Classic 9-Gene Mode):** Unlockable educational Codex sandbox implementing Dawkins' original 9-gene recursive tree algorithm (`dx`, `dy`, `order`).

---

## Phase 4: Gameplay Complexity & Social Extensibility
**Goal:** Deepen evolutionary mechanics and leverage the Cloudflare backend.
- **Slice 4.1 — Sexual Recombination (Crossover Lab):** Cross-breed two saved Cryo-Vault specimens with trait inheritance previews.
- **Slice 4.2 — Gene Pinning & Targeted Mutagens:** Lock selected trait axes during breeding with realistic metabolic/adaptive trade-offs.
- **Slice 4.3 — Procedural Web Audio & Tactile Polish:** Lightweight synthesized harmonic chimes (with mute toggle) and subtle `navigator.vibrate` feedback.
- **Slice 4.4 — Optional Community Specimen Gallery & External Auth:** Browse opted-in public `/s/<slug>` specimens (backed by D1 + R2); optionally add Passkeys or Google OAuth via the `auth_identities` seam.
- **Slice 4.5 — Wild Evolution (Autonomous Natural Selection Mode):** Hands-off population simulation where organisms reproduce with blind mutation based on survival energy without human picks.

---

## Phase 5: Optional Cosmetics & Export Studio (Deferred)
**Goal:** Keep core app 100% free/ad-free; explore ethical cosmetic extras only if desired.
- **Slice 5.1 — Cosmetic Gene & Render Layer Pipeline:** Iridescent carapace, crystalline limbs, particle wakes, and collector backdrops behind `EntitlementRepository` with zero fitness impact.
- **Slice 5.2 — High-Res Poster & Phylogenetic Export Studio:** Framed printable specimen cards and lineage posters rendered to R2/PNG.
- **Slice 5.3 — Optional One-Time Supporter Unlock:** If ever commercialized, integrate a simple web checkout (non-recurring, cosmetic-only).
