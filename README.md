# ESInspector

ESInspector is a local-first inspection and operations console for Elasticsearch, OpenSearch and Easysearch.

## Features

- Connect clusters using no authentication, Basic Auth or API Key.
- Cluster overview: version, nodes, indices, shards, JVM heap and disk metrics.
- Index explorer with filtering, sortable/configurable columns, per-index field counts and expandable deep-dive details.
- Index profiler: recursively browsable mapping field tree (including object/multi-fields/runtime fields), field-type distribution, index settings, aliases, document/store statistics, indexing/search counters, segment and cache/merge metrics, plus raw mapping JSON.
- Cluster Explorer: node roles and resource pressure, per-node shard placement, cluster settings, and a cluster-wide topology view.
- Shard Analyzer: searchable/filterable primary and replica shard inventory, unassigned reasons, relocating/initializing states, and active recovery stages with file/byte/translog progress.
- Node resource overview.
- Scenario-based baseline inspections for red/yellow cluster health, JVM pressure, unassigned/high shard counts, zero-replica indices, oversized/undersized primary shards and deleted-document ratios.
- Inspection runs persist complete findings, evidence and remediation guidance; historical runs can be expanded and filtered by severity.
- Inspection history persisted in SQLite.
- Guided DevTools console with API path suggestions, request examples, endpoint-aware hints, JSON request bodies, response formatting, status and latency.
- DevTools request history persisted in SQLite; guided mode allows GET and an explicit allowlist of read-only POST APIs.
- Explicit 15-minute operation mode for mutating DevTools requests, with a warning before enabling and a separate per-request confirmation.
- SQLite operation audit log records mutation attempts, request payloads, HTTP status, duration, outcome and confirmation state.
- Single-binary distribution: Umi builds into `.public`, then Go embeds the frontend at compile time.

## Releases and dependency updates

- Dependabot checks GitHub Actions, Go modules and npm dependencies weekly, grouping related updates into pull requests.
- Pushing a `v*` tag runs the release pipeline: frontend/backend validation, cross-compilation and GitHub Release publication.
- Release archives are provided for Linux (amd64/arm64), macOS (amd64/arm64) and Windows (amd64), with a `SHA256SUMS` file.
- To rebuild an existing tagged release, run the **Release** workflow manually and provide its tag.

Create a release by pushing a version tag, for example:

```bash
git tag v1.0.0
git push origin v1.0.0
```

## Development

Requirements: Go 1.22+, Node.js 20+, npm.

```bash
make web
make test
make build
./esinspector
```

The default listener is `127.0.0.1:8080` and the default database is `~/.esinspector/data.db` (database file permissions are restricted to the current user). Cluster credentials are stored in SQLite and are **not encrypted at rest**; protect the database and its backups. Binding to localhost is intentional: the UI has no login, so do not expose it to an untrusted network. To listen on another interface, set `ESINSPECTOR_LISTEN` or pass `-listen` and protect access at the network layer.

## Stack

- Backend: Go, `net/http`, SQLite (`modernc.org/sqlite`).
- Frontend: Umi Max, React, TypeScript, Ant Design.
- Distribution: Umi output `.public/`, embedded by `static.go`.
