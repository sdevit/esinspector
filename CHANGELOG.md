# Changelog

## [Unreleased]

### Added
- Opt-in per-cluster scheduled diagnostics, independent from the 10-second performance sampler, with bounded concurrency, per-run timeout, jitter, exponential backoff and cancellation on cluster deletion/shutdown.
- Persistent Pending → Firing → Resolved alert lifecycle with cluster/rule/entity deduplication, partial-data protection, recovery transitions and bounded SQLite history.
- Encrypted webhook URL configuration, public-DNS/SSRF validation, pinned-IP HTTPS delivery, retry queue, delivery history and test-notification action.
- Diagnostics UI for schedule configuration, alert/event history and webhook delivery status.

### Security
- Webhook URLs are AES-256-GCM encrypted using `INSPECTOR_WEBHOOK_ENCRYPTION_KEY`; only public HTTPS DNS endpoints on port 443 are allowed. Redirects and environment proxies are disabled.

### Documentation
- Added `docs/continuous-diagnostics-alerting-1.4.0.md` and `docs/continuous-diagnostics-alerting-1.4.0.zh-CN.md`.

### Added
- Performance Analyzer history windows up to 6 hours, with 2h/6h queries and extended Offline Analysis evidence export.
- Offline slow-log import for JSON/NDJSON and common Elasticsearch-style Java logs, with normalized events, query-shape fingerprints, literal redaction, top-query summaries and bounded GC/performance correlation.
- Reproducible synthetic 1/10/50-node six-hour storage benchmark and a documented 24-hour/7-day roll-up design proposal.
- GitHub community health files, issue forms, pull request checklist, contribution guide, security policy, support guide, governance and code ownership documentation.
- Apache-2.0 license and project attribution notice.
- CodeQL, Gitleaks and Dependency Review workflows; automatic PR labels.
- Release SBOM generation and artifact provenance / SBOM attestations.
- Installation, upgrade and troubleshooting guides.
- Repository formatting defaults via `.editorconfig` and `.gitattributes`.

### Security
- Offline slow-log import caps file expansion and event counts, removes raw query source and redacts scalar query literals before evidence export.

### Fixed
- Keep historical backfill samples out of the five-minute in-memory hot tier; only recent observations are retained there.

### Changed
- Write new performance history into thirty-minute TSDB buckets for lower query and disk overhead while retaining read/expiry compatibility with existing five-minute bucket data.
- Performance trends now compare node CPU/heap averages, peaks and deltas, expose sample coverage and gaps, and rank thread-pool hotspots with pool-local reset handling.
- README now reflects Inspect 1.2.0 and links to the current contribution, release, installation and troubleshooting documentation.
- CI and Release workflows enforce actionlint, Go formatting, full Go validation and the complete frontend test suite.
- Dependabot now monitors the frontend lockfile under `/web`.

## [1.3.0] - 2026-12-13

### Added
- Playwright browser release gate backed by a deterministic Elasticsearch 8.15 REST mock.
- Browser acceptance coverage for green/yellow/red cluster health, empty and large indices, unassigned shards, index mapping/details, shard inventory and recovery.
- Browser acceptance coverage for proxy save/readback/update/clear with credential redaction, settings tabs, language and theme switching, responsive layout, dialogs, Select, Switch and Popover interactions.
- Release failures retain Playwright screenshots, video, trace, HTML report and JUnit results as workflow artifacts.

### Fixed
- Corrected modal stacking so the dialog surface receives pointer input above its backdrop; connection form submission is covered by a real browser test.

### Changed
- Release and main CI now require the Playwright browser acceptance suite in addition to source-level tests and the single-binary smoke test.

## [1.2.0] - 2026-12-12

### Added
- Structured server-side shard filters with field/operator allowlists and `eq`, `neq`, `contains`, `gt`, `gte`, `lt`, `lte`, and `in` operators.
- Shared virtual-table column order and width preferences alongside visibility settings.
- Shared request lifecycle feedback for Performance, Offline Analysis and Inspection, including retry and refresh affordances.
- AbortSignal propagation for Performance, Inspection and Offline Analysis read queries.

### Changed
- Virtualized Index and Shard tables now share persisted column layout preferences.
- Shard filter expressions use the `filter.<field>.<operator>=<value>` query contract.

### Security
- Server-side shard filter fields and operators are allowlisted; unsupported field/operator combinations and invalid numeric comparisons are rejected.


## [1.1.0] - 2026-12-12

### Added
- Cluster Explorer with node resource views, shard placement and cluster topology.
- Index profiling and storage-map visualization.
- Server-filtered and paginated shard inventory with virtualized rendering and recovery progress.
- Evidence-oriented diagnostics with a versioned rule manifest, persisted reports and root-cause review records.
- Embedded VictoriaMetrics-backed performance history with bounded retention and restart recovery.
- Guided DevTools with read-only request policy, explicit mutation mode, per-request confirmation and audit history.
- Offline Analysis evidence export and local JVM GC log import.
- Simplified Chinese and English UI/diagnostic catalogs.
- Independent Elasticsearch, OpenSearch and Easysearch adapter registrations and centralized outbound request execution.

### Changed
- Frontend architecture and initial JavaScript loading are optimized around feature-level lazy chunks.
- Shard inventory pagination reduces browser payload and rendered DOM; the Elasticsearch-compatible upstream CAT shard response is still collected as a complete snapshot.
- `/api/health` reports the build version instead of a hard-coded development version.

### Compatibility and limitations
- Product-specific adapters still share the compatibility client's operation and response-normalization implementation. No live product/version/security profile is certified by this release candidate.
- SQLite cluster credentials are not encrypted at rest. The database file is created with owner-only permissions; protect database sidecars and backups.
- The web UI has no login or application-level authorization. Keep the listener on loopback or put remote access behind a trusted authenticated TLS boundary.
- Diagnostics are evidence-based hypotheses and recommendations, not proof of root cause.
