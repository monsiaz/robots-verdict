import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bots, botsReadOn, vendorOf } from '../src/bots.ts';

test('every bot names a vendor with a primary source', () => {
  for (const bot of bots) {
    const vendor = vendorOf(bot);
    assert.match(vendor.source.url, /^https:\/\//, bot.token);
    assert.match(vendor.source.read, /^\d{4}-\d{2}-\d{2}$/, bot.token);
  }
  assert.match(botsReadOn, /^\d{4}-\d{2}-\d{2}$/);
});

test('tokens are unique whatever their case', () => {
  const tokens = bots.map((bot) => bot.token.toLowerCase());
  assert.equal(new Set(tokens).size, tokens.length);
});

test('a bot whose user-agent is published carries the string, a control token none', () => {
  for (const bot of bots) {
    assert.equal(bot.userAgent !== null, bot.userAgentState === 'published', bot.token);
    if (bot.class === 'control') assert.equal(bot.javascript, 'no-fetch', bot.token);
  }
});

test('a fetcher that may ignore robots.txt quotes its vendor', () => {
  for (const bot of bots.filter((candidate) => candidate.robots === 'may-ignore'))
    assert.ok(bot.robotsQuote, bot.token);
});
