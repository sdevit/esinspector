# Slow query analysis data path

Elasticsearch-compatible `_nodes/stats` does **not** expose historical slow-query events. ESInspector therefore does not infer slow queries from node CPU, thread-pool counters, or request totals.

The supported ingestion architecture is:

1. Enable index-level search and/or indexing slow logs using the cluster's supported `index.search.slowlog.*` and `index.indexing.slowlog.*` settings. Thresholds and logger formats vary by Elasticsearch/OpenSearch/Easysearch version; apply them deliberately because verbose slow logging adds I/O and can expose query metadata.
2. Ship node log files with an agent such as Filebeat, Fluent Bit, or Vector. Parse the emitted JSON/plain-text fields into a normalized event: timestamp, cluster, node, index, shard, operation, took, source/query, and logger level.
3. Send normalized events to a dedicated slow-log store/ingest adapter. Preserve source event IDs and timestamps, redact credentials and sensitive query literals, and enforce bounded retention.
4. Aggregate by index, node, operation, query fingerprint and time bucket. Do not treat a missing slow-log stream as zero slow queries; surface ingestion health and last-event time.

The current Performance Analyzer first phase implements node metric sampling and time-series storage only. Slow-log ingestion, parsing, fingerprinting, and top-query aggregation remain a separate follow-up; the UI/API do not fabricate slow-query metrics.
