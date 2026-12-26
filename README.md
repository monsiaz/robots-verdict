<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/header-dark.svg">
  <img src="assets/header-light.svg" alt="robots-verdict" width="880">
</picture>

# robots-verdict

`robots-verdict` answers one question about a robots.txt: for this URL and this bot, which rule applies, and which line proves it. It follows RFC 9309 and adds the differences each engine documents, with the page where the engine writes it.

A yes or a no is not enough to fix a file. The answer here is a sentence you can paste in a ticket: the line number, the rule, its length in octets, the rule it beat, and the group the bot fell into.

It is the code behind the [robots.txt tester of tools.azcode.tech](https://tools.azcode.tech/en/robots-txt/), without the page.

## Input and output

Input: the text of a robots.txt, one or more paths or URLs, one or more user-agent tokens. Output: one verdict per URL and per bot.

| Function | Gives |
|---|---|
| `parseRobots(text)` | Lines, groups and sitemaps. Each line carries its kind, its group and its syntax problem, with a suggestion for a misspelt field. |
| `agentFor(token)` | The bot of a token: the tokens it falls back to and, for 28 known bots, what its vendor documents. |
| `analyse(robots, targets, agents)` | One `Verdict` per target and per agent: `allowed`, the deciding rule, the rule it beat, the group and why. |
| `verdictSentence(pair)` | The verdict as one sentence. |
| `fileLines(robots, pair)` | The file line by line: the group that applies, the deciding line, the note of a faulty line. |
| `vendorNotes(pair, robots)` | What the vendor documents for this bot: may ignore robots.txt, control token, fallback, delay, Crawl-delay. Each note has its source and the date it was read. |
| `matrixCsv(matrix)` | URLs in rows, bots in columns, with the deciding line of each cell. |
| `fileStateChecks(fetched, userAgent, robots)` | When you fetched the file yourself: what its status, redirects, size, type and encoding change for a crawler. |

`chooseGroups`, `verdictFor`, `patternMatches`, `normalizePath` and `targetOf` are exported for when you need one step only.

`fileStateChecks` takes what your HTTP client got, as a `FetchedFile`: status, redirect chain, headers, body, size. The library opens no connection.

## Stack and requirements

- Node 20.10 or later to run it, Node 22.6 or later for the tests
- TypeScript, no runtime dependency
- No DOM and no network: the same code runs in Node, in a Worker and in a page
- The package is not on the npm registry, so npm takes it from GitHub and compiles it on install.

## Run

```sh
npm install github:monsiaz/robots-verdict
```

```ts
import { agentFor, analyse, parseRobots, verdictSentence } from 'robots-verdict';

const robots = parseRobots('User-agent: *\nDisallow: /private/\nAllow: /private/press/\n');
const [[pair]] = analyse(robots, ['/private/press/2026'], [agentFor('GPTBot')]);

pair.verdict.allowed;      // true
pair.verdict.rule?.line;   // 3
verdictSentence(pair);
// GPTBot may fetch /private/press/2026: line 3, Allow: /private/press/ (15 octets),
// over line 2, Disallow: /private/ (9 octets), no GPTBot group: * group, lines 1 to 3.
```

### Development

```sh
npm ci
npm test          # node:test, Node 22.6 or later
npm run lint && npm run typecheck
```

## Result

`examples/robots.txt` is the file of an invented shop: a `*` group, a GPTBot group, two Googlebot groups written in different case, and a misspelt field.

```sh
git clone https://github.com/monsiaz/robots-verdict && cd robots-verdict
npm ci
```

```console
$ node --experimental-strip-types --disable-warning=ExperimentalWarning examples/verdict.ts
GPTBot may not fetch /drafts/published/kettle: line 7, Disallow: / (1 octet), GPTBot group, lines 6 to 7.
Googlebot may fetch /drafts/published/kettle: line 10, Allow: /drafts/published/ (18 octets), over line 11, Disallow: /drafts/ (8 octets), Googlebot group, lines 9 to 11 and lines 14 to 15 (merged).
Applebot may fetch /drafts/published/kettle: line 10, Allow: /drafts/published/ (18 octets), over line 11, Disallow: /drafts/ (8 octets), no Applebot group: its vendor applies the Googlebot group, lines 9 to 11 and lines 14 to 15.
ChatGPT-User may fetch /drafts/published/kettle: no rule matches (no ChatGPT-User group: * group, lines 1 to 4).
  ChatGPT-User is triggered by a user: its vendor writes that it may not follow robots.txt.

GPTBot may not fetch /cart/help: line 7, Disallow: / (1 octet), GPTBot group, lines 6 to 7.
Googlebot may fetch /cart/help: no rule matches (Googlebot group, lines 9 to 11 and lines 14 to 15 (merged)).
Applebot may fetch /cart/help: no rule matches (no Applebot group: its vendor applies the Googlebot group, lines 9 to 11 and lines 14 to 15).
ChatGPT-User may fetch /cart/help: line 4, Allow: /cart/help$ (11 octets), over line 2, Disallow: /cart/ (6 octets), no ChatGPT-User group: * group, lines 1 to 4.
  ChatGPT-User is triggered by a user: its vendor writes that it may not follow robots.txt.

GPTBot may not fetch /tmp/export.csv: line 7, Disallow: / (1 octet), GPTBot group, lines 6 to 7.
Googlebot may not fetch /tmp/export.csv: line 15, Disallow: /tmp/ (5 octets), Googlebot group, lines 9 to 11 and lines 14 to 15 (merged).
Applebot may not fetch /tmp/export.csv: line 15, Disallow: /tmp/ (5 octets), no Applebot group: its vendor applies the Googlebot group, lines 9 to 11 and lines 14 to 15.
ChatGPT-User may fetch /tmp/export.csv: no rule matches (no ChatGPT-User group: * group, lines 1 to 4).
  ChatGPT-User is triggered by a user: its vendor writes that it may not follow robots.txt.

line 12, Crawl-delay: 2
  Crawl-delay: Anthropic and Bing support it; Google, Apple and Amazon ignore it.
line 16, Dissallow: /old/
  Unknown field: line ignored. Did you mean disallow?
```

Applebot has no group in this file. Apple documents that it then follows the Googlebot group, so `/tmp/export.csv` is closed to it by line 15, where a parser that stops at the RFC sends it to the `*` group and answers yes. ChatGPT-User is allowed by the file, and OpenAI writes that a fetch started by a user may not follow robots.txt at all: the note says so next to the verdict.

### How it decides

**The group.** The product token of a `User-agent` line is its leading letters, `_` and `-`, compared without regard to case. When several groups name the bot, their rules are combined. With no group of its own the bot follows the `*` group, and with no `*` group no rule applies (RFC 9309, 2.2.1). A named group replaces `*`: the two are never combined.

**The rule.** Among the `Allow` and `Disallow` lines that match the path and query, the longest pattern in octets wins. On a tie, `Allow` is used. Matching starts at the first octet, is case sensitive and happens after percent-encoding is normalised on both sides. `*` is any sequence of characters and a final `$` marks the end (RFC 9309, 2.2.2 and 2.2.3).

**/robots.txt.** The RFC writes that the /robots.txt URI is implicitly allowed. The verdict is yes even under `Disallow: /`.

**Differences per engine.** Applebot with no group of its own follows the Googlebot group (Apple). Googlebot-Image and Googlebot-News do the same (Google). Fetchers triggered by a user may not follow robots.txt: `vendorNotes` quotes the sentence of the vendor. Google ignores what lies past 500 KiB and handles 4xx, 429 and 5xx as its documentation describes: `fileStateChecks` reports each.

**The bot list.** `src/bots.json` holds 28 tokens from 11 vendors with, for each, the page of the vendor and the date it was read (25 and 26 December 2026). A token outside the list gets the RFC and no note.

## Limits

robots.txt is a request to crawlers. It blocks nothing by itself, and a server or a CDN can refuse a bot the file allows. The library applies the RFC and what each engine documents; an engine can behave differently from its documentation, and the bot list is as old as its `read` date.

Messages are in English. Amazon documents a fallback of Amzn-SearchBot to "other search bots" without naming a token, so no group can be chosen for it: a note says so. Before Node 22.12, importing the package prints the experimental warning of JSON modules once.

### What else exists

Read on 26 December 2026.

| Tool | What it does | Where it stops |
|---|---|---|
| [google/robotstxt](https://github.com/google/robotstxt) | The parser and matcher Google uses, in C++. The reference for what Googlebot does. | C++, one engine, a yes or a no. |
| [robots-parser](https://github.com/samclarke/robots-parser) | JavaScript. `isAllowed`, `isDisallowed` and `getMatchingLineNumber` for a URL and a user agent. | No fallback between tokens, no account of the rule that lost or of the group, no vendor notes. |

If you only need a yes or a no in JavaScript, `robots-parser` is smaller and older. `robots-verdict` is for showing why: a tester, an audit, a ticket.

## Licence

MIT, see `LICENSE`. [Simon Azoulay](https://azcode.tech).
