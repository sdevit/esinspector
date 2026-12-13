# Performance Storage Benchmark — Inspect 1.4.0

## Scope and evidence level

This is a repeatable **synthetic storage-layer benchmark**, not a live Elasticsearch, OpenSearch or Easysearch test. It exercises the embedded VictoriaMetrics store directly and does not issue cluster requests.

The workload models 10-second collection for 1, 10 and 50 nodes. Each sample writes 23 metric values across CPU, JVM, GC, search, indexing, thread-pool and filesystem dimensions. The generated history covers approximately 5h55m inside a six-hour query/retention window. The five-minute start margin prevents the oldest synthetic sample expiring while the multi-node benchmark is running.

Run it with:

```bash
INSPECTOR_RUN_STORAGE_BENCHMARK=1 go test ./internal/infrastructure/metrics/embedded \
  -run '^TestSixHourScaleBenchmark$' -count=1 -v
```

The test reports write time, opening and closing all persisted buckets, average bucket reopen time, six-hour query p50/p95 (five measured runs after one warm-up), one-hour query time, recovered sample count after closing and reopening the store, disk bytes, Go heap statistics, process RSS and process CPU time. RSS and CPU are process-wide measurements of the Go test process, not isolated service-only measurements. CPU time sums process threads and can exceed wall-clock time.

## Baseline environment and results

Baseline collected in the Inspect Box Linux environment on 2026-12-13. Values are a single run and should be treated as a reproducible baseline, not a cross-machine performance guarantee.

| Nodes | Samples | Buckets | Write | Reopen all buckets | Avg reopen/bucket | 6h query p50 | 6h query p95 | 1h query | Disk | HeapAlloc | HeapSys | RSS | Process CPU |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 2,130 | 72 | 0.51 s | 0.43 s | 6.0 ms | 0.58 s | 0.59 s | 0.09 s | 17.2 MB | 12.3 MB | 62.2 MB | 38.0 MB | 5.68 s |
| 10 | 21,300 | 72 | 1.07 s | 1.05 s | 14.6 ms | 2.10 s | 2.17 s | 0.33 s | 137.6 MB | 45.1 MB | 183.8 MB | 235.2 MB | 21.13 s |
| 50 | 106,500 | 72 | 2.97 s | 1.61 s | 22.4 ms | 4.91 s | 5.13 s | 0.83 s | 355.5 MB | 107.3 MB | 733.2 MB | 723.1 MB | 49.79 s |

All generated samples were recovered after reopening the store: 2,130 / 21,300 / 106,500. The benchmark's recent in-memory tier is intentionally not used for historical backfill; a regression test ensures old backfilled samples are not pinned in the five-minute hot tier.

## Findings

1. **The 50-node six-hour query is currently expensive.** p95 is 5.13 seconds, versus 0.59 seconds for one node. The current query visits 72 five-minute TSDB buckets.
2. **Bucket lifecycle is measurable overhead.** Reopening all buckets takes 1.61 seconds at 50 nodes (about 22.4 ms per bucket), roughly one-third of the six-hour query p50. This is a clear optimization target, but keeping 72 stores open must be evaluated against memory and file-descriptor costs before adopting a cache.
3. **Raw retention does not scale linearly in disk metadata.** The 50-node workload uses about 355.5 MB for just under six hours. A naive raw-retention extrapolation is roughly 1.44 GB per 24 hours and 10.1 GB per seven days for the same 50-node/10-second workload. These are directional estimates, not capacity promises.
4. **The test process memory is high at 50 nodes.** RSS is about 723 MB and HeapSys about 733 MB. This includes the test harness, generated data and query allocations; it is not a clean measurement of an idle production process. It is sufficient to justify a dedicated memory profile before increasing retention.
5. **One-hour queries are materially cheaper**, but still reach about 0.83 seconds at 50 nodes. The long-range query path and result materialization need profiling, not just bucket-open optimization.

The current 6-hour benchmark is complete, but this is **not a performance acceptance pass**. A 50-node p95 near five seconds is too high to treat the long-range analyzer as finished. Optimize and re-run the same benchmark before expanding raw retention.

## 24-hour / 7-day roll-up proposal (design only)

Do not extend the raw 10-second tier to 24 hours or seven days. Keep a bounded raw window and add two derived tiers:

| Tier | Resolution | Retention | Approx. points per node | Purpose |
| --- | ---: | ---: | ---: | --- |
| Raw | 10 seconds | 6 hours | 2,160 | Recent investigation and fine-grained correlation |
| Roll-up A | 1 minute | 24 hours | 1,440 | Daily trend and comparison |
| Roll-up B | 5 minutes | 7 days | 2,016 | Weekly trend and capacity direction |

### Aggregation contract

- Gauges (CPU, heap occupancy, queue depth, active workers, filesystem availability): persist `min`, `max`, `avg`, `last`, and observed sample count for each node/metric/dimension/window.
- Counters (GC counts/time, search/indexing totals, rejected tasks, filesystem I/O): persist the non-negative delta accumulated during the window, first/last counter values, observed interval count and a reset/gap marker. Never turn a counter reset into a negative rate.
- Keep node identity and bounded dimensions such as thread-pool name and GC collector. Do not introduce unbounded labels from query text, user data or arbitrary request metadata.
- Every roll-up carries expected/observed sample coverage and a quality state (`complete`, `partial`, `gap`, `counter_reset`). Averages and rates must not imply full coverage when samples are missing.
- Long-range queries read only the matching roll-up tier; do not transparently scan raw buckets for a seven-day view.

### Storage and recovery contract

- Keep the existing raw tier isolated. Use one long-lived TSDB per roll-up tier (or coarse daily partitions only if measured cleanup requires them); do not create a directory per minute or per five-minute roll-up window.
- Close a roll-up window only after its end plus a bounded late-sample allowance. Persist a checkpoint only after the roll-up write is durable.
- Make replay after a crash idempotent by stable `(tier, window_start, cluster, node, metric, dimension)` identity and deterministic replacement/deduplication semantics. Verify this against VictoriaMetrics behavior before implementation.
- On restart, replay only uncheckpointed closed windows from the raw tier. If raw data has already expired, expose the missing interval rather than fabricating a roll-up.
- Test exact retention boundaries, late samples, gaps, counter resets, duplicate replay, partial writes, process restart and physical disk cleanup.

### Before implementation

1. Profile the 50-node raw query with CPU and allocation profiles; separate bucket open/close, TSDB scan, sample reconstruction and response serialization.
2. Evaluate 30-minute or 1-hour raw partitions versus a bounded open-store cache. Measure query p50/p95, RSS, file descriptors and expiry lag; retain the current five-minute layout unless the trade-off is demonstrated.
3. Prototype both roll-up tiers with deterministic replay and compare disk growth/query latency against the raw baseline.
4. Set explicit performance and resource budgets from repeatable runs on the supported minimum deployment profile.

No 24-hour or seven-day retention option is implemented by this design document.
