# Biomorphs: The Evolutionary Watchmaker (Android)

Native Android port and evolution of **Biomorphs: The Evolutionary Watchmaker** (originally prototyped at `tools.arunsr.in/biomorphs`), built with **Kotlin** and **Jetpack Compose**.

Guide artificial natural selection across generations, test organisms in a living 2D biosphere, explore daily biome shifts, and discover evolutionary biology concepts through play.

---

## Documentation

- [SPEC.md](./SPEC.md) — Living product & technical specification
- [docs/DESIGN_DECISIONS.md](./docs/DESIGN_DECISIONS.md) — Architecture Decision Records (ADRs) & open questions
- [docs/ROADMAP.md](./docs/ROADMAP.md) — Phased iterative milestone plan
- [docs/ANDROID_ENV_SETUP.md](./docs/ANDROID_ENV_SETUP.md) — Local Windows 11 ARM64 Android SDK & Emulator setup
- [AGENTS.md](./AGENTS.md) — Git worktree, testing, and development workflow rules

---

## Development Workflow

- **Feature branches use git worktrees:**
  ```powershell
  git pull origin main
  git worktree add -b <feature-name> .worktrees/<feature-name> main
  ```
- **Verification (once `app/` is scaffolded in Phase 1):**
  ```powershell
  ./gradlew testDebugUnitTest lintDebug assembleDebug
  android run
  ```
