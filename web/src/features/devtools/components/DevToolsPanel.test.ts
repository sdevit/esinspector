import { describe, expect, it } from 'vitest';
import { isMutatingDevtoolsRequest, parseConsoleRequest } from './DevToolsPanel';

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

describe('Kibana-style Console request parsing', () => {
  it('parses the active editor request without relying on delayed React state', () => {
    expect(parseConsoleRequest('GET /_cluster/health')).toEqual({ method: 'GET', path: '/_cluster/health', body: '' });
    expect(parseConsoleRequest('POST /logs-*/_search\n{\n  \"query\": { \"match_all\": {} }\n}')).toEqual({ method: 'POST', path: '/logs-*/_search', body: '{\n  \"query\": { \"match_all\": {} }\n}' });
  });
  it('returns null for an incomplete request line', () => { expect(parseConsoleRequest('GET')).toBeNull(); });
});
