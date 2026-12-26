// A robots.txt read line by line as RFC 9309 section 2.2 describes it. Pure: no DOM, no network.

export type LineKind = 'user-agent' | 'allow' | 'disallow' | 'sitemap' | 'other' | 'comment' | 'blank' | 'unknown';

export type LineProblem =
  | 'rule_before_group'
  | 'missing_colon'
  | 'unknown_field'
  | 'path_without_slash'
  | 'empty_disallow'
  | 'empty_allow'
  | 'empty_user_agent'
  | 'noindex'
  | 'crawl_delay';

export interface RobotsLine {
  number: number;
  text: string;
  kind: LineKind;
  /** The field name as written, lowercased. */
  field?: string;
  value?: string;
  problem?: LineProblem;
  /** For an unknown field one edit away from a known one: the field that was probably meant. */
  suggestion?: string;
  /** Index of the group the line belongs to. */
  group?: number;
}

export interface Rule {
  type: 'allow' | 'disallow';
  pattern: string;
  line: number;
}

export interface Group {
  /** Product tokens of the group, lowercased; `*` for the group of every other crawler. */
  agents: string[];
  agentLines: number[];
  rules: Rule[];
  firstLine: number;
  lastLine: number;
}

export interface ParsedRobots {
  lines: RobotsLine[];
  groups: Group[];
  sitemaps: string[];
}

// Records a crawler may read without their ending a group (RFC 9309 2.2.4), and extensions engines document.
const OTHER_FIELDS = ['crawl-delay', 'host', 'clean-param', 'content-signal', 'request-rate', 'visit-time', 'noindex'];
const KNOWN_FIELDS = ['user-agent', 'allow', 'disallow', 'sitemap', ...OTHER_FIELDS];

/** The product token of a user-agent line: its leading letters, `_` and `-` (RFC 9309 2.2.1). `googlebot/1.2` is `googlebot`. */
export function productToken(value: string): string {
  const trimmed = value.trim();
  if (trimmed.startsWith('*')) return '*';
  return /^[A-Za-z_-]*/.exec(trimmed)![0].toLowerCase();
}

function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = row[0]!;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const above = row[j]!;
      row[j] = Math.min(above + 1, row[j - 1]! + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonal = above;
    }
  }
  return row[b.length]!;
}

const suggestionFor = (field: string): string | undefined => {
  const compact = field.replace(/[\s_]/g, '-');
  return KNOWN_FIELDS.find((known) => known !== field && (known === compact || editDistance(known, compact) <= 2));
};

const OTHER_PROBLEMS: Record<string, LineProblem | undefined> = { noindex: 'noindex', 'crawl-delay': 'crawl_delay' };

function ruleProblem(field: 'allow' | 'disallow', value: string): LineProblem | undefined {
  if (value === '') return field === 'allow' ? 'empty_allow' : 'empty_disallow';
  return /^[/*]/.test(value) ? undefined : 'path_without_slash';
}

function classify(number: number, raw: string): RobotsLine {
  const text = number === 1 ? raw.replace(/^\uFEFF/, '') : raw;
  const content = text.replace(/#.*$/, '').trim();
  if (content === '') return { number, text, kind: text.trim() === '' ? 'blank' : 'comment' };

  const colon = content.indexOf(':');
  if (colon === -1) return { number, text, kind: 'unknown', problem: 'missing_colon' };
  const field = content.slice(0, colon).trim().toLowerCase();
  const value = content.slice(colon + 1).trim();

  const line = { number, text, field, value };
  if (field === 'user-agent')
    return { ...line, kind: 'user-agent', problem: productToken(value) === '' ? 'empty_user_agent' : undefined };
  if (field === 'allow' || field === 'disallow') return { ...line, kind: field, problem: ruleProblem(field, value) };
  if (field === 'sitemap') return { ...line, kind: 'sitemap' };
  if (OTHER_FIELDS.includes(field)) return { ...line, kind: 'other', problem: OTHER_PROBLEMS[field] };
  return { number, text, kind: 'unknown', field, value, problem: 'unknown_field', suggestion: suggestionFor(field) };
}

/**
 * Groups: one or more `User-agent` lines, then their rules. A `User-agent` line after a rule opens a new group; any
 * other record, blank line or comment in between changes nothing.
 */
export function parseRobots(source: string): ParsedRobots {
  const lines = source.split(/\r\n|\r|\n/).map((raw, index) => classify(index + 1, raw));
  if (lines.at(-1)?.kind === 'blank' && lines.length > 1) lines.pop();
  const groups: Group[] = [];
  let open: Group | undefined;
  let readingAgents = false;

  for (const line of lines) {
    if (line.kind === 'user-agent') {
      if (!open || !readingAgents) {
        open = { agents: [], agentLines: [], rules: [], firstLine: line.number, lastLine: line.number };
        groups.push(open);
        readingAgents = true;
      }
      const token = productToken(line.value!);
      if (token !== '' && !open.agents.includes(token)) open.agents.push(token);
      open.agentLines.push(line.number);
      open.lastLine = line.number;
      line.group = groups.length - 1;
    } else if (line.kind === 'allow' || line.kind === 'disallow') {
      if (!open) {
        line.problem = 'rule_before_group';
        continue;
      }
      readingAgents = false;
      // A rule without a path is ignored: `Disallow:` alone restricts nothing.
      if (line.value !== '') open.rules.push({ type: line.kind, pattern: line.value!, line: line.number });
      open.lastLine = line.number;
      line.group = groups.length - 1;
    }
  }

  return {
    lines,
    groups,
    sitemaps: lines.filter((line) => line.kind === 'sitemap' && line.value).map((line) => line.value!),
  };
}
