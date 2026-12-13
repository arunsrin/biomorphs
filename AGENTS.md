# AI Agent Guidelines & Architecture Guide — Biomorphs (Android)

This repository contains the native **Android** port and evolution of **Biomorphs: The Evolutionary Watchmaker**, originally prototyped in `../tools/src/tools/biomorphs`.

- **Remote Repository:** `git@github.com:arunsrin/biomorphs.git` (private)
- **Todoist Backlog Project:** `Biomorphs Android 🧬` (ID: `6j9CCPcc97Rh97Hw`)

---

## 1. Core Principles & Engineering Philosophy

- **Iterate, Never One-Shot:** Build in small, verifiable vertical slices. Align on the specification (`SPEC.md`), architecture decisions (`docs/DESIGN_DECISIONS.md`), and milestone plan (`docs/ROADMAP.md`) before implementing a slice. Keep changes focused, testable, and easy to review.
- **Semi-Educational & Entertaining:** Every mechanic should make evolutionary biology intuitive (variation, selection pressure, fitness trade-offs, drift, speciation, adaptation) through tactile, visual play—never dry textbook walls of text.
- **Habit-Forming Without Dark Patterns:** Encourage daily return via deterministic daily biome shifts, streaks, unlockable species codex entries, and calm living-terrarium check-ins—never energy timers, spammy notifications, or pay-to-win gates.
- **Ethical Soft Monetization (Deferred Phase):** Core gameplay and learning remain 100% free and ad-free. Future soft monetization is strictly a **one-time non-consumable purchase** unlocking purely cosmetic/fancier procedural designs (shaders, trails, studio backdrops, prestige morphology themes) with zero impact on fitness or survival math.
- **Pure-Kotlin Domain Core:** Keep genetics, mutation, fitness scoring, and 2D biosphere physics in pure Kotlin modules/packages decoupled from Android framework APIs so simulation logic is fast, deterministic, and exhaustively unit-testable on the JVM.
- **Living Specifications:** `SPEC.md`, `docs/DESIGN_DECISIONS.md`, `docs/ROADMAP.md`, and per-feature specs (`docs/specs/<feature-name>.md`) are living documents updated as the product evolves.

---

## 2. Git & Worktree Workflow (Strict)

- **Main Branch Discipline:** `main` is the integration branch. Never switch branches (`git checkout` / `git switch`) in the root working directory (`C:\Users\gnuar\code\biomorphs`). The root working tree must permanently stay on `main`.
- **Worktrees for Every Feature:** All feature development, bug fixes, experiments, and refactors MUST take place in an isolated git worktree under `.worktrees/<feature-name>` branched off `main`:
  ```powershell
  git pull origin main
  git worktree add -b <feature-name> .worktrees/<feature-name> main
  ```
- **Clean Up After Merge:** Once a feature branch is verified, merged into `main`, and pushed (with user confirmation):
  ```powershell
  git worktree remove .worktrees/<feature-name>
  git branch -d <feature-name>
  ```
- **Commit & Push Confirmation:** Never commit or push changes to `origin/main` without running tests/verification first and getting explicit user confirmation when appropriate. Use concise, atomic conventional commits (e.g., `feat(genetics): ...`, `fix(canvas): ...`, `docs(spec): ...`).

---

## 3. Target Repository Layout

```text
biomorphs/
├── AGENTS.md                   # Engineering & agent workflow rules
├── SPEC.md                     # Living product & technical specification
├── docs/
│   ├── DESIGN_DECISIONS.md     # Architecture Decision Records (ADRs) & open questions
│   ├── ROADMAP.md              # Phased iterative delivery plan
│   ├── ANDROID_ENV_SETUP.md    # Local Windows 11 ARM64 Android CLI/SDK/Emulator guide
│   └── specs/                  # Per-feature living specs (<feature-name>.md)
└── app/                        # Android Gradle project (added in Phase 1)
    └── src/
        ├── main/java/in/arunsr/biomorphs/
        │   ├── domain/         # Pure Kotlin: genetics, fitness, ecosystem, daily seed
        │   ├── data/           # Room DB, DataStore, DNA codec, billing/sync seams
        │   └── ui/             # Jetpack Compose screens, Canvas renderer, theme
        ├── test/               # Fast JVM unit tests for domain & codecs
        └── androidTest/        # Compose UI & Room instrumented tests
```

---

## 4. Testing & Verification Standards

Every feature slice is considered incomplete until all applicable checks pass inside the feature worktree:

1. **JVM Unit Tests:** `./gradlew testDebugUnitTest` (deterministic seeded tests for mutation, fitness, DNA encode/decode parity with web v1, ecosystem physics, daily biome generation).
2. **Android Lint & Build:** `./gradlew lintDebug assembleDebug`.
3. **Emulator / Device Verification (`android` CLI):** Deploy via `android run`, inspect UI hierarchy with `android layout`, and capture visual screenshots with `android screen` to confirm rendering, dark-theme contrast, and 60fps Canvas layout across phone screen sizes.
4. **Instrumented Tests (as UI grows):** `./gradlew connectedDebugAndroidTest`.

---

## 5. Android Environment Notes (Host-Specific)

- Host OS is **Windows 11 ARM64**; JDK 21 + Android SDK API 35 (`platform-tools`, `cmdline-tools`, `build-tools`) are installed natively, while Google's official `emulator` binary is not yet distributed for `windows_arm64`.
- Prefer the installed `android` CLI (`android sdk`, `android device remote`, `android run`, `android layout`, `android screen`) with a physical Android device over USB/Wi-Fi `adb` (or remote device streaming) for deployment and visual verification.
- See [ANDROID_ENV_SETUP.md](./docs/ANDROID_ENV_SETUP.md) for installed paths and verification commands.

---

## 6. Backlog Management (Todoist)

Backlog items live in Todoist project **`Biomorphs Android 🧬`** (ID: `6j9CCPcc97Rh97Hw`):

```powershell
td task list --project "Biomorphs Android 🧬" --json
td task add "<Task title>" --project "Biomorphs Android 🧬" --section "<Phase>" --description "<Acceptance criteria>"
```
