# Design Decisions & Architecture Decision Records (ADRs)

This document captures key architectural choices, rationale, and open questions for iterative refinement.

---

## ADR-001: Native Kotlin + Jetpack Compose vs. Cross-Platform (React Native / Capacitor / Flutter)

- **Decision:** Build natively in **Kotlin + Jetpack Compose** with Compose `Canvas`.
- **Rationale:**
  - The core app relies on continuous 60fps procedural vector/particle rendering (`drawBiomorph`, `drawBiosphere`), custom touch steering, haptics, MediaStore image sharing, and later Google Play Billing + Play Games Services.
  - Wrapping the existing React app in Capacitor/WebView would feel like a web wrapper, struggle with native haptics/billing/background terrarium ergonomics, and miss out on clean Kotlin domain modeling.
  - Compose `Canvas` maps cleanly from HTML5 Canvas 2D primitives (`Path`, `drawOval`, `drawCircle`, `quadraticBezierTo`, radial gradients, `BlendMode`).
  - Integrates directly with `android` CLI tooling (`android create`, `android run`, `android layout`, `android screen`).
- **Trade-off:** Requires porting the TypeScript engine (~2,400 LOC across `biomorphEngine.ts` + `ecosystemEngine.ts`) to Kotlin, which also gives us a chance to decouple and clean up the engine with strong types and deterministic RNG.

---

## ADR-002: Pure-Kotlin Platform-Agnostic Domain Core

- **Decision:** Keep `domain/genetics`, `domain/fitness`, and `domain/ecosystem` free of `android.*` and `androidx.compose.*` imports.
- **Rationale:**
  - Enables fast JVM unit testing (`./gradlew testDebugUnitTest`) without Robolectric or emulator overhead.
  - Enforces clean separation between simulation math/state and rendering (`ui/canvas`).
  - Makes future extensions (e.g., running headless ecosystem simulations for balancing or daily challenge validation) trivial.

---

## ADR-003: Cross-Platform Genome Compatibility (Web v1 Interop)

- **Decision:** Keep the JSON + UTF-8 Base64 DNA string format backward-compatible with `tools.arunsr.in/biomorphs` (`BiomorphGenome` v1 fields), while supporting optional additive fields (`schemaVersion`, `cosmeticGene`, `lineageParentId`) with sensible defaults.
- **Rationale:**
  - Users can paste a creature DNA string exported from the web app directly into Android (and vice versa for core v1 fields).
  - Purely additive optional fields avoid breaking forward/backward compatibility as Android adds richer genetics.

---

## ADR-004: Local-First Engagement & Deferred Auth

- **Decision:** Ship the core loop, Daily Biome Expedition, Streaks, and Cryo-Vault **without** requiring account creation or login on first launch. Introduce optional Google Play Games Services sign-in only in a later milestone for cloud backup and leaderboards.
- **Rationale:**
  - Forced login screens kill retention in casual/educational sandbox apps.
  - Daily challenges can be generated deterministically from `LocalDate` + a seeded PRNG locally, guaranteeing offline reliability while ensuring every user gets the same Daily Biome on a given calendar day.
  - When optional sign-in is added later, Room data merges cleanly upward.

---

## ADR-005: Ethical Soft Monetization (Cosmetic-Only One-Time Unlock)

- **Decision:** Defer monetization to a later milestone, implemented via a single non-consumable IAP (`EntitlementRepository` seam defined early, backed by `FreeOnlyEntitlementRepository` until Play Billing is wired). Paid unlocks are strictly cosmetic (visual shaders, particle trails, metallic/crystalline skins, collector backdrops, poster framing).
- **Rationale:**
  - Preserves educational integrity: fitness scores, survival odds, and daily challenge fairness never depend on paying.
  - Avoids ad clutter, loot boxes, or stamina timers that contradict the calm, curious "Watchmaker" vibe.
  - Designing the `CosmeticStyle` render layer separately from `BiomorphGenome` early prevents painful refactoring later.

---

## ADR-006: Windows 11 ARM64 Tooling & Device Verification Strategy

- **Decision:** Build natively on Windows 11 ARM64 using `android` CLI + Microsoft OpenJDK 21 + Android SDK (API 35), and verify visually on a **physical Android phone via `adb`** (USB or Wireless Debugging `adb pair` / `adb connect`), keeping `android device remote` as an optional fallback.
- **Rationale:**
  - JDK 21, Gradle, Kotlin, `platform-tools` (`adb`), `cmdline-tools`, `build-tools/35.0.1`, and `platforms/android-35` all install and run cleanly on Windows 11 ARM64.
  - Google's official SDK repository currently does not distribute a `windows_arm64` `emulator` binary (`android sdk install emulator` ignores the missing host archive).
  - `android device remote` requires Google Cloud login (`android auth login`) and a configured Cloud project with Device Streaming enabled, whereas a physical Android phone via `adb` requires zero cloud setup and tests real touch + 60fps Canvas performance directly.

---

## ADR-007: Landscape Orientation for Living Biosphere

- **Decision:** Run the **Living Biosphere** screen in **landscape** orientation (with Breeding Lab remaining portrait-friendly / adaptive).
- **Rationale:**
  - A wide horizontal arena preserves the web sandbox's chase/evasion sightlines, spatial ecology, and HUD legibility without cramming prey, predators, and flora into a narrow vertical strip.

---

## ADR-008: 2-Way Breeding Duel Starting Point

- **Decision:** Start with a **2-way offspring duel** in the Breeding Lab (expandable to an optional N-way Dawkins grid in a later iteration if research/playtesting favors it).
- **Rationale:**
  - Binary comparison ("Pick Alpha or Beta") keeps decision friction low on mobile phones, makes `+pros`/`-cons` comparisons immediately scannable, and speeds up iteration in Phase 1–2.

---

## ADR-009: Simple Synthesized Audio + Haptics (with Optional CC0 Assets Later)

- **Decision:** Use lightweight procedural audio synthesis (Android `AudioTrack` / `ToneGenerator`-style soft harmonic chimes) plus tactile haptics (`HapticFeedback`) with a persistent mute toggle. Optionally layer curated CC0 audio packs later if desired.
- **Rationale:**
  - Zero binary bloat, works 100% offline, and matches the playful Watchmaker feel without blocking MVP on asset licensing.
  - Recommended free/CC0 audio sources for future polish: **Kenney.nl** (CC0 UI/Sci-Fi Audio), **Freesound.org** (filtered by CC0 license), and **OpenGameArt.org** (CC0 ambient/chime packs).

---

## ADR-010: Sideloaded APK Distribution First

- **Decision:** Distribute initial iterations via direct debug/release APK sideloading (`adb install` / `android run`), deferring Google Play Console & Play Billing setup until Phase 5.
- **Rationale:**
  - Eliminates Play Console review friction while iterating rapidly on core gameplay, educational depth, and daily loop mechanics.

---

## ADR-011: Blind Variation & Developmental Gradient Strategy (Dawkins Fidelity)

- **Decision:** Keep `mutateGenome` strictly undirected (zero dependency on `EcosystemConfig`), model explicit evolutionary trade-offs in fitness/metabolism, and layer additive **Arthromorph developmental gradient genes** (`allometricGradient`) + a **"1986 Watchmaker Exhibit"** (9-gene recursive `dx/dy` + `order`) without breaking Web v1 Base64 DNA compatibility. See [DAWKINS_EVOLUTION_STUDY.md](./research/DAWKINS_EVOLUTION_STUDY.md).
- **Rationale:**
  - Directly honors Dawkins' *The Blind Watchmaker* and *Climbing Mount Improbable*: mutations are blind while selection is cumulative and non-random; genes act as developmental recipes with pleiotropy and constraints rather than isolated stat sliders.

---

## Open Questions (Active Research & Future Iteration)

1. **Play Store Release Readiness (Phase 5):** Exact pricing/framing of the one-time Watchmaker's Vault cosmetic unlock once core daily loop and Cryo-Vault are mature.
