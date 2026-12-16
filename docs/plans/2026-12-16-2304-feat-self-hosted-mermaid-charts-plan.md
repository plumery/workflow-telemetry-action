---
title: Self-hosted Mermaid Telemetry Charts - Plan
type: feat
date: 2026-12-16
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Self-hosted Mermaid Telemetry Charts - Plan

## Goal Capsule

- **Objective:** Engineers in private `plumery` repos can add `uses: plumery/workflow-telemetry-action@<ref>` to a job on `ubuntu-latest` and get CPU, memory, network, disk and process-trace views in the job summary, with no subscription gate and no job data leaving GitHub.
- **Means:** Fork of `step-security/workflow-telemetry-action`; charts rendered as Mermaid `xychart-beta` text in the summary (KTD1, KTD2).
- **Authority:** This plan, then the settled decisions in the LFG brief, then repo conventions (`npm run all`, ncc-bundled `dist/`).
- **Stop conditions:** Mermaid `xychart-beta` does not render in GitHub job summaries (would invalidate KTD1); the ubuntu-22 proc tracer cannot run on Ubuntu 24.04 (process trace then stays disabled and is reported, not blocking).
- **Execution profile:** Single PR on branch `DVX-38/self-hosted-charts`; no merge, no tags, no releases.

---

## Product Contract

### Summary

Remove the StepSecurity subscription check and the globadge chart service from the action, draw metric charts with Mermaid, make process tracing work on Ubuntu 24.04, and ship a self-test workflow.

### Problem Frame

`catchpoint/workflow-telemetry-action` is gone. The maintained `step-security` copy exits with an error in private repos without a paid subscription, and every copy sends raw metrics to `api.globadge.com` to render chart images. `plumery` repos are all private and must not send job data to third parties. On `ubuntu-latest` (24.04) the process tracer is also skipped because only Ubuntu 20/22 binaries are recognized.

### Requirements

**Privacy and access**
- R1. The action makes no network request to any host other than GitHub's API and `localhost` (the stat collector worker).
- R2. The action runs in private repositories without any subscription or licence check.

**Charts**
- R3. The job summary shows Mermaid line charts for CPU load (user, system), memory (used, free), network I/O (read, write), disk I/O (read, write) and disk size (used, free).
- R4. Each chart has at most about 100 points per series regardless of job length or `metric_frequency`.
- R5. Step trace and process trace Mermaid gantt charts are unchanged in behavior.
- R6. Process tracing runs on Ubuntu 22.04 and newer, including `ubuntu-latest` (24.04).

**Packaging and docs**
- R7. `dist/` is rebuilt with the repo's own build and committed; `runs.using` stays `node24`.
- R8. README documents inputs, the `plumery/workflow-telemetry-action@v1` usage example, and a NOTICE section stating derivation from `catchpoint/workflow-telemetry-action` via `step-security`, with changes listed. LICENSE is kept.
- R9. A workflow in the repo exercises the action from `./` on `ubuntu-latest` under ~60 s of CPU, memory and disk load.

### Scope Boundaries

- Not in scope: wiring the action into other `plumery` repos, tagging `v1`, GitHub releases.
- Not in scope: rewriting the stat collector worker or the proc tracer binaries.
- The README's `@v1` example becomes valid when a maintainer tags `v1` after merge; until then callers use the branch ref or a commit SHA.
- Deferred: an `outputs:` block on the action (upstream has none; nothing asked for it).

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Mermaid `xychart-beta` line charts in the summary.** One fenced `mermaid` block per metric with one `line [...]` per series. (session-settled: user-directed — chosen over globadge or any external chart service: no data to third parties.)
- KTD2. **Downsample to <= 100 points by bucket mean.** Split the series into `ceil(n/100)`-sized consecutive buckets and average each; a series of <= 100 points passes through. (session-settled: user-directed — chosen over full-resolution series: Mermaid size limits.) Mean keeps area-like metrics honest; short I/O spikes get smoothed, which is acceptable at a 30-minute job scale.
- KTD3. **Numeric elapsed-time x-axis.** Use `x-axis "Time (min)" 0 --> <elapsed>` (seconds when the job is under 2 min) instead of 100 categorical time labels, which would overlap and bloat the text. Points are evenly sampled, so even spacing on a numeric axis is accurate.
- KTD4. **Legend as text plus a fixed palette.** `xychart-beta` has no legend. Set the palette with `%%{init: {"themeVariables": {"xyChart": {"plotColorPalette": "#c1,#c2"}}}}%%` before `xychart-beta` (palette order matches `line` order; a top-level `plotColorPalette` is silently ignored) and print a one-line legend under each chart naming the color of each series.
- KTD5. **Keep input names for drop-in compatibility.** `save_charts` now toggles the Mermaid metric charts (default `true`); `theme` is kept as a documented no-op because GitHub renders Mermaid in the viewer's theme. Removing them would make existing callers emit "Unexpected input" warnings.
- KTD6. **Use the ubuntu-22 proc tracer binary for Ubuntu major >= 22.** The binary needs glibc >= 2.34 plus `libelf.so.1` and `libz.so.1`, which 22.04 and 24.04 (glibc 2.39) provide; the U5 run confirms the eBPF tracer attaches on the 24.04 kernel.
- KTD7. **Pure chart module.** Put downsampling and Mermaid rendering in `src/mermaidChart.ts` with no `@actions/*` imports, so it is unit-testable with `node:test` against the `tsc` output in `lib/` without adding a test framework.
- KTD8. **Drop StepSecurity-only CI.** Delete `actions_release.yml`, `audit_package.yml`, `auto_cherry_pick.yml`, `claude_review.yml`, `scorecards.yml` (they call `step-security/reusable-workflows` or publish to third parties) and remove `step-security/harden-runner` steps from the kept `build.yml` and `dependency-review.yml`.
- KTD9. **Keep `axios` only for the localhost stat server.** `axios` still talks to the `localhost` stat server; replacing it is out of scope.

### Assumptions

- `comment_on_pr` keeps its upstream default `true` (drop-in behavior); README recommends `false` for noisy long jobs.
- GitHub's Mermaid renderer supports `xychart-beta` with multiple `line` series and the `plotColorPalette` theme variable.

### Risks

| Risk | Mitigation |
|---|---|
| GitHub summary does not render `xychart-beta` | Verification run inspects the rendered summary; stop condition in Goal Capsule |
| Proc tracer fails on 24.04 kernel | Tracer failure is already non-fatal; report result from verification run |
| Bundled `dist/` still carries external hosts from dependencies | Grep `dist/` for non-GitHub hosts and inspect each hit (U4) |

---

## Implementation Units

### U1. Remove subscription check

- **Goal:** R2, R1.
- **Files:** `src/main.ts`
- **Approach:** Delete `validateSubscription()` and its call, the `axios`/`fs` imports it used, and the StepSecurity banner text.
- **Test Scenarios:** Covered by U4 grep (no `stepsecurity` in `src/` or `dist/`) and the U5 run in a private-repo context.
- **Verification:** `grep -ri stepsecurity src dist` returns nothing.

### U2. Mermaid chart module and stat collector rewrite

- **Goal:** R3, R4, R1.
- **Files:** `src/mermaidChart.ts` (new), `src/statCollector.ts`, `src/interfaces/index.ts`, `tests/mermaidChart.test.js` (new), `package.json` (`test` script)
- **Approach:** `downsample(points, max=100)` and `renderLineChart({title, yLabel, series:[{label,color,points}]})` returning a fenced `mermaid` block plus legend line. In `statCollector.ts`, drop `getLineGraph`/`getStackedAreaGraph` and the globadge calls; build five charts (CPU, memory, network I/O read+write, disk I/O read+write, disk size) under the existing headings. Remove `GraphResponse`, `LineGraphOptions`, `StackedArea*` interfaces. Values are rounded to 2 decimals to keep text small. Skip a chart when any of its series is empty (as the current guards do).
- **Patterns:** Gantt rendering in `src/stepTracer.ts` (```` ```mermaid ```` fenced string building).
- **Test Scenarios:**
  - `downsample` with 0, 1, 100 and 101 points; 1000 points yields <= 100 means and preserves the overall mean within rounding.
  - `renderLineChart` output starts with ```` ```mermaid ````, contains `xychart-beta`, one `line [` per series, an `x-axis` numeric range from 0 to elapsed time, and no `NaN`/`undefined`.
  - Series of unequal length are aligned to the shortest.
  - A chart with one empty series is skipped, not rendered.
- **Verification:** `npm test` passes.

### U3. Process tracer on Ubuntu >= 22

- **Goal:** R6, R5.
- **Files:** `src/processTracer.ts`
- **Approach:** `majorVersion >= 22` selects `proc_tracer_ubuntu-22`.
- **Test Scenarios:** Verified on GitHub in U5 (process trace section present on `ubuntu-latest`).
- **Verification:** U5 job summary contains the process trace gantt, or the run log shows why the tracer failed on 24.04 and the PR description reports it.

### U4. CI cleanup, inputs, README, dist rebuild

- **Goal:** R7, R8, R1.
- **Files:** `.github/workflows/*`, `action.yml`, `README.md`, `package.json`, `dist/**`
- **Approach:** Apply KTD8. Update `action.yml` input descriptions and `author`; point `package.json` repository URL at the fork. README: remove StepSecurity banner, update usage to `plumery/workflow-telemetry-action@v1`, inputs table per KTD5, required `permissions` (`actions: read`, plus `pull-requests: write` only for `comment_on_pr`), NOTICE section. Rebuild with `npm ci && npm run all`, then grep `dist/` for `globadge|stepsecurity|thundra|foresight` and list all `https?://` hosts.
- **Test Scenarios:** Host grep shows only GitHub, localhost, and documentation/licence strings embedded in dependencies (no call sites).
- **Verification:** `npm run all` passes and `tests/verify-no-unstaged-changes.sh` is clean after commit.

### U5. Self-test workflow

- **Goal:** R9, verifies R1, R3, R5, R6 on GitHub.
- **Files:** `.github/workflows/telemetry-test.yml` (new), `.github/actions/egress-audit/` (new)
- **Approach:** `pull_request` + `workflow_dispatch`, `ubuntu-latest`, `permissions: actions: read, contents: read`, step `uses: ./` with `metric_frequency: 2`, `comment_on_pr: false`, then ~60 s of load (`stress-ng --cpu --vm --hdd` via apt). For a live egress check, add a dependency-free local JS action `.github/actions/egress-audit` used *before* `./`: its main starts `tcpdump` on DNS queries and TCP SYNs, and its post (which runs after this action's post, since posts run in reverse order) lists queried names and destination IPs in the summary. Runner-agent traffic to GitHub/Azure hosts is expected noise.
- **Test Scenarios:** Run succeeds; summary shows all five metric charts, step trace and process trace; egress audit lists no non-GitHub/Azure names (in particular no `globadge`, `stepsecurity`).
- **Verification:** Inspect the run's job summary.

---

## Verification Contract

| Check | Command / place | Units |
|---|---|---|
| Format, lint, compile, bundle | `npm run all` (note: unquoted `eslint src/**/*.ts` under `/bin/sh` only lints `src/*/*.ts`; also run `npx eslint src/mermaidChart.ts` for the new module) | U1-U4 |
| Unit tests | `npm test` | U2 |
| No external hosts (gate for R1) | `grep -rE "globadge|stepsecurity|thundra|foresight" src dist` empty; every `https?://` call site in `dist/` is GitHub or localhost | U1, U2, U4 |
| No external connections (live) | egress audit section of the U5 job summary | U5 |
| Live run | `telemetry-test` workflow on the PR, job summary inspected | U3, U5 |

## Definition of Done

- All units done and their verification passes.
- R6 is met, or its failure on 24.04 is reported in the PR per the Goal Capsule stop condition.
- `dist/` committed and matches `npm run package` output.
- PR open from `DVX-38/self-hosted-charts` into `main`, not merged, no tags.
- No abandoned experimental code left in the diff.
