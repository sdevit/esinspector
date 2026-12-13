# Performance Analyzer storage

Performance telemetry uses a two-tier, process-local storage design. It does not use SQLite for high-frequency samples and does not require a separately installed database service.

## Tiers and lifecycle

- **Hot tier:** an in-memory buffer retains the latest five minutes for immediate UI reads while the embedded TSDB's normal background flush makes new points searchable.
- **History tier:** VictoriaMetrics `lib/storage` is embedded in the Inspect process and retains up to 6 hours on disk. Data is split into independent five-minute TSDB directories; whole expired buckets are removed by Inspect. The default remains 60 minutes for upgrade compatibility; `-metrics-retention` / `INSPECTOR_METRICS_RETENTION` (legacy `ESINSPECTOR_METRICS_RETENTION` is also accepted) accepts a duration from 5 minutes to 6 hours and is clamped to that range. The 5-minute bucket layout is retained, so a six-hour window contains at most 72 buckets; exact query cutoffs prevent bucket-boundary over-reporting. Disk retention has at most one five-minute bucket of physical overhang, while query results are filtered to the exact configured cutoff.
- **Sampling:** one background collection every 10 seconds per configured cluster, plus an explicit Collect now action.
- **Shutdown/restart:** `MustClose` flushes pending data and releases the storage lock. A new process reopens the same metrics directory and can query persisted samples; the hot buffer starts empty.
- **SQLite:** continues to store cluster configuration, inspection/diagnostic history, rules, DevTools history and operation audit records. Performance samples are not written to SQLite.

The embedded adapter writes a bounded set of Prometheus-style metrics with low-cardinality labels (`cluster_id`, `node_id`, `node_name`, and only the relevant `pool` or `collector`). It uses VictoriaMetrics' storage search/block APIs directly; it does not embed or expose the full MetricsQL/PromQL query engine. Inspect performs the small set of required time-window aggregation and counter-reset handling itself.

`lib/storage.AddRows` has no error return. The adapter therefore serializes batches and compares the storage's public `RowsReceivedTotal` and `RowsAddedTotal` counters to detect rejected rows. Its cache budget is capped for a desktop inspection process rather than inheriting VictoriaMetrics' large server defaults.

Retention is applied at ingestion and query boundaries. Inspect deletes complete five-minute bucket directories as they expire; a partially overlapping bucket may remain on disk for at most one additional bucket, but queries never return samples outside the exact configured cutoff. The hot tier serves a fully covered recent window from memory; the embedded TSDB remains the durable source of truth and is used after restart or whenever the hot window has gaps.

## Slow logs remain separate

`_nodes/stats` contains cumulative counters and gauges, not historical slow-query events. Slow-query analysis must use the separate log ingestion pipeline described in [performance-slow-logs.md](performance-slow-logs.md). CPU, thread-pool rejection, and request totals are never relabeled as slow-query counts.
