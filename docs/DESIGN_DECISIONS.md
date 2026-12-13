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

- **Decision:** Build natively on Windows 11 ARM64 using `android` CLI + Microsoft OpenJDK 21 + Android SDK (API 35), and verify visually on a **physical Android device** (USB/Wi-Fi `adb`) or **remote device streaming** (`android device remote`), with optional community ARM64 WHPX emulator if needed.
- **Rationale:**
  - JDK 21, Gradle, Kotlin, `platform-tools` (`adb`), `cmdline-tools`, `build-tools/35.0.1`, and `platforms/android-35` all install and run cleanly on Windows 11 ARM64.
  - Google's official SDK repository currently does not distribute a `windows_arm64` `emulator` binary (`android sdk install emulator` ignores the missing host archive).
  - Real touch responsiveness and 60fps Canvas behavior in Living Biosphere are also far better validated on a real Android phone or streamed device than a translated emulator.

---

## Open Questions (To Iterate On Together)

1. **Biosphere Orientation:** Should Living Biosphere run in **portrait** (seamless one-handed switching from Lab), **landscape** (wider arena like web), or **adaptive/rotatable**?
2. **Breeding Choice Count:** Keep web's **2-way duel** (fast binary choice, great on small screens) or offer a **4-way / 6-way grid** toggle (closer to Dawkins' classic 9-morph matrix)?
3. **Audio & Haptics:** Should we add synthesized ambient/chime audio (like `Cute Pomo` / `Biomorphs` Web Audio spirit) + subtle haptics on mutation/predation, with a quick mute toggle?
4. **Distribution Target:** Direct debug/release APK sideloading first for personal testing, then Google Play closed testing track once Daily Mode + Vault are ready?
