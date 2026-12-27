# Biomorphs: The Evolutionary Watchmaker — Living Specification

> **Status:** Draft v0.2 (Web + Cloudflare Fresh Architecture)  
> **Live Target:** `https://biomorphs.arunsr.in`  
> **Historical Reference:** `../tools/src/tools/biomorphs` (non-binding inspiration only)

---

## 1. Vision & Product Goals

**Biomorphs** is a full-stack, semi-educational evolutionary sandbox web application built from scratch for speed, biological fidelity, and long-term extensibility on **Cloudflare Workers + D1 + R2**.

### Core Pillars
1. **Semi-Educational by Discovery:** Players learn core evolutionary principles—heritable variation, **blind mutation vs. non-random cumulative selection**, trade-offs under selection pressure, pleiotropy & developmental constraints, genetic drift, adaptive radiation, and convergent evolution—by breeding organisms and watching them succeed or fail in live ecosystems, paired with concise, optional *"Field Notes"* rather than textbook lectures (see [DAWKINS_EVOLUTION_STUDY.md](./docs/research/DAWKINS_EVOLUTION_STUDY.md)).
2. **Biological Invariants:**
   - **Blind Variation:** `mutateGenome` MUST never inspect `EcosystemConfig` or target traits; mutations are undirected (beneficial, neutral, or deleterious).
   - **Evolutionary Trade-offs:** Heavy armor, extra appendages, gigantism, and bioluminescence carry realistic metabolic, visibility, or agility costs.
3. **Entertaining & Tactile Simulation:** Smooth 60fps procedural HTML5 Canvas 2D creature rendering, expressive animations (breathing, limb gait, bioluminescent pulses, predation), synthesized Web Audio chimes, optional device vibration, and interactive biosphere steering.
4. **Guest-First Play + Seamless Cloud Accounts:**
   - **Publicly accessible** with zero signup wall — guests start playing immediately with browser-local state.
   - **Local accounts** (username + password + one-time recovery code, stored securely in D1) unlock cross-browser persistence, cloud Cryo-Vault, PNG snapshot hosting in R2, and public read-only share links (`/s/<slug>`).
   - Auth schema uses an `auth_identities` table so Google OAuth or Passkeys can be added later without schema rewrites.
5. **Habit-Forming Return Loop (Non-Predatory):**
   - **Daily Biome Shift:** Deterministic daily seeded biome + environmental constraint + adaptation goal.
   - **Research Streaks & Field Journal:** Consecutive days of discoveries, species bred, and biomes mastered.
   - **Living Terrarium / Cryo-Vault:** Collect, name, branch, share, and revisit favorite evolved lineages.
   - **Species Codex (Trait Encyclopedia):** Unlock entries for anatomical traits, biome hazards, and evolutionary phenomena naturally through play.
6. **Ethical Soft Monetization (Deferred Phase):**
   - Core Breeding Lab, Living Biosphere, Daily Biome, Codex, and sharing remain **100% free with zero ads and zero energy/wait timers**.
   - Future cosmetic-only one-time unlock (`EntitlementRepository` seam) never alters fitness or survival math.

---

## 2. Core Feature Scope

### 2.1 Parametric Genome (`BiomorphGenome` v1)
Designed cleanly from scratch as a versioned JSON schema (`schemaVersion: 1`):
- **Body Segments:** Array of elliptical segments (`width`, `height`, `yOffset`) forming Head, Thorax, Abdomen (expandable via macro-mutations).
- **Articulated Limb Pairs:** Symmetrical 2-joint appendages (`length1`, `length2`, `angle1`, `angle2`, `thickness`, `tipType` in `claw | pad | taper | glow-orb | wing`).
- **Developmental Gradient Genes (Arthromorph Pleiotropy):** Optional `allometricGradient` & `symmetryMode` parameters so single-gene mutations cascade realistically across body proportions.
- **Sensory Organs:** Antennae (`antennaCount`, `antennaLength`, `antennaCurve`, `antennaTip`) and Eyes (`eyeCount` in `1 | 2 | 4 | 6`, `eyeSize`, `eyeSpacing`).
- **Cranial & Dorsal Apparatus:** `headApparatus` (`none | proboscis | mandibles | fangs | serrated-jaws`) and `serrations` (dorsal chitinous spines).
- **Color & Bioluminescence:** `primaryHue`, `secondaryHue`, `glowHue`, `markingsCount`, `markingsStyle` (`stripes | dots | chevrons`), `glowIntensity`, `asymmetry`.

### 2.2 Ecosystem & Fitness Engine
- **3 Combinable Environmental Axes (150 combinations):**
  - **Terrain (6):** Murky Swamp, Basalt Crags, Cloud Canopy, Glass Desert, Abyssal Trench, Crystalline Caverns.
  - **Climate (5):** Acidic Smog, Geothermal Heat, Sub-Zero Frost, Oxygen Surge, Pitch Darkness.
  - **Threat (5):** Apex Stalkers, Airborne Hunters, Parasite Swarms, Extreme Gravity, Resource Scarcity.
- **Deterministic Fitness Evaluation (`10..100`):** Evaluates traits against active terrain/climate/threat rules with explicit energetic/visibility trade-offs and outputs top `+pros` and `-cons` diagnostic tags.
- **Apex Milestone:** `>= 90` fitness + prolonged feeding/survival crowns Apex Dominance.

### 2.3 Breeding Lab (Artificial Selection Loop)
- **2-Way Offspring Duel (MVP):** Compare two mutated offspring side-by-side against the active parent and biome pressures (keyboard + pointer + touch friendly).
- **Controls:** Pick Offspring A or B, mutation intensity (`subtle | moderate | radical`), Lineage Strip with thumbnails + rewind/branching, **Mount Improbable** cumulative fitness sparkline, New Genesis, Biome Selector / Randomizer, and *"Why?"* trait inspector.

### 2.4 Living Biosphere (2D Real-Time Simulation)
- **Responsive Full-Bleed Canvas:** Wide horizontal arena on desktop; adaptive responsive layout on mobile viewports.
- **Autonomous Multi-Agent World:** Player organism + Prey archetypes + Threat-specific Predators + Wild Rival Biomorphs + ambient biome particles & procedural flora.
- **Interaction & Controls:** Click/tap-to-steer targeting, `1x / 2x / 3x` speed, Pause/Resume, Energy/Health HUD, live event ticker, synthesized Web Audio cues (with mute toggle), and Extinction Debrief modal.

### 2.5 Persistence, Sharing & Export (D1 + R2)
- **Local-First Guest Mode:** Active lineage, settings, codex unlocks, and daily history persist in browser storage with zero login required.
- **Guest → Account Merge:** On login/signup, users can cleanly upload and merge local progress into their D1 account.
- **Cryo-Vault & Public Share Links:** Saved specimens live in D1 (`specimens` table) with an `is_public` toggle + `share_slug` enabling read-only links at `/s/<slug>`.
- **R2 Asset Storage (`biomorphs-assets`):** Hosts exported/cached 1024×1024 PNG specimen snapshots and poster images for fast gallery loading and link previews.
- **Portable DNA Codec:** Copy/paste versioned Base64 DNA strings + direct PNG download / Web Share API.

---

## 3. Depth & Replayability Roadmap

1. **Daily Biome Expedition & Streaks:** Deterministic UTC-date seeded daily challenge + streak counter + Field Stamp calendar (synced via D1 when logged in).
2. **Species Codex & Field Notes:** Unlockable cards for anatomical traits, biome hazards, and core Dawkins concepts (*Cumulative Selection*, *Pleiotropy*, *Allometry*, *Genetic Drift*, *Convergent Evolution*).
3. **1986 Watchmaker Exhibit:** Unlockable educational sandbox implementing Dawkins' original 9-gene recursive tree biomorphs (`dx`, `dy`, `order`).
4. **Cryo-Vault, Biomorph Land Neighbors & Ambient Terrarium:** Branching phylogenetic tree viewer, 1-mutation neighbor explorer, and idle multi-species terrarium tank.
5. **Sexual Recombination (Crossover Lab):** Cross-breed two saved specimens with trait inheritance previews.
6. **Gene Pinning & Guided Mutagens:** Lock selected trait axes at realistic metabolic/adaptive trade-offs.
7. **Wild Evolution (Autonomous Natural Selection):** Hands-off population simulation where organisms reproduce with blind mutation based on biosphere survival energy.
8. **Community Gallery (Future):** Optional curated browse view of public `/s/<slug>` specimens stored in D1 + R2.

---

## 4. Technical Architecture

- **Frontend:** React 19, TypeScript, Vite, HTML5 Canvas 2D, modular CSS + CSS custom properties (`src/styles/`). No Tailwind, no PWA service worker.
- **Backend API:** **Hono** running inside **Cloudflare Workers with Static Assets** (`worker/index.ts`), single deploy for both SPA and `/api/*`.
- **Database:** **Cloudflare D1** (`biomorphs-db`, binding `biomorphs_db`), plain typed SQL migrations in `migrations/`.
- **Object Storage:** **Cloudflare R2** (`biomorphs-assets`, binding `biomorphs_assets`) for PNG snapshots and future poster exports.
- **Authentication:** Local username/password accounts using Web Crypto `PBKDF2-SHA256` (random salt per user, high iteration count), `HttpOnly; Secure; SameSite=Lax` D1-backed sessions, and hashed one-time recovery codes.
- **Shared Pure-TS Domain:** `src/domain/` (`genetics`, `fitness`, `ecosystem`, `daily`) with zero browser/framework/Worker dependencies.

### Key D1 Tables (`migrations/0001_initial_schema.sql`)
- `users` — account identity, display name, timestamps
- `auth_identities` — provider (`local` now, extensible for `google`/`passkey`), password hash & salt
- `sessions` — opaque hashed session tokens + expiry
- `recovery_codes` — hashed single-use password reset codes
- `specimens` — saved Cryo-Vault genomes, lineage linkage, `share_slug`, `is_public`, `snapshot_r2_key`
- `lineage_nodes` — branching evolution history per user/run
- `codex_unlocks` — discovered traits, hazards, and evolutionary concepts
- `daily_progress` — daily expedition completions & streak history
- `user_settings` — audio, speed, mutation defaults, theme preferences

---

## 5. Non-Functional Requirements

- **Performance:** 60fps Canvas 2D simulation in Biosphere mode; no unnecessary frame loop when Breeding Lab is idle; static assets served directly from Cloudflare's edge with zero Worker invocation overhead.
- **Security:** Parameterized D1 queries everywhere, PBKDF2-SHA256 password hashing with constant-time verification, hashed session tokens & recovery codes, HttpOnly/SameSite/Secure cookies, strict input validation on all API routes, rate-friendly lightweight auth endpoints.
- **Accessibility:** Keyboard navigation for breeding choices, ARIA labels for controls and diagnostic tags, crisp dark-mode contrast, responsive phone/tablet/desktop layouts.
- **Testability:** Pure-TS domain tests + Hono API/auth tests run in Vitest in seconds; `tsc`, ESLint, `vite build`, and local D1 migrations verified per slice.
