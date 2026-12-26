import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseRobots } from '../src/parse.ts';

const kinds = (source: string) => parseRobots(source).lines.map((line) => line.kind);
const problems = (source: string) => parseRobots(source).lines.map((line) => line.problem);

test('each line is classified', () => {
  assert.deepEqual(
    kinds(
      '# note\n\nUser-agent: *\nDisallow: /a # why\nAllow: /a/b\nSitemap: https://example.com/sitemap.xml\nCrawl-delay: 5\nnonsense\nFoo: bar',
    ),
    ['comment', 'blank', 'user-agent', 'disallow', 'allow', 'sitemap', 'other', 'unknown', 'unknown'],
  );
});

test('field names are case-insensitive, values keep their case, comments and spaces are dropped', () => {
  const { lines, groups } = parseRobots('USER-AGENT : GPTBot   # the trainer\n  disAllow:/Private/  # keep case\n');
  assert.deepEqual(
    [lines[0]!.field, lines[0]!.value, lines[1]!.field, lines[1]!.value],
    ['user-agent', 'GPTBot', 'disallow', '/Private/'],
  );
  assert.deepEqual(groups[0]!.rules, [{ type: 'disallow', pattern: '/Private/', line: 2 }]);
});

test('CR, LF and CRLF end a line, and a BOM is not part of the first field', () => {
  const { lines, groups } = parseRobots('\uFEFFUser-agent: a\r\nDisallow: /x\rUser-agent: b\nDisallow: /y');
  assert.equal(lines.length, 4);
  assert.deepEqual(
    groups.map((group) => group.agents),
    [['a'], ['b']],
  );
});

test("grouping follows Google's documented example: a, b, e with f, and h alone", () => {
  const { groups } = parseRobots(
    'user-agent: a\ndisallow: /c\n\nuser-agent: b\ndisallow: /d\n\nuser-agent: e\nuser-agent: f\ndisallow: /g\n\nuser-agent: h\n',
  );
  assert.deepEqual(
    groups.map((group) => group.agents),
    [['a'], ['b'], ['e', 'f'], ['h']],
  );
  assert.deepEqual(
    groups.map((group) => group.rules.length),
    [1, 1, 1, 0],
  );
});

test('a record that is not a rule does not end a group or split its agents (RFC 9309 2.2.4)', () => {
  const { groups } = parseRobots(
    'User-agent: a\nCrawl-delay: 5\nSitemap: https://example.com/s.xml\n# note\n\nUser-agent: b\nDisallow: /x\nSitemap: https://example.com/t.xml\nDisallow: /y\n',
  );
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0]!.agents, ['a', 'b']);
  assert.deepEqual(
    groups[0]!.rules.map((rule) => rule.pattern),
    ['/x', '/y'],
  );
  assert.deepEqual([groups[0]!.firstLine, groups[0]!.lastLine], [1, 9]);
});

test('sitemaps are listed wherever they are written', () => {
  assert.deepEqual(
    parseRobots('Sitemap: https://a.example/1.xml\nUser-agent: *\nAllow: /\nsitemap: https://a.example/2.xml').sitemaps,
    ['https://a.example/1.xml', 'https://a.example/2.xml'],
  );
});

test('syntax problems are attached to their line', () => {
  assert.deepEqual(
    problems(
      'Disallow: /early\nUser-agent: *\nDisallow:\nAllow:\nDisallow: private\nNoindex: /x\nCrawl-delay: 2\nUser-agent:\nno colon here\nDissallow: /typo',
    ),
    [
      'rule_before_group',
      undefined,
      'empty_disallow',
      'empty_allow',
      'path_without_slash',
      'noindex',
      'crawl_delay',
      'empty_user_agent',
      'missing_colon',
      'unknown_field',
    ],
  );
});

test('an empty Disallow restricts nothing and a rule before any group is ignored', () => {
  const { groups } = parseRobots('Disallow: /early\nUser-agent: *\nDisallow:\n');
  assert.deepEqual(groups[0]!.rules, []);
});

test('an unknown field close to a known one gets a suggestion', () => {
  const suggestion = (line: string) => parseRobots(line).lines[0]!.suggestion;
  assert.equal(suggestion('Dissallow: /x'), 'disallow');
  assert.equal(suggestion('Useragent: x'), 'user-agent');
  assert.equal(suggestion('User agent: x'), 'user-agent');
  assert.equal(suggestion('Alow: /x'), 'allow');
  assert.equal(suggestion('Sitemaps: https://example.com/s.xml'), 'sitemap');
  assert.equal(suggestion('X-Custom: 1'), undefined);
});

test('an HTML page served as robots.txt yields no group', () => {
  const { groups, lines } = parseRobots(
    '<!doctype html>\n<html><head><title>App</title></head>\n<body><div id="root"></div></body></html>',
  );
  assert.equal(groups.length, 0);
  assert.ok(lines.every((line) => line.kind === 'unknown'));
});

test('each line knows its group, so a page can highlight it', () => {
  const { lines } = parseRobots('User-agent: a\nDisallow: /x\n\nUser-agent: b\nAllow: /\n');
  assert.deepEqual(
    lines.map((line) => line.group),
    [0, 0, undefined, 1, 1],
  );
});
