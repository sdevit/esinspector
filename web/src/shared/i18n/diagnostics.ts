import i18n from './index';
import './features';

type MessageParams = Record<string, unknown> | undefined;

/** Resolve backend semantic message codes; never use English copy as a lookup key. */
export function diagnosticMessage(
  code: string | undefined,
  field: string,
  params: MessageParams,
  fallback: string,
  kind: 'finding' | 'rootCause' | 'recommendation' | 'rule' | 'inspection' = 'finding',
): string {
  if (!code) return fallback;
  const key = `diagnostic.${kind}.${code}.${field}`;
  const translated = i18n.t(key, { ns: 'features', ...(params ?? {}), defaultValue: fallback });
  // Historical inspection snapshots predate message_params. Never show raw
  // interpolation tokens when rendering those records; keep their legacy copy.
  const missingParameter = translated.match(/{{\s*([\w.]+)\s*}}/g);
  if (missingParameter?.some(token => {
    const name = token.slice(2, -2).trim();
    return params?.[name] === undefined || params?.[name] === null;
  })) return fallback;
  return translated;
}
