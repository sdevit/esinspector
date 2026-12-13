# Inspect 1.4.0 Release Readiness

**Status: approved scope; exact-tag validation pending.**

This record distinguishes completed v1.4.0 functionality from explicitly deferred roadmap work. A green main-branch CI run is necessary but does not substitute for the exact-tag Release workflow and artifact verification.

## Release decision and scope

The release ships the completed performance trend analysis (up to six hours), offline slow-log import/correlation, and opt-in continuous diagnostics/alerting with secure webhook delivery. The release owner has directed publication of this scope. The following work is deferred beyond 1.4.0 and remains incomplete:

- 24-hour/7-day roll-up tiers and long-retention resource budgets.
- Cross-node baseline comparisons and richer anomaly context.
- Sanitized product/version slow-log corpus and live logger-layout verification.
- Safe Operations Preview (typed operation catalog, impact preview, explicit confirmation and immutable audit).
- Live Elasticsearch/OpenSearch/Easysearch version and security-role certification.
- Third-party production webhook endpoint certification.

## Candidate source

- Branch: `main`
- Previous published release: `v1.3.0`
- Target release: `v1.4.0`
- Frontend package metadata: `1.4.0`
- Exact release source commit: to be recorded after version-preparation commit.

## Completed feature scope

- Performance Analyzer history through 6 hours, 2h/6h query windows, Offline Analysis export and node/thread-pool trend analysis.
- Synthetic 1/10/50-node six-hour storage benchmark; new writes use 30-minute buckets and retain compatibility with legacy five-minute bucket data.
- Offline slow-log import for JSON/NDJSON and common Java text formats, redaction, bounded parsing and cautious GC/performance correlation.
- Opt-in scheduled diagnostics, bounded concurrency, timeout/jitter/backoff/cancellation, persistent Pending/Firing/Resolved alert lifecycle, deduplication and secure webhook delivery queue/history.

## Known limitations to disclose

- No live Elasticsearch, OpenSearch or Easysearch version/security-role certification is claimed. Slow-log parser supports documented common formats; arbitrary custom logger layouts and multiline JSON are not certified.
- Six-hour storage benchmark uses synthetic data. The observed test-process RSS is not a production-service memory acceptance result. Raw retention remains capped at six hours; 24-hour/7-day tiers are not implemented.
- No third-party production webhook endpoint has been live-certified. Delivery is at-least-once; receivers should deduplicate by `event_id` / `Idempotency-Key`.
- `INSPECTOR_WEBHOOK_ENCRYPTION_KEY` must be a stable random value of at least 32 bytes and retained across restarts/backups; changing it makes saved webhook URLs unreadable.
- The web UI has no application login/authorization. Remote access requires a trusted authenticated TLS boundary.
- Cluster credentials in SQLite are not encrypted at rest; protect the database, WAL/SHM files and backups.
- Webhook targets are restricted to public HTTPS DNS endpoints on port 443; private-network destinations are intentionally blocked.

## Main-branch evidence

The audited main commit `fd6d965` passed CI, CodeQL and Secret Scan. The release-preparation commit must pass the same workflows before tagging. These development checks do not replace the exact-tag Release workflow.

## Exact-tag release gates

- [x] Deferred work is explicitly identified in the roadmap and release notes.
- [x] `web/package.json` and lockfile are synchronized for version `1.4.0`.
- [x] Changelog moved to dated `1.4.0` heading with upgrade notes and known limitations.
- [x] README and installation/release docs updated for the 1.4.0 release.
- [x] Representative v1.3.0 database upgrade/migration verified using the published v1.3.0 Linux amd64 binary to create the database, then opening it with the v1.4.0 candidate; integrity, new tables, saved cluster and credential fields preserved.
- [ ] Full Release workflow passes on exact tag, including Playwright, Go race/vet, single-binary smoke test and five-platform cross-build.
- [ ] All five archives pass SHA256 verification and archive/architecture checks.
- [ ] SPDX SBOM and SLSA provenance/SBOM attestations verify for all five release archives.
- [ ] Linux amd64 packaged binary passes the release smoke test; other platforms are reported according to actual native execution coverage.

## Upgrade and rollback

Stop Inspect before making a consistent backup of the SQLite database and its `-wal` / `-shm` sidecars. Startup applies compatible schema migrations. A downgrade of the executable does not reverse database migrations; restore the pre-upgrade database backup if rollback is required. A migration check used the actual published v1.3.0 Linux amd64 binary to initialize a fresh v1.3.0 SQLite database, inserted a representative saved cluster, then opened that same database with the v1.4.0 candidate. Startup succeeded, `PRAGMA integrity_check` returned `ok`, expected diagnostic/notification tables were present, and the saved cluster endpoint, username, password and product metadata were preserved. This is a representative schema/data migration test, not a production customer database test.

## Publication evidence

To be completed after the exact-tag workflow succeeds: release workflow URL, source commit, archive SHA256 values, archive inspection, SBOM and attestation verification, and Linux amd64 packaged smoke-test result.
