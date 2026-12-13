# Inspect 1.3.0 Release Readiness

This document records the browser-level release acceptance contract for Inspect 1.3.0. The release tag must not be created unless all required checks pass on the exact source commit.

## Scope

- Deterministic Elasticsearch 8.15 REST mock used by Playwright; no public third-party cluster or credentials are required.
- Green, Yellow and Red cluster health; empty, large and unassigned-shard data fixtures.
- Cluster connection, overview, index inventory, index details and mappings, Cluster Explorer, Shard Analyzer and active recovery inventory.
- Global proxy create/readback/update/clear, with credentials and URL query/fragment redacted from readback.
- Dialog initial focus, input scrolling, Escape and outside-click dismissal.
- Select popup viewport bounds, Switch checked state, Popover open/dismiss behavior.
- Settings tabs, English/Simplified Chinese switching, light/dark themes, and narrow viewport layout.
- Failure evidence: screenshot, video, Playwright trace, HTML report and JUnit XML.

## Required release gates

- [x] `pnpm install --frozen-lockfile` succeeds.
- [x] Complete Vitest suite (72/72), typecheck, i18n checks, UI source gate (10/10), production build and bundle budget (126.72 KiB gzip / 150 KiB) pass.
- [x] Playwright Chromium browser suite passes (4/4, no skipped tests).
- [x] Playwright report and `test-results` are uploaded by CI even when browser tests fail (artifact upload step uses `if: always()`).
- [x] Mock service is loopback-only, deterministic, and uses no external cluster or secrets.
- [x] Go race tests, vet, formatting and actionlint pass.
- [x] Version metadata in `web/package.json` matches `v1.3.0`.
- [x] Single-binary release smoke test passes for version `1.3.0`.
- [ ] All five cross-platform release archives build; checksums and attestations verify after publication.
- [ ] GitHub Release workflow succeeds for the exact tag commit.

## Browser scenarios

| Area | Acceptance evidence |
|---|---|
| Cluster health | Green, Yellow and Red states rendered after refresh |
| Index inventory | Empty index, large index and index with unassigned shards |
| Index detail | Field mapping tree, mapping JSON and index settings surface |
| Shards / Recovery | Unassigned shard alert, shard inventory and active recovery row |
| Proxy | Save, safe readback, replace and clear; credentials never appear in DOM readback |
| Dialog | Initial focus, scrollable form, Escape and outside-click close |
| Select / Switch / Popover | Popup stays in viewport, selection changes, checked state updates, popover dismisses |
| Settings | Horizontal tabs, language, dark theme, workspace tab and 390px viewport |

## Test boundaries

- The mock validates Inspect's HTTP contract and UI handling; it does not certify a live Elasticsearch cluster, security realm, plugin, license tier, or vendor-specific behavior.
- Playwright runs Chromium on Linux. Native Safari, Firefox, Windows and macOS rendering remain separate platform checks.
- The index row selection is currently exercised through a bubbling DOM click event because the virtualized table row can be unstable under Playwright's scroll-into-view pointer action. This verifies React event wiring but is not equivalent to a hardware pointer E2E; a dedicated stable row hit-target test remains an improvement item.
- Proxy tests validate persisted configuration and redacted readback, not outbound connectivity through a real proxy server.
- No new release tag is created by the CI workflow; release publication requires an explicit `v*` tag.

## Evidence

Record the final commit SHA, CI run, Playwright test totals, bundle size, Go test/race/vet results, release workflow URL, archive checksums and attestation verification here before announcing the release.
