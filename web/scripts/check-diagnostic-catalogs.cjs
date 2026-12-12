const fs = require('node:fs');
const path = require('node:path');
const locales = ['en-US', 'zh-CN'];
const required = {
  finding: ['CLUSTER_HEALTH_RED','CLUSTER_HEALTH_YELLOW','SHARDS_UNASSIGNED','JVM_HEAP_PRESSURE','THREAD_POOL_REJECTIONS','SHARD_PLACEMENT_SKEW','INSPECTION_HISTORY_CONTEXT','INDEX_WITHOUT_REPLICAS','INDEX_DELETED_DOCS_HIGH','INDEX_PRIMARY_SHARD_LARGE','INDEX_PRIMARY_SHARD_SMALL','PERFORMANCE_NODE_CPU_HIGH','PERFORMANCE_NODE_CPU_ELEVATED','PERFORMANCE_JVM_HEAP_HIGH','PERFORMANCE_THREAD_POOL_CONGESTION','PERFORMANCE_GC_PRESSURE'],
  rule: ['CLUSTER_HEALTH_RED','CLUSTER_HEALTH_YELLOW','SHARDS_UNASSIGNED','JVM_HEAP_PRESSURE','THREAD_POOL_REJECTIONS','SHARD_PLACEMENT_SKEW','INSPECTION_HISTORY_CONTEXT','INDEX_WITHOUT_REPLICAS','INDEX_DELETED_DOCS_HIGH','INDEX_PRIMARY_SHARD_LARGE','INDEX_PRIMARY_SHARD_SMALL','PERFORMANCE_NODE_CPU_HIGH','PERFORMANCE_NODE_CPU_ELEVATED','PERFORMANCE_JVM_HEAP_HIGH','PERFORMANCE_THREAD_POOL_CONGESTION','PERFORMANCE_GC_PRESSURE'],
  rootCause: ['ROOT_CAUSE_ALLOCATION_DISK_WATERMARK','ROOT_CAUSE_ALLOCATION_ALLOCATION_CONSTRAINTS','ROOT_CAUSE_ALLOCATION_ALLOCATION_DISABLED','ROOT_CAUSE_ALLOCATION_SHARD_LIMIT','ROOT_CAUSE_ALLOCATION_ALLOCATION_DECIDER','ROOT_CAUSE_UNASSIGNED_SHARDS','ROOT_CAUSE_JVM_HEAP_PRESSURE','ROOT_CAUSE_THREAD_POOL_REJECTIONS','ROOT_CAUSE_INDEX_NO_REPLICAS','ROOT_CAUSE_SHARD_PLACEMENT_SKEW','ROOT_CAUSE_CONCURRENT_NODE_PRESSURE','ROOT_CAUSE_SHARD_CONCENTRATION_CPU','ROOT_CAUSE_GC_SERVICE_TIME','ROOT_CAUSE_OLD_GC_HIGH_HEAP','ROOT_CAUSE_HEAP_GROWTH_GC','ROOT_CAUSE_HEAP_FORECAST','ROOT_CAUSE_HEAP_TREND','ROOT_CAUSE_INDEX_NODE_HOTSPOT'],
  recommendation: ['RECOMMENDATION_INFERRED','RECOMMENDATION_OBSERVED_CONDITION','RECOMMENDATION_CONFIGURATION_RISK','RECOMMENDATION_CORRELATED_CONDITION'],
};
const fields = { finding: ['title','summary','recommendation'], rule: ['title','description'], rootCause: ['title','description'], recommendation: ['title','action','risk','verification'] };
function get(object, dotted) { return dotted.split('.').reduce((value, key) => value && value[key], object); }
let failed = false;
for (const locale of locales) {
  const catalog = JSON.parse(fs.readFileSync(path.join(__dirname, '../src/shared/i18n/locales', locale, 'features.json'), 'utf8'));
  for (const [kind, codes] of Object.entries(required)) for (const code of codes) for (const field of fields[kind]) {
    const key = `diagnostic.${kind}.${code}.${field}`;
    if (typeof get(catalog, key) !== 'string' || !get(catalog, key).trim()) {
      failed = true;
      process.stderr.write(`${locale}: missing ${key}\n`);
    }
  }
}
if (failed) process.exit(1);
process.stdout.write('Diagnostic message catalogs are complete for en-US and zh-CN.\n');
