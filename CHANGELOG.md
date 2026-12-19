# Changelog

## [2.3.0] - 2026-12-19

### Added
- Added synchronized Performance small multiples for CPU, heap, GC time delta and thread-pool queue with a shared time axis, zoom window and incident cursor.
- Added cross-page incident navigation from Slow Log and GC Pause evidence into Performance, preserving the selected time window and showing nearby node samples.
- Added dense Node Explorer inventory for large clusters with sorting by JVM heap, CPU, disk, uptime, thread-pool queue, rejections and node name.
- Added focused treemap navigation for small index tiles, allowing small indices to be re-laid out without losing the full-map context.
- Added a full-screen DevTools workspace with a side-by-side request editor and response view, floating recent-request and audit popovers, and a compact floating copy-response action.

### Changed
- Completed a product-wide UI consistency pass across shared surfaces, navigation, tables, node inventory, storage map, Performance, Offline Analysis and DevTools.
- Standardized dark/light theme surfaces for shared tables and controls; corrected index table background and width behavior and treemap theme inheritance.
- Replaced high-cardinality node cards with a sortable, filterable dense table and added explicit handling for unavailable node metrics.
- Moved DevTools request actions alongside the request editor and secondary response/history actions into contextual floating controls.
- Reworked the top navigation surface to avoid unwanted content bleed-through and refined responsive workspace layouts.
- Updated English and Simplified Chinese UI copy and strengthened UI-quality and browser regression checks.

### Fixed
- Corrected node uptime display and sorting, including unavailable metric handling rather than presenting missing measurements as zero.
- Corrected treemap small-tile navigation and active application theme detection.
- Corrected dark-theme table contrast, table fill behavior and DevTools layout/scroll interaction.
- Preserved incident time-window context while navigating between Offline Analysis and Performance.

### Known limitations
- Browser acceptance uses deterministic Elasticsearch-compatible fixtures; it does not constitute live certification for every Elasticsearch, OpenSearch or Easysearch version, plugin combination or security-role profile.
- UI review and automated coverage target the supported desktop and narrow viewport breakpoints; they do not replace manual validation on every browser, operating system, display scale or assistive technology.
- Runtime Profile remains a lightweight read-only monitor, not a full pprof capture/analysis interface. Process RSS is currently populated on Linux only.
- The web UI has no application login/authorization. Remote access requires a trusted authenticated TLS boundary. Cluster credentials in SQLite are not encrypted at rest.

## [2.2.0] - 2026-12-14

### Added
- Added Node Explorer as a dedicated cluster page with node inventory, roles, JVM heap/CPU/disk pressure, thread-pool activity, queue depth and rejected-task counters.
- Added bilingual Node Explorer labels, loading/error/empty states, node search and refresh interaction.

### Changed
- Improved DevTools with a prominent run control, editor formatting, Copy as cURL and theme-aware editor presentation.
- Reworked Index Storage Map tile presentation and detail inspection into a themed side drawer.
- Standardized refresh actions as accessible icon-only controls and refined Settings action alignment and save labeling.
- Improved shard table column alignment and index table sorting, including natural index-name ordering, stable null placement and accessible sort state.
- Improved Performance node comparison and Offline Analysis navigation with clearer tab-based workflows.
- Refined shared input, data-grid and workspace styling while maintaining Chinese and English localization.

### Fixed
- Corrected index table sorting so the displayed rows follow the selected sort direction and field.
- Improved table layout consistency and dark-theme behavior across the updated workflows.

### Known limitations
- Node Explorer and other live cluster views use the existing Elasticsearch-compatible APIs; this release does not claim live certification against every Elasticsearch, OpenSearch or Easysearch version/security-role combination.
- Runtime Profile remains a lightweight monitor, not a full pprof capture/analysis interface. Process RSS is currently populated on Linux only.
- The web UI has no application login/authorization. Remote access requires a trusted authenticated TLS boundary; cluster credentials in SQLite are not encrypted at rest.

## [2.1.0] - 2026-12-14

### Added
- Runtime Profile page and `GET /api/runtime/profile` endpoint for live process resource monitoring, including Go heap/runtime memory, goroutines, GC counters, allocation rate and process CPU; enabled by default with a production-only opt-out.
- Bilingual Runtime Profile documentation and UI, with two-second active-page sampling and a bounded 60-sample in-memory history.

### Changed
- Reworked Index Storage Map rendering to use a distinct multi-color palette and canvas-based drawing, preserving storage-proportional tile areas while improving large-index responsiveness.
- Replaced recursive treemap construction with an iterative layout algorithm to avoid deep recursion and reduce large-catalog rendering risk.
- Improved index health presentation with clear green/amber/red status indicators and corrected dark-theme handling for the storage-map detail popup.

### Fixed
- Prevented the storage-map visualization from relying on a low-contrast gradient and corrected popup theme inheritance in dark mode.
- Improved responsiveness when rendering large index collections and added a 50,000-index stress acceptance test.

### Known limitations
- Process RSS is currently reported on Linux; other operating systems continue to expose Go runtime memory metrics but report RSS as unavailable.
- Runtime Profile is a lightweight live monitor, not a full pprof capture/analysis interface. It does not expose raw heap dumps, goroutine stacks or pprof control endpoints.
- The web UI has no application login/authorization. Remote access requires a trusted authenticated TLS boundary.

## [2.0.0] - 2026-12-14

### Added
- Kibana Console-style DevTools editor powered by Monaco, with REST endpoint, URL parameter, dynamic index and Elasticsearch Query DSL completion, syntax highlighting, formatting and keyboard shortcuts.
- Self-hosted Monaco editor assets embedded with the application so Console works without a public CDN or internet access.

### Changed
- Standardized the application data root to `inspect` under the operating-system application data directory; SQLite, embedded performance metrics and frontend preference storage now use the Inspect namespace.
- Refined the workspace shell, dialogs, Settings navigation, Index Storage Map, Shard Analyzer, inspection feedback and diagnostics presentation, with consistent Chinese/English localization.
- Updated cluster inspection request handling and UI feedback for more predictable cancellation and failure reporting.

### Fixed
- Added exclusive process ownership for the embedded VictoriaMetrics directory. A second Inspect process can no longer prune buckets while another process has VictoriaMetrics background watchers attached, avoiding the fatal missing-bucket disk-space panic.
- Added regression coverage for duplicate metrics-store opens and lock release after shutdown.

### Upgrade notes
- The default data directory changed from the legacy `.esinspector` location to the platform-specific `inspect` application-data directory. No automatic data migration is performed. Existing test data remains in the old directory; to continue using it, stop Inspect and explicitly point the new binary at the old root with `-data-dir` (or copy a consistent backup while Inspect is stopped). The old `ESINSPECTOR_*` environment-variable names are not supported; use the documented `INSPECTOR_*` names.
- Frontend preferences use the `inspect-preferences` key; preferences stored under the previous key are not imported.
- Only one Inspect process may use a given `performance-metrics` directory at a time. Stop the other process or configure a separate data root before starting another instance.
- Keep `INSPECTOR_WEBHOOK_ENCRYPTION_KEY` stable (random, at least 32 bytes) and retain it across restarts and backups; changing it makes previously encrypted webhook URLs unreadable.
- Before upgrading, stop Inspect and back up `data.db` together with its `-wal` / `-shm` sidecars. SQLite schema migrations are not reversed by downgrading the executable.

### Known limitations
- DevTools currently executes one Console request at a time. Multi-request batch execution and Mapping-field-aware completion are not implemented; index-name completion and Query DSL structure/value suggestions are supported.
- Elasticsearch, OpenSearch and Easysearch live version/security-role certification is not claimed. Arbitrary custom slow-log logger layouts and multiline JSON are not certified.
- Performance history remains capped at six hours; 24-hour/7-day roll-up tiers and formal production resource budgets remain deferred.
- No third-party production webhook endpoint has been live-certified. Delivery is at-least-once; receivers should deduplicate by `event_id` / `Idempotency-Key`.
- The web UI has no application login/authorization. Remote access requires a trusted authenticated TLS boundary.
- Cluster credentials in SQLite are not encrypted at rest; protect the database, WAL/SHM files and backups.

### Documentation
- Added the Inspect UI development standards, including shared component rules and the Kibana Console editor expectations.

## [1.4.0] - 2026-12-13

### Added
- Performance Analyzer history up to 6 hours, 2h/6h query windows, extended Offline Analysis export, per-node CPU/heap trends, sample coverage/gaps and thread-pool hotspot analysis.
- Synthetic 1/10/50-node six-hour storage benchmark and documented 24-hour/7-day roll-up design; the longer-retention roll-up tiers are not implemented.
- Offline slow-log import for JSON/NDJSON and common Elasticsearch-style Java text logs, with normalized events, query-shape fingerprints, literal redaction, bounded parsing and cautious GC/performance correlation.
- Opt-in per-cluster scheduled diagnostics, independent from the 10-second performance sampler, with bounded concurrency, timeout, jitter, exponential backoff and cancellation.
- Persistent Pending → Firing → Resolved alert lifecycle with deduplication, partial-data protection, recovery transitions and bounded SQLite history.
- Encrypted webhook URL configuration, public-DNS/SSRF validation, pinned-IP HTTPS delivery, retry queue, delivery history and test-notification action.
- Diagnostics UI for schedule configuration, alert/event history and webhook delivery status.

### Changed
- Write new performance history into thirty-minute TSDB buckets for lower query and disk overhead while retaining read/expiry compatibility with existing five-minute bucket data.
- Performance trends compare node CPU/heap averages, peaks and deltas, expose sample coverage and gaps, and rank thread-pool hotspots with pool-local reset handling.
- CI and Release workflows enforce actionlint, Go formatting, full Go validation and the complete frontend test suite.

### Security
- Offline slow-log import caps file expansion and event counts, removes raw query source and redacts scalar query literals before evidence export.
- Webhook URLs are AES-256-GCM encrypted using `INSPECTOR_WEBHOOK_ENCRYPTION_KEY`; only public HTTPS DNS endpoints on port 443 are allowed. Redirects and environment proxies are disabled.

### Upgrade notes
- Back up the SQLite database and its `-wal` / `-shm` sidecars while Inspect is stopped before upgrading. Startup applies compatible schema migrations; downgrading the executable does not reverse database migrations.
- Existing clusters remain opt-in disabled for scheduled diagnostics. Configure a stable random `INSPECTOR_WEBHOOK_ENCRYPTION_KEY` (at least 32 bytes) before configuring webhook destinations; retain it across restarts and backups.
- Performance retention remains capped at six hours. The 24-hour/7-day roll-up tiers and Safe Operations Preview are deferred.

### Known limitations
- Elasticsearch, OpenSearch and Easysearch live version/security-role certification is not claimed. Slow-log support covers common formats; arbitrary custom logger layouts and multiline JSON are not certified.
- The 50-node storage benchmark is synthetic; its test-process RSS is not a production memory acceptance result. Formal resource budgets and cross-node baseline comparisons remain future work.
- No third-party production webhook endpoint has been live-certified. Delivery is at-least-once; receivers should deduplicate by `event_id` / `Idempotency-Key`.
- The web UI has no application login/authorization. Remote access requires a trusted authenticated TLS boundary.
- Cluster credentials in SQLite are not encrypted at rest; protect the database, WAL/SHM files and backups.

### Documentation
- Added performance trend, slow-log analysis and continuous diagnostics/alerting guides in English and Simplified Chinese, plus the 1.4.0 release-readiness record.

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
