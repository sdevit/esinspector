# Inspect 1.4.0 Release Readiness

**Status: NOT READY — release tag intentionally withheld.**

This document records the release audit for the current 1.4.0 development line. A green main-branch CI run is necessary but does not override unfinished roadmap scope or the release workflow's exact-version gate.

## Candidate source

- Branch: `main`
- Audited commit: `0e5c7f21401390594b811280e2c9c3a5316d9274`
- Previous published release: `v1.3.0`
- Frontend package metadata: `1.3.0` (intentionally not bumped before release scope approval)
- Release tag: **not created**

## Completed feature scope

- Performance Analyzer history through 6 hours, 2h/6h query windows, Offline Analysis export and node/thread-pool trend analysis.
- Synthetic 1/10/50-node six-hour storage benchmark and 24h/7d roll-up design proposal. Benchmark is synthetic; 24h/7d roll-up is not implemented.
- Offline slow-log import for JSON/NDJSON and common Java text formats, redaction, bounded parsing and cautious GC/performance correlation. Parser is fixture-tested, not a product/version certification.
- Opt-in scheduled diagnostics, bounded concurrency, timeout/jitter/backoff/cancellation, persistent Pending/Firing/Resolved alert lifecycle, deduplication and secure webhook delivery queue/history/test action.

## Release blockers / scope decisions

The following roadmap items remain unchecked. The release owner must either complete them or explicitly approve deferring them from 1.4.0 and update the roadmap/release notes before the version is tagged.

- [ ] Profile remaining 50-node memory use and establish formal query/resource budgets.
- [ ] Implement and test the 24-hour/7-day roll-up tiers, including aggregation, coverage, reset, replay, recovery and cleanup.
- [ ] Add cross-node baseline comparisons and richer anomaly context.
- [ ] Add a sanitized product/version slow-log fixture corpus and live-verified logger-layout matrix.
- [ ] Implement the planned Safe Operations Preview scope (typed operation catalog, impact preview, explicit confirmation and immutable audit), or explicitly defer it from 1.4.0.
- [ ] Decide whether live Elasticsearch/OpenSearch/Easysearch certification is a release requirement. Current matrix records all three as not live verified; their adapters share the compatibility implementation and synthetic root-identity fixtures only.

## Known limitations to disclose

- No live Elasticsearch, OpenSearch or Easysearch version/security-role certification is claimed.
- Slow-log parser supports documented common formats; arbitrary custom logger layouts and multiline JSON are not certified.
- Six-hour storage benchmark uses synthetic data. The observed test-process RSS is not a production-service memory acceptance result.
- 24-hour/7-day long-retention tiers are design-only; configured raw retention remains capped at six hours.
- Webhook delivery is tested with deterministic local fixtures; no third-party production endpoint has been live-certified. Delivery is at-least-once; receivers should deduplicate by `event_id` / `Idempotency-Key`.
- `INSPECTOR_WEBHOOK_ENCRYPTION_KEY` must be a stable random value of at least 32 bytes and retained across restarts/backups; changing it makes saved webhook URLs unreadable.
- The web UI has no application login/authorization. Remote access requires a trusted authenticated TLS boundary.
- Cluster credentials in SQLite are not encrypted at rest; protect the database, WAL/SHM files and backups.
- Webhook targets are restricted to public HTTPS DNS endpoints on port 443; private-network destinations are intentionally blocked.

## Existing main-branch evidence

All checks below refer to the exact audited commit above:

- [x] CI: [run 49099373271](https://github.com/sdevit/esinspector/actions/runs/49099373271) — success.
- [x] CodeQL: [run 49099373263](https://github.com/sdevit/esinspector/actions/runs/49099373263) — success.
- [x] Secret Scan: [run 49099373272](https://github.com/sdevit/esinspector/actions/runs/49099373272) — success.
- [x] Local Go tests, race tests, vet, build and actionlint passed on the audited feature set.
- [x] Frontend typecheck, i18n checks, UI quality, complete Vitest suite, production build, bundle budget and Playwright passed on the audited feature set.

These are development CI checks, **not** the tagged Release workflow. The Release workflow has not yet built the five archives or generated release checksums, SBOM and attestations for 1.4.0.

## Required gates before tagging

- [ ] Release scope decisions above are resolved and the roadmap accurately reflects any deferrals.
- [ ] `web/package.json` and `web/pnpm-lock.yaml` version metadata match the chosen final SemVer version.
- [ ] Changelog entries are moved from `Unreleased` to a dated `1.4.0` heading and include upgrade notes and known limitations.
- [ ] README, installation guide and release process point to the correct current version after publication.
- [ ] SQLite upgrade/migration test is run from a copy of a representative 1.3.0 database; backup and rollback limitations are documented.
- [ ] Full Release workflow validation passes on the exact candidate tag, including Playwright, Go race/vet, single-binary smoke test and five-platform cross-build.
- [ ] Downloaded archives pass SHA256 verification and archive/architecture checks.
- [ ] SPDX SBOM and SLSA provenance/SBOM attestations verify for all five release archives.
- [ ] Linux amd64 packaged binary passes the release smoke test; other platforms are reported according to actual native execution coverage.

## Release decision

Do not create `v1.4.0` while the blockers/scope decisions and tagged release gates above remain unresolved. Once scope is approved, bump version metadata, run the exact-tag release workflow, verify every published asset and then record the evidence here.
