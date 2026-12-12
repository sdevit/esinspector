import { describe, expect, it } from 'vitest';
import { isMutatingDevtoolsRequest } from './DevToolsPanel';

describe('DevTools operation safety policy', () => {
  it('allows GET requests without operation mode', () => {
    expect(isMutatingDevtoolsRequest('GET', '/_cluster/health')).toBe(false);
  });

  it.each(['/_search', '/logs-*/_search', '/_count', '/_msearch', '/_field_caps', '/_validate/query', '/_analyze', '/_terms_enum', '/_rank_eval', '/_search_shards', '/_cluster/allocation/explain'])('allows allowlisted read-only POST endpoint %s', path => {
    expect(isMutatingDevtoolsRequest('POST', path)).toBe(false);
  });

  it.each(['PUT', 'PATCH', 'DELETE', 'POST'])('requires operation mode for mutating method %s', method => {
    expect(isMutatingDevtoolsRequest(method, '/my-index/_doc/1')).toBe(true);
  });
});
