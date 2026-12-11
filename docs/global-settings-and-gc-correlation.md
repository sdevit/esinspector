# Global settings and GC/performance correlation

## Global settings

- Application-wide outbound proxy is persisted in the SQLite `app_settings` table (`proxy_url`).
- The proxy is applied to every new Elasticsearch/OpenSearch/Easysearch HTTP client, including background performance collection.
- Supported URL schemes: HTTP, HTTPS, SOCKS5 and SOCKS5H. An empty value removes the application override and restores `HTTP_PROXY` / `HTTPS_PROXY` environment behavior.
- The proxy URL is never returned by the settings API, because it may contain credentials. The SQLite database is created with owner-only file permissions; protect the data directory accordingly.
- Proxy changes affect newly constructed clients. Existing in-flight requests are not interrupted. The saved proxy is loaded on process startup.
- Theme (light/dark/system), layout density and sidebar preference are browser-local preferences; they are not shared across server users.

## Request latency telemetry

Performance collection now requests `_nodes/stats/.../indices` and stores cumulative search query count/time and indexing operation count/time alongside existing node telemetry. Average service time is derived from adjacent counter deltas:

- Search average = delta `search.query_time_in_millis` / delta `search.query_total`.
- Indexing average = delta `indexing.index_time_in_millis` / delta `indexing.index_total`.

These are node-level aggregate average service times per operation, not request p95/p99 latency and not end-to-end client latency. Counter resets and missing counters are not interpreted as zero. Existing metric storage retains the counters as time series, so the new metrics survive process restarts.

## GC correlation

The GC parser estimates allocation rate between adjacent GC events as `max(0, current.heap_before - previous.heap_after) / elapsed_seconds`. It only emits an estimate when both heap values and comparable wall-clock timestamps or JVM uptime are present. This is a rough inter-GC heap growth estimate, not an exact JVM allocation counter; it can undercount allocations reclaimed by concurrent collectors or affected by unrelated heap changes.

Imported GC events are held in the browser session and scoped to the selected cluster. A file is associated with a node only when its filename contains the node name or node ID. Events with wall-clock timestamps are aligned to the nearest node performance sample within 30 seconds. Events containing only JVM uptime are deliberately excluded from wall-clock correlation. Timestamps without an explicit zone are interpreted by the browser runtime as local time; verify the JVM host and browser time zones before relying on alignment.

The GC overhead estimate is total parsed pause time divided by the wall-clock span between the first and last timestamped pause in that file. It is a diagnostic estimate, not a continuous duty-cycle measurement when the log is partial or has gaps. Heap occupancy is sampled telemetry near each event; it is not a measurement taken at the exact pause boundary. Search service time shown beside events is derived from the adjacent cumulative counter samples bracketing the nearest telemetry observation. It is an interval-level average, not a per-request latency sample or a true p95/p99 measurement. Temporal correlation is evidence for investigation, not proof of causality.
