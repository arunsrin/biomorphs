# Biomorphs (Android) — Iterative Roadmap

This roadmap is intentionally structured as **small, testable vertical slices**. Each phase ends with working, verified software (tests + emulator visual check) before advancing.

---

## Phase 0: Environment, Repo & Living Spec Foundation
**Goal:** Establish a rock-solid local Android build/emulator environment, git worktree discipline, living docs, and Todoist backlog.
- [x] Inspect web baseline (`../tools/src/tools/biomorphs`)
- [x] Initialize git repo (`main`) connected to `git@github.com:arunsrin/biomorphs.git`
- [x] Author `AGENTS.md`, `SPEC.md`, `docs/DESIGN_DECISIONS.md`, `docs/ROADMAP.md`
- [x] Create Todoist project `Biomorphs Android 🧬` & seed iterative backlog
- [x] Install JDK 21 + Android SDK (API 35: `platform-tools`, `cmdline-tools`, `build-tools`)
- [ ] Connect physical Android phone via USB or Wireless Debugging (`adb pair` / `adb connect`) and verify `adb devices`
- [x] Research Dawkins' *The Blind Watchmaker* biomorphs & evolutionary biology fidelity (and refine Todoist backlog based on findings) — see [DAWKINS_EVOLUTION_STUDY.md](./research/DAWKINS_EVOLUTION_STUDY.md)

---

## Phase 1: Walking Skeleton & Pure-Kotlin Genetics Core
**Goal:** Bootable Compose app on emulator + deterministic pure-Kotlin genetics/fitness engine ported from web v1.
- **Slice 1.1 — Android Project Scaffold:** Create Compose project (`in.arunsr.biomorphs`, `minSdk 26`, `targetSdk 35`) via `android create`, set up dark cyan/slate Material 3 theme, verify build & launch on AVD.
- **Slice 1.2 — Domain Genetics & Fitness Port:** Port `BiomorphGenome`, `mutateGenome` (enforcing the Blind Mutation Invariant + additive allometric gradient genes), `calculateFitness` (with explicit energetic trade-offs), `TERRAINS`, `CLIMATES`, `THREATS`, and `DnaCodec` (web-compatible Base64 JSON) with comprehensive JVM unit tests.
- **Slice 1.3 — Procedural Biomorph Canvas Renderer:** Port `drawBiomorph` to Jetpack Compose `Canvas` (segments, articulated limbs, wing membranes, glow orbs, antennae, eyes, mouthparts, dorsal serrations, markings, breathing pulse). Verify visually via `android screen`.

---

## Phase 2: Core Gameplay Loop (Web Parity MVP)
**Goal:** Complete playable Breeding Lab + Living Biosphere loop offline on Android.
- **Slice 2.1 — Breeding Lab Screen:** Active biome selector/randomizer, side-by-side (or swipeable) 2-way offspring duel cards, `+pros`/`-cons` fitness badges, mutation intensity selector, New Genesis, haptic feedback on selection.
- **Slice 2.2 — Lineage Strip, Mount Improbable Curve & Local Persistence:** Horizontal ancestor timeline (`LineageThumbnail` equivalent) + cumulative fitness elevation sparkline allowing tap-to-inspect and rewind/branching, persisted locally via Room/DataStore.
- **Slice 2.3 — Living Biosphere Simulation Engine:** Port `ecosystemEngine.ts` (prey, predators, rivals, flora, ambient particles, carrying capacity, combat/apex predation, extinction debrief) to pure Kotlin + JVM simulation tests.
- **Slice 2.4 — Living Biosphere Screen:** Full-bleed **landscape** interactive Compose `Canvas` with tap-to-steer, `1x/2x/3x` speed, Pause/Resume, energy HUD, live event log, and Extinction Debrief sheet.
- **Slice 2.5 — DNA Share/Import & HD PNG Export:** Android Share Sheet integration, DNA import dialog with validation, and 1024×1024 PNG snapshot export to Gallery/Share.

---

## Phase 3: Educational Depth & Daily Habit Loop
**Goal:** Transform the sandbox into a rewarding daily semi-educational habit.
- **Slice 3.1 — Educational "Field Notes" & Trait Inspector:** Interactive "Why did this score change?" breakdown tying traits to real-world evolutionary biology concepts (camouflage, surface-area-to-volume, adaptive radiation).
- **Slice 3.2 — Species Codex (Discoverable Bestiary):** Persistent Room-backed encyclopedia that unlocks morphological traits, biome hazards, and evolutionary milestones as you breed and observe them.
- **Slice 3.3 — Daily Biome Expedition & Streaks:** Deterministic daily seeded biome + focused evolutionary challenge (e.g., generation-limited adaptation or survival goal), streak counter, and Field Stamp calendar.
- **Slice 3.4 — Cryo-Vault, Biomorph Land Neighbors & Ambient Terrarium:** Save unlimited favorite species, explore 1-mutation neighbors (*Biomorph Land*), browse full branching phylogenetic tree, and run a calm multi-species Ambient Terrarium mode.
- **Slice 3.5 — 1986 Watchmaker Exhibit (Classic 9-Gene Mode):** Unlockable educational Codex sandbox implementing Dawkins' original 9-gene recursive tree (`dx`, `dy`, `order`) so players can contrast classic recursive embryology with modern Arthromorphs.

---

## Phase 4: Gameplay Complexity & Replayability
**Goal:** Deepen evolutionary mechanics for long-term replayability.
- **Slice 4.1 — Sexual Recombination (Crossover Lab):** Cross-breed two saved Cryo-Vault specimens with Punnett/trait inheritance previews.
- **Slice 4.2 — Gene Pinning & Guided Mutagens:** Allow players to lock selected trait axes or apply targeted mutagens (with evolutionary trade-off costs).
- **Slice 4.3 — Procedural Sound & Rich Haptics:** Subtle synthesized sound effects and tactile haptics (with mute control).
- **Slice 4.4 — Optional Play Games Sync & Achievements:** Non-blocking sign-in for cloud backup and daily expedition leaderboards.
- **Slice 4.5 — Wild Evolution (Autonomous Natural Selection Mode):** Hands-off population biosphere mode where organisms reproduce with blind mutation based on survival energy, demonstrating Darwinian natural selection without player breeding picks.

---

## Phase 5: Soft Monetization ("Watchmaker's Vault")
**Goal:** Ethical, cosmetic-only one-time purchase for fancier designs.
- **Slice 5.1 — Cosmetic Gene & Shader Pipeline:** Add `CosmeticStyle` render passes (iridescent carapace, crystalline limbs, bioluminescent particle trails, collector studio backdrops) behind `EntitlementRepository`.
- **Slice 5.2 — Google Play Billing Integration:** Non-consumable one-time purchase (`watchmaker_vault_unlock`), restore purchases, and graceful offline entitlement caching.
- **Slice 5.3 — Collector Export Studio:** High-res framed phylogenetic posters & custom species cards.
