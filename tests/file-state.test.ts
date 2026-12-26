import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FetchedFile, ServedFile } from '../src/fetched.ts';
import { fileStateChecks, firstLineIgnoredByGoogle } from '../src/file-state.ts';
import { parseRobots } from '../src/parse.ts';

const FILE = `User-agent: *
Disallow: /private/

User-agent: GPTBot
Disallow: /
`;

const served = (over: Partial<ServedFile>): FetchedFile => ({
  ok: true,
  requestedUrl: 'https://example.com/robots.txt',
  finalUrl: 'https://example.com/robots.txt',
  chain: [{ url: 'https://example.com/robots.txt', status: 200 }],
  status: 200,
  headers: { 'content-type': 'text/plain' },
  contentType: 'text/plain',
  body: FILE,
  bytes: FILE.length,
  truncated: false,
  bom: false,
  validUtf8: true,
  ...over,
});
const stateOf = (fetched: FetchedFile, source = FILE) =>
  Object.fromEntries(
    fileStateChecks(fetched, 'ExampleCheck/1.0', parseRobots(source)).map((check) => [check.id, check]),
  );

test('file state: a 200 text file passes, with the request and the response as evidence', () => {
  const state = stateOf(served({}));
  assert.deepEqual([state.F1!.status, state.F3!.status, state.F4!.status], ['pass', 'pass', 'pass']);
  assert.equal(state.F1!.evidence[0]!.value, 'GET https://example.com/robots.txt\nUser-Agent: ExampleCheck/1.0');
  assert.match(state.F1!.evidence[1]!.value!, /^HTTP 200\ncontent-type: text\/plain/);
});

test('file state: 4xx is no restriction, 429 and 5xx are failures with Google’s handling', () => {
  assert.deepEqual(
    [stateOf(served({ status: 404, body: 'nope' })).F1!.status, stateOf(served({ status: 403 })).F1!.status],
    ['warn', 'warn'],
  );
  assert.match(stateOf(served({ status: 404 })).F1!.reason!, /every 4xx except 429/);
  assert.equal(stateOf(served({ status: 429 })).F1!.status, 'fail');
  const down = stateOf(served({ status: 503 })).F1!;
  assert.equal(down.status, 'fail');
  assert.match(down.reason!, /assume complete disallow.*12 hours.*30 days/);
  assert.equal(stateOf(served({ status: 503 })).F3, undefined, 'the body of an error is not judged as a robots.txt');
});

test('file state: a fetch that failed is a failure with its reason', () => {
  const state = stateOf({ ok: false, requestedUrl: 'https://example.com/robots.txt', chain: [], failure: 'timeout' });
  assert.equal(state.F1!.status, 'fail');
  assert.match(state.F1!.reason!, /No answer in time/);
});

test('file state: redirects are listed, another host is said', () => {
  const state = stateOf(
    served({
      finalUrl: 'https://www.example.com/robots.txt',
      chain: [
        { url: 'https://example.com/robots.txt', status: 301, location: 'https://www.example.com/robots.txt' },
        { url: 'https://www.example.com/robots.txt', status: 200 },
      ],
    }),
  );
  assert.equal(state.F2!.reason, '1 before the file. The file is served by another host: www.example.com.');
  assert.match(
    state.F2!.evidence[0]!.value!,
    /301 https:\/\/example\.com\/robots\.txt\n {2}Location: https:\/\/www\.example\.com\/robots\.txt/,
  );
});

test('file state: an HTML page served as robots.txt is flagged with its first line', () => {
  const state = stateOf(
    served({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><html>' }),
    '<!doctype html><html>',
  );
  assert.equal(state.F4!.status, 'warn');
  assert.match(state.F4!.reason!, /An HTML page is served as robots\.txt/);
  assert.equal(state.F4!.evidence[0]!.value, '<!doctype html><html>');
});

test('file state: past 500 KiB the first line Google ignores is named', () => {
  const big = `User-agent: *\n${'Disallow: /a-rather-long-path-to-fill-the-file/\n'.repeat(12_000)}`;
  const ignoredFrom = firstLineIgnoredByGoogle(big)!;
  assert.ok(ignoredFrom > 10_000 && ignoredFrom < 12_000);
  const state = stateOf(served({ body: big, bytes: big.length }), big);
  assert.equal(state.F3!.status, 'warn');
  assert.match(state.F3!.reason!, new RegExp(`from line ${ignoredFrom} on`));
  assert.equal(firstLineIgnoredByGoogle(FILE), undefined);
});

test('file state: a BOM, invalid UTF-8 and Content-Signal lines are information', () => {
  const managed = `# As a condition of accessing this website, you agree to abide by the following content signals:\nUser-agent: *\nContent-Signal: search=yes,ai-train=no\nAllow: /\n`;
  const state = stateOf(served({ bom: true, validUtf8: false, body: managed }), managed);
  assert.deepEqual([state['F5-bom']!.status, state['F5-utf8']!.status, state.F6!.status], ['info', 'info', 'info']);
  assert.deepEqual(state.F6!.evidence[0]!.lines, [{ number: 3, text: 'Content-Signal: search=yes,ai-train=no' }]);
});
