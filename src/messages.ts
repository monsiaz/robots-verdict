import type { FetchFailure } from './fetched.ts';
import type { LineProblem } from './parse.ts';

const octets = (count: number) => `${count} octet${count > 1 ? 's' : ''}`;

export const verdictText = {
  may: (bot: string, path: string) => `${bot} may fetch ${path}`,
  mayNot: (bot: string, path: string) => `${bot} may not fetch ${path}`,
  won: (line: number, rule: string, count: number) => `line ${line}, ${rule} (${octets(count)})`,
  over: (line: number, rule: string, count: number) => `over line ${line}, ${rule} (${octets(count)})`,
  tie: 'on a tie, Allow is used',
  noRule: (group: string) => `no rule matches (${group})`,
  noGroup: (bot: string) => `no group names ${bot} and the file has no * group`,
  robotsTxt: '/robots.txt is always allowed (RFC 9309, 2.2.2)',
  groupOwn: (bot: string, ranges: string, merged: boolean) => `${bot} group, ${ranges}${merged ? ' (merged)' : ''}`,
  groupFallback: (bot: string, other: string, ranges: string) =>
    `no ${bot} group: its vendor applies the ${other} group, ${ranges}`,
  groupStar: (bot: string, ranges: string) => `no ${bot} group: * group, ${ranges}`,
  lines: (first: number, last: number) => (first === last ? `line ${first}` : `lines ${first} to ${last}`),
  short: {
    rule: (line: number, rule: string) => `line ${line}: ${rule}`,
    noRule: 'no rule matches',
    noGroup: 'no group',
    robotsTxt: 'always allowed',
  },
};

export const noteText = {
  mayIgnore: (bot: string) => `${bot} is triggered by a user: its vendor writes that it may not follow robots.txt.`,
  control: (bot: string) =>
    `${bot} is a control token: no request carries this name. The rule written for it is the setting.`,
  fallback: (bot: string, other: string) => `With no group of its own, ${bot} follows the ${other} group.`,
  unnamedFallback:
    'With no group of its own, Amazon writes that it follows the rules given to other search bots, without naming them.',
  delay: 'Time to take effect',
  quote: 'The vendor writes:',
  crawlDelayYes: (bot: string) => `${bot} supports Crawl-delay.`,
  crawlDelayNo: (bot: string) => `${bot} ignores Crawl-delay.`,
};

export const problemText: Record<LineProblem, string> = {
  rule_before_group: 'Rule before any User-agent: ignored.',
  missing_colon: 'No colon: line ignored.',
  unknown_field: 'Unknown field: line ignored.',
  path_without_slash: 'The path starts with neither / nor *: it will match no URL.',
  empty_disallow: 'Empty Disallow: it forbids nothing.',
  empty_allow: 'Empty Allow: ignored.',
  empty_user_agent: 'User-agent without a token.',
  noindex: 'Noindex in robots.txt is not supported by Google.',
  crawl_delay: 'Crawl-delay: Anthropic and Bing support it; Google, Apple and Amazon ignore it.',
};

export const didYouMean = (field: string) => `Did you mean ${field}?`;
export const pastGoogleLimit = 'Past 500 KiB: Google ignores this line.';

const unreachable: Record<FetchFailure, string> = {
  dns_failed: 'The site name does not resolve.',
  timeout: 'No answer in time. The RFC then says to assume complete disallow.',
  network: 'The connection failed. The RFC then says to assume complete disallow.',
  too_many_redirects: 'More than 5 redirects: Google stops and treats the file as a 404.',
  redirect_loop: 'The redirects loop.',
  bad_redirect: 'A redirect has no valid address.',
  blocked_target: 'The address, or a redirect on the way, is one the fetcher refuses to request.',
  blocked_address: 'The site name points to a private address.',
};

export const stateText = {
  status: 'Status',
  ok: (status: number) => `${status}: the file is read.`,
  clientError: (status: number) =>
    `${status}: no restriction for a crawler that follows the RFC. Google treats every 4xx except 429 this way.`,
  tooMany: '429: Google treats it as a server error and pauses crawling.',
  serverError: (status: number) =>
    `${status}: the RFC says to assume complete disallow. Google stops crawling for 12 hours, keeps its last copy for up to 30 days, then acts as if there were no file when the site otherwise answers.`,
  unreachable,
  redirects: 'Redirects',
  redirectsNone: 'None.',
  redirectsCount: (count: number) => `${count} before the file.`,
  redirectsOtherHost: (host: string) => `The file is served by another host: ${host}.`,
  size: 'Size',
  sizeOk: (size: string) => `${size}, under Google’s limit of 500 KiB.`,
  sizeOver: (size: string, line: number) => `${size}: Google ignores what follows 500 KiB, from line ${line} on.`,
  sizeCut: 'The fetch stopped before the end of the file.',
  content: 'Content',
  contentOk: (type: string) => `${type}.`,
  contentHtml: (type: string) =>
    `An HTML page is served as robots.txt (${type}). Lines are read, none will make a rule.`,
  contentType: (type: string) => `Type ${type} in place of text/plain.`,
  encoding: 'Encoding',
  bom: 'The file starts with a BOM. Google ignores it.',
  invalidUtf8: 'The file holds bytes that are not UTF-8.',
  cdn: 'Lines added by the CDN',
  cdnFound: (count: number) =>
    `${count} Content-Signal line${count > 1 ? 's' : ''}: Cloudflare prepends them when its managed robots.txt is on. They are not in your server’s file.`,
  request: 'Request',
  response: 'Response',
  chain: 'Chain',
};

export const csvText = { url: 'URL', decidedBy: 'Deciding line', allowed: 'Allowed', blocked: 'Blocked' };
