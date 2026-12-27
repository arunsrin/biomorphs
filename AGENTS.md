# AI Agent Guidelines & Architecture Guide — Biomorphs

This repository contains **Biomorphs: The Evolutionary Watchmaker**, a full-stack web application hosted on **Cloudflare Workers** at `https://biomorphs.arunsr.in`.

- **Remote Repository:** `git@github.com:arunsrin/biomorphs.git` (public)
- **Live Domain:** `https://biomorphs.arunsr.in`
- **Backlog:** GitHub Issues on `arunsrin/biomorphs` (grouped by phase milestone, numbered `[<phase>.<slice>]`, labeled `phase-<n>`)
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

## 2. Git, Worktree & Issue-to-Merge Workflow (Strict)

- **Main Branch Discipline:** `main` is the integration branch. Never switch branches (`git checkout` / `git switch`) or commit/push directly in the root working directory — the root working tree stays permanently on `main`.
- **Worktrees for Every Feature:** All feature development, bug fixes, experiments, and refactors MUST take place in an isolated git worktree under `.worktrees/<feature-name>` branched off `main`:
  ```bash
  git pull origin main
  git worktree add -b <branch-name> .worktrees/<feature-name> main
  ```
- **Standard Autonomous Delivery Loop (for backlog issues):**
  1. **Pick the earliest open numbered issue** (`[0.1]`, `[1.2]`, etc.) from GitHub Issues (`gh issue list --state open`), skipping any already covered by an open PR.
  2. **Implement** the slice inside `.worktrees/<feature-name>` following `SPEC.md`, `docs/DESIGN_DECISIONS.md`, and this guide. Keep commits concise and atomic using conventional commits (`feat(genetics): ...`, `feat(api): ...`, `fix(canvas): ...`, `docs(spec): ...`).
  3. **Verify locally:** Run every applicable check from §4 inside the feature worktree.
  4. **Raise a PR:** Push the branch and open a PR targeting `main` (`gh pr create --base main --head <branch-name>`) with `Closes #<issue-number>` in the PR body.
  5. **Verify CI:** Wait for `Workers Builds: biomorphs` on the PR to pass.
  6. **Subagent Review:** Invoke an independent review subagent to review the PR diff for correctness, test coverage, edge cases, and adherence to `AGENTS.md` / `SPEC.md`. Address any findings, re-verify, and push updates before merging.
  7. **Merge & Clean Up:** Once local checks, Cloudflare build, and subagent review all pass, merge the PR into `main`, then from the root repo directory pull `main`, remove the worktree, and delete the local/remote branch (`-D` is needed after a squash merge):
     ```bash
     gh pr merge <pr-number> --squash
     git pull origin main
     git worktree remove .worktrees/<feature-name>
     git branch -D <branch-name>
     git push origin --delete <branch-name>
     ```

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

Backlog items live in **GitHub Issues** on `arunsrin/biomorphs`, grouped by **Phase Milestones** (`Phase 0`–`Phase 5`), numbered in title as `[<phase>.<slice>]` (e.g., `[0.1]`, `[1.2]`, `[2.1]`), and labeled `phase-<n>`:

```bash
gh issue list --state open --limit 50 --json number,title,labels \
  --jq 'sort_by(.title) | .[] | "#\(.number) \(.title) [\(.labels | map(.name) | join(","))]"'
gh issue list --label phase-1 --state open
gh issue view <number>
gh issue create --title "[<phase>.<slice>] <Task title>" --milestone "Phase <n>: ..." --label "phase-<n>" --body "<Acceptance criteria>"
```

When picking up work, always select the **earliest open numbered issue** (lowest `[<phase>.<slice>]` number) that is not already covered by an open PR, and include `Closes #<number>` in the PR body so it auto-closes on merge.
