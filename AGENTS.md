# AI Agent Guidelines & Architecture Guide — Biomorphs

This repository contains **Biomorphs: The Evolutionary Watchmaker**, a full-stack web application hosted on **Cloudflare Workers** at `https://biomorphs.arunsr.in`.

- **Remote Repository:** `git@github.com:arunsrin/biomorphs.git` (public)
- **Live Domain:** `https://biomorphs.arunsr.in`
- **Backlog:** GitHub Issues on `arunsrin/biomorphs` (ordered by phase milestone & slice number)
- **Historical Reference (Non-Binding):** `../tools/src/tools/biomorphs` — inspiration only; we are building fresh with cleaner architecture.

---

## 1. Core Principles & Engineering Philosophy

- **Iterate, Never One-Shot:** Build in small, verifiable vertical slices. Align on `SPEC.md`, `docs/DESIGN_DECISIONS.md`, and `docs/ROADMAP.md` before implementing a slice. Keep changes focused, testable, and easy to review.
- **Semi-Educational & Entertaining:** Every mechanic should make evolutionary biology intuitive (variation, cumulative selection, fitness trade-offs, pleiotropy, drift, speciation, adaptation) through tactile, visual play—never dry textbook walls of text.
- **Guest-First, Zero Friction:** Anyone can play immediately at `biomorphs.arunsr.in` without signing up. Optional local accounts (username + password + one-time recovery code) unlock cross-browser sync, cloud Cryo-Vault, and public read-only specimen share links (`/s/<slug>`).
- **Habit-Forming Without Dark Patterns:** Encourage return via deterministic daily biome shifts, streaks, unlockable species codex entries, and calm ambient terrarium check-ins—never energy timers, spammy prompts, or pay-to-win gates.
- **Ethical Soft Monetization (Deferred Phase):** Core gameplay and learning remain 100% free and ad-free. Any future monetization is strictly a **one-time cosmetic-only unlock** with zero impact on fitness or survival math.
- **Pure-TypeScript Domain Core:** Keep genetics, mutation, fitness scoring, and 2D biosphere simulation in `src/domain/` with zero React, DOM, or Cloudflare Workers imports so logic is deterministic, fast to unit-test in Vitest, and reusable in both browser and Worker.
- **Modular CSS, Zero Bloat:** Use modular CSS files and design-token custom properties under `src/styles/` (no Tailwind, no heavy UI component libraries, no PWA service worker complexity).
- **Living Specifications:** `SPEC.md`, `docs/DESIGN_DECISIONS.md`, `docs/ROADMAP.md`, and per-feature specs (`docs/specs/<feature-name>.md`) evolve alongside the code.

---

## 2. Git & Worktree Workflow (Strict)

- **Main Branch Discipline:** `main` is the integration branch. Never switch branches (`git checkout` / `git switch`) in the root working directory (`C:\Users\gnuar\code\biomorphs`). The root working tree stays permanently on `main`.
- **Worktrees for Every Feature:** All feature development, bug fixes, experiments, and refactors MUST take place in an isolated git worktree under `.worktrees/<feature-name>` branched off `main`:
  ```powershell
  git pull origin main
  git worktree add -b <feature-name> .worktrees/<feature-name> main
  ```
- **Clean Up After Merge:** Once verified, merged into `main`, and pushed (with user confirmation):
  ```powershell
  git worktree remove .worktrees/<feature-name>
  git branch -d <feature-name>
  ```
- **Commit & Push Confirmation:** Never commit or push changes to `origin/main` without running verification checks first and getting explicit user confirmation. Use concise, atomic conventional commits (`feat(genetics): ...`, `feat(api): ...`, `fix(canvas): ...`, `docs(spec): ...`).

---

## 3. Repository Layout

```text
biomorphs/
├── AGENTS.md                   # Engineering & agent workflow rules
├── SPEC.md                     # Living product & technical specification
├── wrangler.jsonc              # Cloudflare Workers, Static Assets, D1 & R2 config
├── migrations/                 # D1 SQLite migrations (applied locally & remote)
├── docs/
│   ├── DESIGN_DECISIONS.md     # Architecture Decision Records (ADRs)
│   ├── ROADMAP.md              # Phased iterative delivery plan
│   ├── CLOUDFLARE_SETUP.md     # Cloudflare D1/R2/Worker setup & deploy guide
│   ├── research/               # Biological & design research notes
│   └── specs/                  # Per-feature living specs (<feature-name>.md)
├── src/
│   ├── domain/                 # Pure TS: genetics, fitness, ecosystem, daily seed
│   ├── data/                   # Guest storage, API client, sync & merge logic
│   ├── styles/                 # Design tokens & modular CSS
│   └── ui/                     # React 19 components, Canvas renderers, views
└── worker/
    ├── index.ts                # Hono API router (Workers entry point)
    ├── auth.ts                 # Local auth, PBKDF2 hashing, D1 sessions, recovery codes
    └── types.ts                # Worker Env bindings & typed API contracts
```

---

## 4. Testing & Verification Standards

Every feature slice is considered incomplete until all applicable checks pass inside the feature worktree:

1. **Typecheck:** `npm run typecheck` (`tsc --noEmit` for app + worker)
2. **Lint:** `npm run lint` (ESLint)
3. **Unit & API Tests:** `npm test` (Vitest for `src/domain/*`, `src/ui/*`, and `worker/*`)
4. **Production Build:** `npm run build` (`vite build`)
5. **Cloudflare Local Check:** `npx wrangler d1 migrations apply biomorphs-db --local` and `npx wrangler deploy --dry-run` (when Worker config or migrations change)

---

## 5. Backlog Management (GitHub Issues)

Backlog items live in **GitHub Issues** on `arunsrin/biomorphs`, grouped by **Phase Milestones** (`Phase 0`–`Phase 5`) and numbered by slice (`[0.1]`, `[1.2]`, `[1.3]`, ...). When picking the next task, pick the lowest-numbered open slice matching the current phase:

```powershell
gh issue list --state open --limit 50
gh issue list --label phase-1 --state open
gh issue create --title "[X.Y] Task title" --milestone "Phase X: ..." --label "phase-x" --body "Acceptance criteria"
```
