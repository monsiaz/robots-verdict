import assert from 'node:assert/strict';
import { test } from 'node:test';
import { agentFor } from '../src/engines.ts';
import { analyse, fileLines, matrixCsv, shortReason, vendorNotes, verdictSentence } from '../src/explain.ts';
import { parseRobots } from '../src/parse.ts';

const FILE = `User-agent: *
Disallow: /private/
Allow: /private/public$

User-agent: GPTBot
Disallow: /

User-agent: googlebot
Allow: /private/press/
Disallow: /private/
Crawl-delay: 2

User-agent: Googlebot
Disallow: /tmp/
`;
const robots = parseRobots(FILE);
const pair = (token: string, target: string) => analyse(robots, [target], [agentFor(token)])[0]![0]!;

test('the verdict sentence names the line, the rule, its octets and the group, and its rule line agrees with the listing', () => {
  const blocked = pair('GPTBot', '/section/world');
  assert.equal(
    verdictSentence(blocked),
    'GPTBot may not fetch /section/world: line 6, Disallow: / (1 octet), GPTBot group, lines 5 to 6.',
  );
  const marked = fileLines(robots, blocked).filter((line) => line.marked);
  assert.deepEqual(
    marked.map((line) => [line.number, line.text]),
    [[6, 'Disallow: /']],
  );
  assert.equal(shortReason(blocked), 'line 6: Disallow: /');
});

test('a longer Allow is shown over the Disallow it beats, in merged groups', () => {
  assert.equal(
    verdictSentence(pair('Googlebot', '/private/press/a')),
    'Googlebot may fetch /private/press/a: line 9, Allow: /private/press/ (15 octets), over line 10, Disallow: /private/ (9 octets), Googlebot group, lines 8 to 10 and lines 13 to 14 (merged).',
  );
});

test('a documented fallback is named: Applebot follows the Googlebot group, Googlebot-Image too', () => {
  const apple = pair('Applebot', '/tmp/x');
  assert.equal(apple.verdict.allowed, false);
  assert.match(
    verdictSentence(apple),
    /no Applebot group: its vendor applies the Googlebot group, lines 8 to 10 and lines 13 to 14\.$/,
  );
  assert.match(
    verdictSentence(pair('Googlebot-Image', '/tmp/x')),
    /no Googlebot-Image group: its vendor applies the Googlebot group/,
  );
  const notes = vendorNotes(apple, robots);
  assert.ok(
    notes.some(
      (note) =>
        note.id === 'fallback-Applebot' &&
        note.evidence[0]?.value?.includes('the Apple robot will follow Googlebot instructions'),
    ),
  );
  assert.ok(notes.some((note) => note.id === 'crawl-delay-Applebot' && note.title === 'Applebot ignores Crawl-delay.'));
});

test('no rule, no group and /robots.txt each get their own sentence', () => {
  assert.equal(
    verdictSentence(pair('ClaudeBot', '/open')),
    'ClaudeBot may fetch /open: no rule matches (no ClaudeBot group: * group, lines 1 to 3).',
  );
  assert.equal(
    verdictSentence(pair('GPTBot', '/robots.txt')),
    'GPTBot may fetch /robots.txt: /robots.txt is always allowed (RFC 9309, 2.2.2).',
  );
  const lone = analyse(parseRobots('User-agent: other\nDisallow: /'), ['/x'], [agentFor('GPTBot')])[0]![0]!;
  assert.equal(verdictSentence(lone), 'GPTBot may fetch /x: no group names GPTBot and the file has no * group.');
});

test('a user-triggered fetcher carries its vendor sentence next to the verdict', () => {
  const notes = vendorNotes(pair('ChatGPT-User', '/private/x'), robots);
  const warning = notes.find((note) => note.status === 'warn');
  assert.equal(
    warning?.evidence[0]?.value,
    'Because these actions are initiated by a user, robots.txt rules may not apply.',
  );
  assert.match(warning!.source!.url, /^https:\/\/developers\.openai\.com/);
  assert.equal(vendorNotes(pair('YandexBot', '/x'), robots).length, 0);
});

test('the listing marks the applied group and carries the note of a faulty line', () => {
  const faulty = parseRobots('Disallow: /early\nUser-agent: GPTBot\nDissallow: /typo\nDisallow: /x\n');
  const listed = fileLines(faulty, analyse(faulty, ['/x'], [agentFor('GPTBot')])[0]![0]);
  assert.deepEqual(
    listed.map((line) => [line.inGroup, line.marked]),
    [
      [false, false],
      [true, false],
      [false, false],
      [true, true],
    ],
  );
  assert.equal(listed[0]!.note, 'Rule before any User-agent: ignored.');
  assert.equal(listed[2]!.note, 'Unknown field: line ignored. Did you mean disallow?');
});

test('the CSV has one row per URL and two columns per bot', () => {
  const csv = matrixCsv(analyse(robots, ['/a,b', '/tmp/x'], [agentFor('GPTBot'), agentFor('Googlebot')]));
  assert.deepEqual(csv.split('\n'), [
    'URL,GPTBot,GPTBot (Deciding line),Googlebot,Googlebot (Deciding line)',
    '"/a,b",Blocked,line 6: Disallow: /,Allowed,no rule matches',
    '/tmp/x,Blocked,line 6: Disallow: /,Blocked,line 14: Disallow: /tmp/',
  ]);
});

test('lines past the size Google reads carry a note, a syntax problem keeps its own', () => {
  const notes = fileLines(robots, undefined, 13).map((line) => line.note);
  assert.deepEqual(notes.slice(10), [
    'Crawl-delay: Anthropic and Bing support it; Google, Apple and Amazon ignore it.',
    undefined,
    'Past 500 KiB: Google ignores this line.',
    'Past 500 KiB: Google ignores this line.',
  ]);
});
