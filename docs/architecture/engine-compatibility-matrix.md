# Search Engine Compatibility Matrix

This matrix separates implementation coverage from verified compatibility. Shared REST paths do not imply that every release, security plugin, role or field is equivalent.

## Current adapter status

| Distribution | Adapter selected | Automated unit coverage | Live contract status |
| --- | --- | --- | --- |
| Elasticsearch | `engines/compat` | API parsing, routing, registry selection | Not yet run against a live target |
| OpenSearch | `engines/compat` | Product identification and registry selection | Not yet run against a live target |
| Easysearch | `engines/compat` | Product identification, explicit override and registry selection | Not yet run against a live target |

All three currently use the same Elasticsearch-compatible REST adapter. There are not yet product-specific implementations for OpenSearch or Easysearch. Do not interpret registry registration or unit tests as a complete version compatibility guarantee.

## Live read-only contract test

The optional integration test runs the same operations against each configured distribution: root identity, cluster overview, index inventory/detail, node metrics, shard/recovery/settings inventory, one allocation explanation when an unassigned shard exists, and a read-only DevTools request.

Configure one or more endpoints and run:

```bash
INSPECTOR_TEST_ELASTICSEARCH_URL=http://127.0.0.1:9200 \
INSPECTOR_TEST_OPENSEARCH_URL=http://127.0.0.1:9201 \
INSPECTOR_TEST_EASYSEARCH_URL=http://127.0.0.1:9202 \
go test ./internal/engines/compat -run TestLiveEngineCompatibility -v
```

Optional per-target variables use the same prefix plus `_AUTH_TYPE`, `_USERNAME`, `_PASSWORD`, `_API_KEY`, and `_INSECURE_SKIP_VERIFY`. `AUTH_TYPE` accepts the same `none`, `basic` and `api_key` values as saved cluster connections. Use disposable test clusters and read-only credentials. The test does not create indices or mutate cluster settings.

## Release certification still required

For each supported product/version, record the exact image/version, security configuration and test result. At minimum validate endpoint availability and permissions for `/_cluster/health`, `/_cluster/stats`, `/_nodes/stats`, `/_cat/indices`, `/_cat/shards`, `/_cat/recovery`, `/_cluster/settings`, index mapping/settings/aliases/stats, `/_cluster/allocation/explain`, and DevTools read-only execution. Add adapter-specific fixtures for response differences before shipping product-specific behavior.
