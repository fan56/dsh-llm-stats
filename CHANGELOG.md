# Changelog

All notable changes to dsh-llm-stats are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Changed
- Switch license from MIT to Apache 2.0-NC (source-available, No Claude exclusion; see LICENSE).

## [0.10.10] - 2026-12-23

### Added
- **Optional Tier-A `ctx.uiSurface` integration for `dsh-opentui`**: added zero-dependency `src/ui-surface.ts` registering status pill `today` and 3-tab panel `overview`, `/llm-stats ui|panel` command with markdown report fallback, `forPlugin('@aiwayds/dsh-llm-stats')` namespace isolation, and Cordis 4-safe property lookup.

## 0.10.7 (2026-12-15)

### Changed
- **0.3.0-rc.2 wave**: devDependencies exact pins `0.3.0-rc.1` -> `0.3.0-rc.2`; peer ranges unchanged; CI/release host pins and canary PIN moved to `0.3.0-rc.2`; lockfile regenerated from origin/main for the rc.2 closure. Zero runtime/code changes.


## [0.10.0] - 2026-12-07

### Added
- **Sidebar usage panel (web + desktop clients).** A `lib/client.js` classic-script artifact registers the `sidebar.panellist` entry (`LLM 用量`, order 80) and the keyed `main` panel; the page offers the six shipped ranges (day/week/month/3m/6m/12m), token totals with cache hit, model/tool time, TTFT and decode throughput cards, per-day/per-week bars, and the per-model table. Copy is bilingual (zh/en) through the Client locale service; every color reads the `--dsw-alias-*` theme tokens; data loads on first open and manual refresh only — the panel never polls the host.
- **Panel data plane.** `lib/panel-rpc.js` serves exact `/api/llm-stats/report` (`{ range }` → numeric totals/perModel/perDay, weekly fold past 92 days) and `/api/llm-stats/ledger` (`{ steps, earliest }`) routes, registered through `ctx.inject(['connection'])` with the same live store the `/llm-stats` command reads. The `client-request` envelope is validated with the official `clientRequestSchema` when resolvable and a structural fallback otherwise; hosts without a connection service skip registration silently.
- **Tests.** `test/panel-rpc.test.mjs` (8) asserts aggregate values against the upstream `aggregate()`, envelope rejections (415/400/invalid range/unknown range), and the weekly fold; `test/client.test.mjs` (6) asserts the artifact's classic-script shape, sanctioned slot registrations, six-range coverage, theme-token-only styling, bilingual dictionary parity, and the RPC namespace pairing. Full suite 71 pass / 0 fail.

### Changed
- **package.json**: version 0.10.0; `exports` now declares `.` (types+default), `./client`, and `./locale/*.json`; `dsh.client` declares `platform: "web"` with `ui-layout`/`ui-sidebar`/`client-connection` injects; description mentions the sidebar panel.

### Added
- **npm packaged upgrade regression test.** `test/packaged-upgrade.test.mjs` installs the published 0.9.0 baseline in a scratch consumer, packs the repo, then upgrades that consumer to the tarball and asserts the package carries no `preinstall`/`install`/`postinstall` hook, still ships its bundle patch and entry, and leaves the consumer tree untouched — the pnpm 11 `strictDepBuilds` / `ERR_PNPM_IGNORED_BUILDS` class (see dsh-subagent-registry#10). No product change.

### Changed
- **0.2.2-rc.2 wave**: devDeps `@deepseek-ai/dsh-commands` / `dsh-llm` / `dsh-session` exact pins moved `0.2.2-rc.1` → `0.2.2-rc.2`; peer floors (`^3.18.2` / `>=0.2.0-rc.2`) untouched — pre-flight `includePrerelease` already matches the new rc. `package-lock.json` regenerated against registry.npmjs.org (the repo `.npmrc` keeps `legacy-peer-deps=true` / `auto-install-peers=false`, so the stale rc.1 auto-installed peer tower collapses instead of shadowing the closure). One test-exposed fix: `dsh-llm@0.2.2-rc.2` declares the new `@deepseek-ai/dsh-error@0.2.2-rc.2` package as an exact peer, and under legacy-peer-deps peers are no longer auto-installed — three test files failed to load (`ERR_MODULE_NOT_FOUND`); the closure support devDep `@deepseek-ai/dsh-error: "0.2.2-rc.2"` is now pinned explicitly (same pattern as dsh-dcp's closure devDeps). CI's dsh install already resolves newest-of(latest/next) with a prerelease-aware node compare (it adopts `dsh@0.2.2-rc.2` from `next` on its next run); publish.yml likewise already resolves newest-of at runtime. tsc check clean, 57 tests pass / 0 fail, real-host smoke boot PASS.

## [0.9.0] - 2026-11-06

### Changed
- **0.2.2-rc.1 wave verification**: devDeps `@deepseek-ai/dsh-commands` / `dsh-llm` / `dsh-session` exact pins moved `0.2.1-rc.5` → `0.2.2-rc.1`; the dev-only `@deepseek-ai/cordis`/`@deepseek-ai/schemastery` pins moved `4.0.5`/`3.18.5` → `4.1.0`/`3.19.0` (the versions the 0.2.2-rc.1 host closure ships, and what the rc.1 packages peer-demand `~4.1.0`/`~3.19.0`); peer floors (`^3.18.2` / `>=0.2.0-rc.2`) untouched — pre-flight `includePrerelease` already matches. `package-lock.json` regenerated against registry.npmjs.org. CI's dsh install already resolves newest-of(latest/next) with a prerelease-aware compare (it adopts 0.2.2-rc.1 on its next run); publish.yml also resolves at runtime and now uses the same prerelease-aware compare (its leftover `sort -V` decision — which would diverge from prerelease-aware order once a stable lands on `latest` — is replaced; see below). Zero source changes — tsc check clean, 57 tests pass / 0 fail against the 0.2.2-rc.1 closure, real-host smoke boot PASS.
- **publish.yml picks the host closure with ci.yml's prerelease-aware compare** — the leftover `sort -V` decision (which ranks an rc above a same-version stable once one lands on `latest`) is replaced by the same node comparator ci.yml uses, so the release gates against exactly the closure CI installs. Review hardening on top: the rc segments compare NUMERICALLY per dot segment (`rc.10` > `rc.2` — the plain string compare would pick the OLDER rc once an index reaches two digits; latent only, `latest` has always been a stable, and the pre-existing ci.yml copies keep the string form, so the two agree in practice today).
- **0.2.1 wave verification**: devDeps `@deepseek-ai/dsh-commands` / `dsh-llm` / `dsh-session` exact pins moved `0.2.0-rc.2` → `0.2.1-rc.2`; the dev-only `@deepseek-ai/cordis`/`@deepseek-ai/schemastery` pins moved `4.0.4`/`3.18.4` → `4.0.5`/`3.18.5` (the versions the rc.2 host closure ships, and what the rc.2 packages peer-demand); peer floors (`^3.18.2` / `>=0.2.0-rc.2`) untouched. Added the family-standard `.npmrc` (`legacy-peer-deps=true`, same as dsh-topics-memory/dsh-vault). CI dsh install restored to newest-of(latest/next) runtime resolution (reverting the 2026-10-17 pin); publish.yml already resolves at runtime. Zero source changes — tsc check clean, 57 tests pass / 0 fail against the 0.2.1-rc.2 closure, real-host smoke boot PASS.
- **Raise dsh host floor to 0.2.0-rc.2** (dev pins on `dsh-commands` / `dsh-llm` / `dsh-session`, peer floor `dsh-llm >= 0.2.0-rc.2`, lockfile regenerated against registry.npmjs.org). cordis 4.0.4 / schemastery 3.18.4 pins stay put; zero source changes — 0.2.0 is a digestion wave (no export removals, no compile-level breaks).
- **dsh closure moved to 0.1.7-rc.1** (dev pins on `dsh-commands` / `dsh-llm` / `dsh-session`, peer floor `dsh-llm >= 0.1.7-rc.1`, READMEs updated). cordis 4.0.4 / schemastery 3.18.4 ride along in devDependencies to satisfy the new line's peers. No source changes were needed; the `estimate` adoption is intentionally out of scope for this round.
- **Plugin Manager metadata.** Added `icon.svg` and `locale/{en,zh}.json` (`meta.title`/`meta.description` per the official `readPluginMeta` contract); `package.json` now declares the `icon` and ships both in the tarball.

## [0.6.0] - 2026-09-11

### Changed
- **dsh closure moved to 0.1.5-rc.2** (dev pins, peer floors, locks).
- **TTFT is read from the embedded attempt streams.** V3 `assistant/attempt` and `assistant/message` settlements carry `AssistantStreamRecord[]` with the original chunk timestamps; the fold delegates to the official `assistantStreamFirstTokenTime` reader. The legacy synthetic-chunk path remains for pre-V3 packed-run logs.
- Backfill passes `assistant/attempt` rows through and discovers `session.v3.jsonl[.zstd]` artifacts (current generation first).


## [0.5.1] - 2026-09-05

### Fixed
- **Orphaned crash leftovers no longer accumulate forever** — `compact.lock.stale-*` takeover dirs (renamed aside and never revisited) and `.baseline.jsonl.tmp-<pid>` staging files whose writer pid is dead are swept at store open; live-pid tmp files and a healthy lock are left untouched.

### Changed
- Clean-uninstall documentation (Uninstall sections in both READMEs) and an uninstall leg in the boot smoke asserting `dsh plugin remove` reconciles the profile tree back to stock.
