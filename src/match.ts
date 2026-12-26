import type { Group, ParsedRobots, Rule } from './parse.ts';

const UNRESERVED = /[A-Za-z0-9\-._~]/;
const encoder = new TextEncoder();
const hex = (byte: number) => `%${byte.toString(16).toUpperCase().padStart(2, '0')}`;

/**
 * Percent-encoding made comparable (RFC 9309 2.2.2): an encoded unreserved character is decoded, other escapes are
 * uppercased, and a character outside ASCII becomes its UTF-8 octets. `/caf%c3%a9`, `/café` and `/caf%C3%A9` are one path.
 */
export function normalizePath(path: string): string {
  let out = '';
  for (let i = 0; i < path.length; i++) {
    const escaped = /^%[0-9A-Fa-f]{2}/.exec(path.slice(i, i + 3));
    if (escaped) {
      const char = String.fromCharCode(parseInt(escaped[0].slice(1), 16));
      out += UNRESERVED.test(char) ? char : escaped[0].toUpperCase();
      i += 2;
      continue;
    }
    const code = path.codePointAt(i)!;
    if (code < 128) out += path[i];
    else {
      const char = String.fromCodePoint(code);
      out += [...encoder.encode(char)].map(hex).join('');
      i += char.length - 1;
    }
  }
  return out;
}

/** Length of a pattern in octets once normalised: what "most specific" counts (RFC 9309 2.2.2). */
export const octetsOf = (pattern: string): number => encoder.encode(normalizePath(pattern)).length;

/** `*` is any sequence of characters, `$` at the end anchors the end of the path (RFC 9309 2.2.3). Matching starts at the first octet and is case sensitive. */
export function patternMatches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith('$');
  const pieces = normalizePath(anchored ? pattern.slice(0, -1) : pattern).split('*');
  const target = normalizePath(path);

  const first = pieces[0]!;
  if (!target.startsWith(first)) return false;
  let position = first.length;
  for (let index = 1; index < pieces.length; index++) {
    const piece = pieces[index]!;
    const last = index === pieces.length - 1;
    if (last && anchored) {
      return target.length - piece.length >= position && target.endsWith(piece);
    }
    const found = target.indexOf(piece, position);
    if (found === -1) return false;
    position = found + piece.length;
  }
  return !anchored || position === target.length;
}

export interface MatchedRule extends Rule {
  octets: number;
}

export interface GroupChoice {
  /** `own`: groups naming the token. `fallback`: groups of another token the engine documents following. `star`: the `*` groups. */
  kind: 'own' | 'fallback' | 'star' | 'none';
  /** The token whose groups apply. */
  token?: string;
  groups: Group[];
}

export interface Verdict {
  allowed: boolean;
  group: GroupChoice;
  /** The rule that decided, absent when nothing matched or the path is /robots.txt. */
  rule?: MatchedRule;
  /** The longest matching rule of the other type, when one lost. */
  beaten?: MatchedRule;
  reason: 'rule' | 'no_matching_rule' | 'no_group' | 'robots_txt';
}

/**
 * The groups a crawler obeys (RFC 9309 2.2.1): every group naming its product token, combined; else the groups of the
 * tokens it documents falling back to, in order; else the `*` groups; else none.
 */
export function chooseGroups(robots: ParsedRobots, token: string, fallbacks: string[] = []): GroupChoice {
  const named = (name: string) => robots.groups.filter((group) => group.agents.includes(name.toLowerCase()));
  const own = named(token);
  if (own.length > 0) return { kind: 'own', token, groups: own };
  for (const fallback of fallbacks) {
    const groups = named(fallback);
    if (groups.length > 0) return { kind: 'fallback', token: fallback, groups };
  }
  const star = named('*');
  return star.length > 0 ? { kind: 'star', token: '*', groups: star } : { kind: 'none', groups: [] };
}

const longest = (rules: MatchedRule[]): MatchedRule | undefined =>
  rules.reduce<MatchedRule | undefined>((best, rule) => (!best || rule.octets > best.octets ? rule : best), undefined);

/** `target` is the path and query of the URL, starting with `/`. */
export function verdictFor(group: GroupChoice, target: string): Verdict {
  // "The /robots.txt URI is implicitly allowed" (RFC 9309 2.2.2).
  if (target.split('?')[0] === '/robots.txt') return { allowed: true, group, reason: 'robots_txt' };
  if (group.kind === 'none') return { allowed: true, group, reason: 'no_group' };

  const matching = group.groups
    .flatMap((candidate) => candidate.rules)
    .filter((rule) => patternMatches(rule.pattern, target))
    .map((rule) => ({ ...rule, octets: octetsOf(rule.pattern) }));
  const allow = longest(matching.filter((rule) => rule.type === 'allow'));
  const disallow = longest(matching.filter((rule) => rule.type === 'disallow'));
  if (!allow && !disallow) return { allowed: true, group, reason: 'no_matching_rule' };

  // The most octets win; on a tie the Allow "SHOULD be used".
  const allowed = !disallow || (allow !== undefined && allow.octets >= disallow.octets);
  return { allowed, group, rule: allowed ? allow : disallow, beaten: allowed ? disallow : allow, reason: 'rule' };
}

/** The path and query a rule is compared with, from a full URL or from a path. */
export function targetOf(input: string): string | undefined {
  const text = input.trim();
  if (text === '') return undefined;
  if (text.startsWith('/')) return text.split('#')[0];
  const url = URL.canParse(text)
    ? new URL(text)
    : URL.canParse(`https://${text}`) && /^[^\s/]+\.[^\s/]+/.test(text)
      ? new URL(`https://${text}`)
      : undefined;
  return url && `${url.pathname}${url.search}`;
}
