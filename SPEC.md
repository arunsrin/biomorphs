# Biomorphs: The Evolutionary Watchmaker (Android) — Living Specification

> **Status:** Draft v0.1 (Pre-implementation / Planning Baseline)  
> **Web Reference:** `../tools/src/tools/biomorphs/` (`tools.arunsr.in/biomorphs`)

---

## 1. Vision & Product Goals

**Biomorphs (Android)** ports and evolves the browser-based *Evolutionary Watchmaker* sandbox into a tactile, semi-educational, and genuinely entertaining mobile experience designed for regular daily play.

### Core Pillars
1. **Semi-Educational by Discovery:** Players learn core evolutionary principles—heritable variation, **blind mutation vs. non-random cumulative selection**, trade-offs under selection pressure, pleiotropy & developmental constraints, genetic drift, adaptive radiation, and convergent evolution—by breeding organisms and watching them succeed or fail in live ecosystems, paired with concise, optional *"Field Notes"* rather than textbook lectures (see [DAWKINS_EVOLUTION_STUDY.md](./docs/research/DAWKINS_EVOLUTION_STUDY.md)).
2. **Biological Invariants:**
   - **Blind Variation:** `mutateGenome` MUST never inspect `EcosystemConfig` or target traits; mutations are undirected (beneficial, neutral, or deleterious).
   - **Evolutionary Trade-offs:** Heavy armor, extra appendages, gigantism, and bioluminescence carry realistic metabolic, visibility, or agility costs.
2. **Entertaining & Tactile Simulation:** Smooth 60fps procedural creature rendering, expressive animations (breathing, limb gait, bioluminescent pulses, predation), haptic feedback, and interactive biosphere steering.
3. **Habit-Forming Daily Return Loop (Non-Predatory):** Give users a compelling reason to open the app regularly:
   - **Daily Biome Shift:** Every day presents a deterministic seeded biome + environmental constraint + optional adaptation goal (e.g., *"Survive 60s in Abyssal Trench + Frost + Airborne Hunters"*).
   - **Research Streaks & Field Journal:** Track consecutive days of discoveries, species bred, and biomes mastered.
   - **Living Terrarium / Cryo-Vault:** Collect, name, and revisit favorite evolved lineages in a low-stress ambient terrarium.
   - **Species Codex (Trait Encyclopedia):** Unlock entries for anatomical traits, biome hazards, and evolutionary phenomena as you breed them naturally.
4. **Ethical Soft Monetization (Future Phase):**
   - Core Breeding Lab, Living Biosphere, Daily Biome, and Codex are **100% free with zero ads and zero energy/wait timers**.
   - **One-Time Purchase ("Watchmaker's Vault")** planned for a later phase: unlocks purely cosmetic & expressive design upgrades (iridescent/metallic carapace shaders, aurora/particle trails, crystalline/fractal ornament genes, custom studio backdrops, 4K poster export, expanded Cryo-Vault slots). Paid cosmetics **never** alter fitness scores or survival physics.

---

## 2. Baseline Feature Parity (Ported from Web v1)

The initial Android MVP establishes full functional parity with the existing web tool while adapting UX cleanly for mobile portrait/touch ergonomics:

### 2.1 Parametric Genome (`BiomorphGenome` v1)
- **Body Segments (`segments`):** Array of elliptical segments (`width`, `height`, `yOffset`) forming Head, Thorax, Abdomen (and expandable in macro-mutations).
- **Articulated Limb Pairs (`limbPairs`):** Symmetrical 2-joint appendages (`length1`, `length2`, `angle1`, `angle2`, `thickness`, `tipType` in `claw | pad | taper | glow-orb | wing`).
- **Sensory Organs:**
  - Antennae (`antennaCount`, `antennaLength`, `antennaCurve`, `antennaTip` in `beaded | bulb | feather`)
  - Eyes (`eyeCount` in `1 | 2 | 4 | 6`, `eyeSize`, `eyeSpacing`)
- **Cranial & Dorsal Apparatus:**
  - `headApparatus` in `none | proboscis | mandibles | fangs | serrated-jaws`
  - `serrations: Boolean` (dorsal chitinous spines)
- **Color & Bioluminescence:** `primaryHue`, `secondaryHue`, `glowHue` (0–360), `markingsCount`, `markingsStyle` (`stripes | dots | chevrons`), `glowIntensity`, `asymmetry`.

### 2.2 Ecosystem & Fitness Engine
- **3 Combinable Environmental Axes (150 combinations):**
  - **Terrain (6):** Murky Swamp, Basalt Crags, Cloud Canopy, Glass Desert, Abyssal Trench, Crystalline Caverns.
  - **Climate (5):** Acidic Smog, Geothermal Heat, Sub-Zero Frost, Oxygen Surge, Pitch Darkness.
  - **Threat (5):** Apex Stalkers, Airborne Hunters, Parasite Swarms, Extreme Gravity, Resource Scarcity.
- **Deterministic Fitness Evaluation (`10..100`):** Evaluates morphological traits against active terrain/climate/threat rules and outputs top adaptive `+pros` and `-cons` diagnostic tags.
- **Apex Milestone:** `>= 90` fitness + prolonged feeding/survival crowns Apex Dominance.

### 2.3 Breeding Lab (Artificial Selection Loop)
- **2-Way Offspring Duel (MVP):** Displays two mutated offspring cards side-by-side (or stacked/swipe-comparable on compact screens) against the active parent & biome pressure summary.
- **Controls:**
  - Select Offspring A or B as next-generation champion (`mutateGenome` with `subtle | moderate | radical` intensity).
  - Visual Lineage Strip with generation thumbnails and rewind/branching.
  - New Genesis (fresh Gen 0 primordial organism) & Biome Selector / Randomize Biome.
  - Educational **"Why?" trait inspector** (explains *why* `+Bioluminescent Lure` or `-High Silhouette` affects fitness, plus **"Mount Improbable" cumulative fitness trajectory** chart across generations).

### 2.4 Living Biosphere (2D Real-Time Simulation)
- **Orientation:** **Landscape** full-screen arena for wide spatial sightlines, chase/evasion dynamics, and crisp HUD layout.
- **Autonomous Multi-Agent World:**
  - Player organism + autonomous Prey (Medusa Spore, Winged Micro-Flutterer, Darting Nymph; carrying capacity 8, emergency replenishment floor 4) + Threat-specific Predators + Wild Rival Biomorphs + ambient biome particles & procedural flora.
  - Touch-to-steer target retargeting (tap anywhere in arena to guide creature; otherwise autonomous foraging/hunting AI).
  - Simulation speed (`1x / 2x / 3x`), Pause/Resume, Energy/Health HUD, Live Event Ticker.
  - Combat & Predation: High-fitness / armed apex organisms counter-attack and devour predators (`+35` energy); moderate fitness repels; low fitness takes damage.
  - **Audio & Haptics:** Subtle synthesized audio cues (selection, feeding, apex milestone, extinction) and tactile haptics with an accessible mute toggle.
  - **Extinction Debrief:** Post-mortem diagnostic card identifying unadapted traits and suggesting specific Breeding Lab targets.

### 2.5 DNA Interoperability & Export
- **Cross-Platform DNA Strings:** Import/export UTF-8 Base64 JSON payloads compatible with `tools.arunsr.in/biomorphs` (`schemaVersion` optional on import, lossless v1 round-trip).
- **Android Native Sharing & PNG Snapshot:** Export 1024×1024 transparent or studio-backdrop PNG specimen cards via Android Share Sheet / MediaStore.

---

## 3. Evolution Beyond Web (Retention, Learning & Depth)

Planned iteratively after MVP parity:

1. **Daily Biome Expedition & Streaks:**
   - Deterministic daily seed (`LocalDate -> EcosystemConfig + TargetChallenge`).
   - Example challenge types: *"Adapt from Gen 0 to >=85% fitness in <=12 generations"*, *"Survive 90s under Extreme Gravity"*, *"Evolve Glider Wings + Proboscis"*.
   - Streak counter + grace freeze token + calendar log.
2. **Species Codex & Evolutionary Field Notes:**
   - Unlockable cards for every mouthpart, limb tip, eye cluster, biome hazard, and core Dawkins concepts (*Cumulative Selection*, *Pleiotropy*, *Allometry*, *Genetic Drift*, *Convergent Evolution*), paired with concise real-world biology analogies.
   - Optional **"1986 Watchmaker Exhibit"**: faithful interactive recreation of Dawkins' original 9-gene recursive tree biomorphs (`dx`, `dy`, `order`) as an unlockable educational sandbox inside the Codex.
3. **Cryo-Vault & Ambient Terrarium:**
   - Unlimited local specimen storage in Room DB with custom species naming, full branching phylogenetic tree viewer, 1-mutation neighbor explorer (*Biomorph Land*), and an idle "Terrarium Screensaver / Tank" where multiple saved species coexist.
4. **Deeper Simulation Mechanics (Complexity Upgrades):**
   - **Developmental / Arthromorph Gradient Genes:** Additive `allometricGradient` & symmetry genes demonstrating single-gene pleiotropy while staying backward-compatible with v1 Base64 DNA.
   - **Sexual Recombination (Crossover):** Breed two saved Vault specimens together rather than pure asexual mutation.
   - **Wild Evolution (Autonomous Natural Selection Mode):** Hands-off population simulation where organisms reproduce with mutation based on biosphere survival without human selection.
   - **Interactive Lab Mutagens / Gene Locking:** Pin a cherished trait (e.g., lock `wing` tips) at higher mutation cost, teaching selective constraint.
5. **User Accounts & Cloud Sync (Optional, Later):**
   - Local-first on launch; optional Google Play Games Services sign-in for Cryo-Vault backup, daily expedition leaderboards, and achievements.
6. **Soft Monetization ("Watchmaker's Vault" One-Time Unlock, Later):**
   - Single non-consumable Google Play Billing SKU (`watchmaker_vault_unlock`).
   - Unlocks purely visual luxury genes (`iridescent`, `crystalline`, `nebula-glow` render layers, particle wakes, collector studio backgrounds, high-res poster framing).

---

## 4. Technical Architecture (Android)

- **Language:** Kotlin 2.x
- **UI Framework:** Jetpack Compose + Material 3 (dark cyan/slate palette inspired by `#0F172A`, `#1E293B`, `#38BDF8`)
- **SDK Targets:** `minSdk = 26` (Android 8.0), `targetSdk = 35` (Android 15), `compileSdk = 35`
- **Architecture Pattern:** Unidirectional Data Flow (UDF) with `ViewModel` + `StateFlow` and pure Kotlin domain layer:
  - `domain/genetics`: `BiomorphGenome`, `mutateGenome`, `crossoverGenomes`, `DnaCodec`
  - `domain/fitness`: `EcosystemConfig`, `calculateFitness`, `FitnessExplanation`, `DailyChallengeEngine`
  - `domain/ecosystem`: `BiosphereState`, `stepBiosphere`, deterministic AI steering, collision & ecology equilibrium
  - `ui/canvas`: Compose `Canvas` procedural renderer (`BiomorphRenderer`, `BiosphereRenderer`)
  - `data/`: Room database (saved species, lineage nodes, codex unlocks, daily history) + DataStore (settings, streak state, entitlement cache)
  - `platform/billing` & `platform/auth`: Clean interfaces (`EntitlementRepository`, `AccountSyncProvider`) with no-op/local defaults until Phase 5.

---

## 5. Non-Functional Requirements

- **Performance:** 60fps Canvas rendering in Biosphere mode with zero per-frame object allocation spikes; Breeding Lab idle mode consumes zero continuous frame loop CPU/battery unless animating subtle breathing.
- **Offline-First:** 100% playable offline (including Daily Biome calculation via local deterministic date seed).
- **Accessibility:** TalkBack content descriptions for specimens, pros/cons, and controls; minimum 48dp touch targets; dynamic font scaling safety.
- **Testability:** Pure Kotlin `domain/*` tests run on JVM in <2 seconds without an emulator; UI screens verified via Compose UI tests and `android layout` / `android screen` inspection.
