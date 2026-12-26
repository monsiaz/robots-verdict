import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chooseGroups, normalizePath, octetsOf, patternMatches, targetOf, verdictFor } from '../src/match.ts';
import { parseRobots, productToken } from '../src/parse.ts';

// Seven cases that separate a parser that follows RFC 9309 from an approximate one.
const CASES_FILE = `User-agent: *
Disallow: /private/
Allow: /private/public$
Disallow: /*.pdf$

User-agent: GPTBot
Disallow: /

User-agent: googlebot
Allow: /private/press/
Disallow: /private/

User-agent: Googlebot
Disallow: /tmp/
`;

const cases = parseRobots(CASES_FILE);
const decide = (agent: string, path: string) => verdictFor(chooseGroups(cases, agent), path);

test('case 1: the longest match wins between Allow and Disallow', () => {
  const verdict = decide('Googlebot', '/private/press/a');
  assert.equal(verdict.allowed, true);
  assert.deepEqual(
    [verdict.rule?.line, verdict.rule?.octets, verdict.beaten?.line, verdict.beaten?.octets],
    [10, 15, 11, 9],
  );
});

test('case 2: two groups for the same agent, written in different case, are combined', () => {
  const verdict = decide('Googlebot', '/tmp/x');
  assert.equal(verdict.allowed, false);
  assert.equal(verdict.rule?.line, 14);
  assert.deepEqual(
    verdict.group.groups.map((group) => [group.firstLine, group.lastLine]),
    [
      [9, 11],
      [13, 14],
    ],
  );
});

test('case 3: a Disallow of the merged group applies', () => {
  const verdict = decide('Googlebot', '/private/x');
  assert.deepEqual([verdict.allowed, verdict.rule?.line], [false, 11]);
});

test('case 4: an agent without a group falls to *, and $ lets the longer Allow win', () => {
  const verdict = decide('ClaudeBot', '/private/public');
  assert.deepEqual(
    [verdict.allowed, verdict.group.kind, verdict.rule?.line, verdict.beaten?.line],
    [true, 'star', 3, 2],
  );
});

test('case 5: $ anchors the Allow, so the path below it is disallowed', () => {
  const verdict = decide('ClaudeBot', '/private/public/x');
  assert.deepEqual([verdict.allowed, verdict.rule?.line], [false, 2]);
});

test('case 6: paths are case sensitive', () => {
  const verdict = decide('ClaudeBot', '/doc.PDF');
  assert.deepEqual([verdict.allowed, verdict.reason], [true, 'no_matching_rule']);
  assert.equal(decide('ClaudeBot', '/doc.pdf').allowed, false);
});

test('case 7: /robots.txt is implicitly allowed, even under Disallow: /', () => {
  const verdict = decide('GPTBot', '/robots.txt');
  assert.deepEqual([verdict.allowed, verdict.reason, verdict.rule], [true, 'robots_txt', undefined]);
  assert.equal(decide('GPTBot', '/robots.txt?x=1').allowed, true);
  assert.equal(decide('GPTBot', '/robots.txt.bak').allowed, false);
  assert.equal(decide('GPTBot', '/').allowed, false);
});

test('RFC 9309 2.2.2: equivalent Allow and Disallow, the Allow is used', () => {
  const robots = parseRobots('User-agent: *\nDisallow: /folder\nAllow: /folder\n');
  const verdict = verdictFor(chooseGroups(robots, 'AnyBot'), '/folder/page');
  assert.deepEqual([verdict.allowed, verdict.rule?.type], [true, 'allow']);
});

test('RFC 9309 2.2.1: no matching group and no * group means no rule applies', () => {
  const robots = parseRobots('User-agent: OtherBot\nDisallow: /\n');
  const verdict = verdictFor(chooseGroups(robots, 'GPTBot'), '/page');
  assert.deepEqual([verdict.allowed, verdict.reason, verdict.group.kind], [true, 'no_group', 'none']);
});

test('RFC 9309 2.2.1: a named group replaces *, the two are not combined', () => {
  const robots = parseRobots('User-agent: *\nDisallow: /a\n\nUser-agent: GPTBot\nDisallow: /b\n');
  assert.equal(verdictFor(chooseGroups(robots, 'GPTBot'), '/a').allowed, true);
  assert.equal(verdictFor(chooseGroups(robots, 'GPTBot'), '/b').allowed, false);
});

test('RFC 9309 5.1 example: ExampleBot and the two-agent group', () => {
  const robots = parseRobots(`User-Agent: *
Disallow: *.gif$
Disallow: /example/
Allow: /publications/

User-Agent: foobot
Disallow:/
Allow:/example/page.html
Allow:/example/allowed.gif

User-Agent: barbot
User-Agent: bazbot
Disallow: /example/page.html

User-Agent: quxbot
`);
  const decideFor = (agent: string, path: string) => verdictFor(chooseGroups(robots, agent), path).allowed;
  assert.equal(decideFor('foobot', '/example/page.html'), true);
  assert.equal(decideFor('foobot', '/example/allowed.gif'), true);
  assert.equal(decideFor('foobot', '/other'), false);
  assert.equal(decideFor('barbot', '/example/page.html'), false);
  assert.equal(decideFor('bazbot', '/example/page.html'), false);
  assert.equal(decideFor('bazbot', '/example/other.html'), true);
  assert.equal(decideFor('quxbot', '/example/page.html'), true, 'a group with no rule allows everything');
  assert.equal(decideFor('otherbot', '/images/a.gif'), false);
  assert.equal(decideFor('otherbot', '/publications/a'), true);
});

test("Google's documented examples that agree with the RFC", () => {
  const decideWith = (rules: string, path: string) =>
    verdictFor(chooseGroups(parseRobots(`User-agent: *\n${rules}`), 'Googlebot'), path);
  assert.equal(decideWith('Allow: /p\nDisallow: /', '/page').allowed, true);
  assert.equal(decideWith('Allow: /folder\nDisallow: /folder', '/folder/page').allowed, true);
  assert.equal(decideWith('Allow: /page\nDisallow: /*.htm', '/page.htm').allowed, false);
  assert.equal(decideWith('Allow: /$\nDisallow: /', '/').allowed, true);
  assert.equal(decideWith('Allow: /$\nDisallow: /', '/page.htm').allowed, false);
});

test("Google's /page.php5 example is a tie of five octets: the Allow is used, as the RFC says", () => {
  const verdict = verdictFor(
    chooseGroups(parseRobots('User-agent: *\nAllow: /page\nDisallow: /*.ph'), 'Googlebot'),
    '/page.php5',
  );
  assert.deepEqual(
    [verdict.allowed, verdict.rule?.pattern, verdict.rule?.octets, verdict.beaten?.pattern, verdict.beaten?.octets],
    [true, '/page', 5, '/*.ph', 5],
  );
});

test('wildcards and the end anchor', () => {
  const yes = (pattern: string, path: string) =>
    assert.equal(patternMatches(pattern, path), true, `${pattern} should match ${path}`);
  const no = (pattern: string, path: string) =>
    assert.equal(patternMatches(pattern, path), false, `${pattern} should not match ${path}`);
  yes('/', '/anything');
  yes('/fish', '/fish.html');
  yes('/fish', '/fishheads/yummy.html');
  no('/fish', '/Fish.asp');
  no('/fish', '/catfish');
  yes('/fish*', '/fish.html');
  yes('/fish/', '/fish/salmon.htm');
  no('/fish/', '/fish');
  yes('/*.php', '/index.php');
  yes('/*.php', '/folder/filename.php?parameters');
  no('/*.php', '/windows.PHP');
  yes('/*.php$', '/filename.php');
  no('/*.php$', '/filename.php?parameters');
  no('/*.php$', '/filename.php/');
  yes('/fish*.php', '/fishheads/catfish.php?parameters');
  no('/fish*.php', '/Fish.PHP');
  yes('*', '/x');
  yes('/a*b*c$', '/a1b2c');
  no('/a*b*c$', '/a1b2c3');
  yes('/a$', '/a');
  no('/a$', '/a/');
  yes('/*$', '/anything');
  yes('/**/x', '/a/b/x');
  no('/a*a$', '/a');
});

test('the query string is part of what a rule is compared with', () => {
  const robots = parseRobots('User-agent: *\nDisallow: /*?sessionid=\nDisallow: /search?q=');
  const allowed = (path: string) => verdictFor(chooseGroups(robots, 'x'), path).allowed;
  assert.equal(allowed('/page?sessionid=1'), false);
  assert.equal(allowed('/page'), true);
  assert.equal(allowed('/search?q=shoes'), false);
  assert.equal(allowed('/search'), true);
});

test('percent-encoding is normalised on both sides before comparing', () => {
  assert.equal(normalizePath('/caf%c3%a9'), '/caf%C3%A9');
  assert.equal(normalizePath('/café'), '/caf%C3%A9');
  assert.equal(normalizePath('/%7Euser/%41'), '/~user/A');
  assert.equal(normalizePath('/a%2fb'), '/a%2Fb');
  assert.equal(normalizePath('/100%'), '/100%');
  assert.equal(patternMatches('/café', '/caf%C3%A9/menu'), true);
  assert.equal(patternMatches('/caf%c3%a9', '/café'), true);
  assert.equal(patternMatches('/%7Euser', '/~user/page'), true);
  assert.equal(patternMatches('/a%2Fb', '/a/b'), false);
  assert.equal(octetsOf('/café'), 10);
});

test('a product token is the leading letters, underscores and hyphens of the value', () => {
  assert.equal(productToken('Googlebot/2.1'), 'googlebot');
  assert.equal(productToken('googlebot*'), 'googlebot');
  assert.equal(productToken(' OAI-SearchBot '), 'oai-searchbot');
  assert.equal(productToken('*'), '*');
  assert.equal(productToken('Mozilla/5.0 (compatible; GPTBot/1.4)'), 'mozilla');
  assert.equal(productToken('123'), '');
});

test('a documented fallback is used only when the token has no group of its own', () => {
  const robots = parseRobots('User-agent: Googlebot\nDisallow: /g\n\nUser-agent: *\nDisallow: /all\n');
  const viaGooglebot = chooseGroups(robots, 'Applebot', ['Googlebot']);
  assert.deepEqual([viaGooglebot.kind, viaGooglebot.token], ['fallback', 'Googlebot']);
  assert.equal(verdictFor(viaGooglebot, '/g').allowed, false);
  assert.equal(verdictFor(viaGooglebot, '/all').allowed, true);
  assert.equal(chooseGroups(robots, 'Applebot').kind, 'star');
  const own = chooseGroups(
    parseRobots('User-agent: Applebot\nAllow: /\n\nUser-agent: Googlebot\nDisallow: /\n'),
    'Applebot',
    ['Googlebot'],
  );
  assert.equal(own.kind, 'own');
});

test('a target is a path and query, read from a URL, a host with a path, or a path', () => {
  assert.equal(targetOf('https://example.com/a/b?c=1#frag'), '/a/b?c=1');
  assert.equal(targetOf('/a/b?c=1#frag'), '/a/b?c=1');
  assert.equal(targetOf('example.com/page'), '/page');
  assert.equal(targetOf('https://example.com'), '/');
  assert.equal(targetOf('   '), undefined);
  assert.equal(targetOf('not a url'), undefined);
});
