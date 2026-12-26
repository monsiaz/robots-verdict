import type { Check, FileLine } from './check.ts';
import { type Agent, RFC } from './engines.ts';
import { chooseGroups, type GroupChoice, type Verdict, verdictFor } from './match.ts';
import { csvText, didYouMean, noteText, pastGoogleLimit, problemText, verdictText } from './messages.ts';
import type { ParsedRobots } from './parse.ts';

export interface Pair {
  agent: Agent;
  target: string;
  verdict: Verdict;
}

/** One verdict per target and per agent, targets in rows. */
export function analyse(robots: ParsedRobots, targets: string[], agents: Agent[]): Pair[][] {
  const groups = agents.map((agent) => chooseGroups(robots, agent.token, agent.fallbacks));
  return targets.map((target) =>
    agents.map((agent, index) => ({ agent, target, verdict: verdictFor(groups[index]!, target) })),
  );
}

const ruleText = (rule: { type: string; pattern: string }) =>
  `${rule.type === 'allow' ? 'Allow' : 'Disallow'}: ${rule.pattern}`;

function groupText(group: GroupChoice, agent: Agent): string {
  const ranges = group.groups.map((part) => verdictText.lines(part.firstLine, part.lastLine)).join(' and ');
  if (group.kind === 'own') return verdictText.groupOwn(agent.token, ranges, group.groups.length > 1);
  if (group.kind === 'fallback') return verdictText.groupFallback(agent.token, group.token!, ranges);
  return verdictText.groupStar(agent.token, ranges);
}

/** "GPTBot may not fetch /section/world: line 234, Disallow: / (1 octet), GPTBot group, lines 233 to 234." */
export function verdictSentence({ agent, target, verdict }: Pair): string {
  const head = `${verdict.allowed ? verdictText.may(agent.token, target) : verdictText.mayNot(agent.token, target)}: `;
  if (verdict.reason === 'robots_txt') return `${head}${verdictText.robotsTxt}.`;
  if (verdict.reason === 'no_group') return `${head}${verdictText.noGroup(agent.token)}.`;
  const group = groupText(verdict.group, agent);
  if (verdict.reason === 'no_matching_rule') return `${head}${verdictText.noRule(group)}.`;

  const rule = verdict.rule!;
  const won = verdictText.won(rule.line, ruleText(rule), rule.octets);
  const beaten = verdict.beaten
    ? `, ${verdictText.over(verdict.beaten.line, ruleText(verdict.beaten), verdict.beaten.octets)}`
    : '';
  const tie = verdict.beaten?.octets === rule.octets ? ` (${verdictText.tie})` : '';
  return `${head}${won}${beaten}${tie}, ${group}.`;
}

/** The verdict in a few words, for a table cell. */
export function shortReason({ verdict }: Pair): string {
  if (verdict.reason === 'robots_txt') return verdictText.short.robotsTxt;
  if (verdict.reason === 'no_group') return verdictText.short.noGroup;
  if (verdict.reason === 'no_matching_rule') return verdictText.short.noRule;
  return verdictText.short.rule(verdict.rule!.line, ruleText(verdict.rule!));
}

/**
 * The file with its line numbers: the group that applies, the line that decided, and what is wrong with a line.
 * `ignoredFrom` is the first line past Google's size limit, from `firstLineIgnoredByGoogle`.
 */
export function fileLines(robots: ParsedRobots, pair: Pair | undefined, ignoredFrom?: number): FileLine[] {
  const chosen = new Set(pair?.verdict.group.groups.map((group) => robots.groups.indexOf(group)));
  return robots.lines.map((line) => {
    const problem =
      line.problem && `${problemText[line.problem]}${line.suggestion ? ` ${didYouMean(line.suggestion)}` : ''}`;
    const ignored = ignoredFrom !== undefined && line.number >= ignoredFrom ? pastGoogleLimit : undefined;
    return {
      number: line.number,
      text: line.text,
      marked: pair?.verdict.rule?.line === line.number,
      inGroup: line.group !== undefined && chosen.has(line.group),
      note: problem ?? ignored,
    };
  });
}

/** What the vendor documents about the bot of a verdict: whether it follows robots.txt at all, fallbacks, delays. */
export function vendorNotes(pair: Pair, robots: ParsedRobots): Check[] {
  const { agent, verdict } = pair;
  const bot = agent.bot;
  if (!bot) return [];
  const notes: Check[] = [];
  const add = (id: string, status: Check['status'], title: string, more: { quote?: string; reason?: string } = {}) =>
    notes.push({
      id: `${id}-${bot.token}`,
      group: 'vendor',
      status,
      title,
      reason: more.reason,
      evidence: more.quote ? [{ kind: 'text', label: noteText.quote, value: more.quote }] : [],
      source: agent.source,
    });
  const quote = bot.robotsQuote;

  if (bot.robots === 'may-ignore') add('may-ignore', 'warn', noteText.mayIgnore(bot.token), { quote });
  if (bot.robots === 'control') add('control', 'info', noteText.control(bot.token), { quote });
  if (verdict.group.kind === 'fallback')
    add('fallback', 'info', noteText.fallback(bot.token, verdict.group.token!), { quote });
  if (bot.fallback === 'search' && verdict.group.kind !== 'own')
    add('fallback', 'info', noteText.unnamedFallback, { quote });
  if (bot.delay) add('delay', 'info', noteText.delay, { reason: bot.delay });
  if (bot.crawlDelay !== undefined && robots.lines.some((line) => line.field === 'crawl-delay'))
    add('crawl-delay', 'info', bot.crawlDelay ? noteText.crawlDelayYes(bot.token) : noteText.crawlDelayNo(bot.token));
  return notes;
}

/** The note to show next to a verdict whose reason is `robots_txt`. */
export const robotsTxtNote: Check = {
  id: 'robots-txt-implicit',
  group: 'vendor',
  status: 'info',
  title: verdictText.robotsTxt,
  evidence: [{ kind: 'text', label: 'RFC 9309:', value: 'The /robots.txt URI is implicitly allowed.' }],
  source: RFC,
};

const csvCell = (value: string) => (/[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value);

/** URLs in rows, agents in columns, plus the deciding line of each cell. */
export function matrixCsv(matrix: Pair[][]): string {
  const tokens = matrix[0]?.map((pair) => pair.agent.token) ?? [];
  const head = [csvText.url, ...tokens.flatMap((token) => [token, `${token} (${csvText.decidedBy})`])];
  const rows = matrix.map((row) => [
    row[0]!.target,
    ...row.flatMap((pair) => [pair.verdict.allowed ? csvText.allowed : csvText.blocked, shortReason(pair)]),
  ]);
  return [head, ...rows].map((row) => row.map(csvCell).join(',')).join('\n');
}
