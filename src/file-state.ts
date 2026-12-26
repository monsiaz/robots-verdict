import type { Check, Evidence } from './check.ts';
import { CLOUDFLARE_MANAGED, GOOGLE_MAX_BYTES, GOOGLE_ROBOTS, RFC } from './engines.ts';
import type { FetchedFile, ServedFile } from './fetched.ts';
import { stateText } from './messages.ts';
import type { ParsedRobots } from './parse.ts';

const encoder = new TextEncoder();

/** The first line that starts past Google's 500 KiB, when the file is that long. */
export function firstLineIgnoredByGoogle(body: string): number | undefined {
  if (encoder.encode(body).length <= GOOGLE_MAX_BYTES) return undefined;
  let bytes = 0;
  const lines = body.split('\n');
  for (let index = 0; index < lines.length; index++) {
    bytes += encoder.encode(lines[index]!).length + 1;
    if (bytes > GOOGLE_MAX_BYTES) return index + 2;
  }
  return undefined;
}

const chainText = (fetched: FetchedFile) =>
  fetched.chain
    .map((hop) => `${hop.status} ${hop.url}${hop.location ? `\n  Location: ${hop.location}` : ''}`)
    .join('\n');

const kilobytes = (bytes: number) =>
  Math.max(1, Math.round(bytes / 1024)).toLocaleString('en', { style: 'unit', unit: 'kilobyte' });

/** What the state of the served file changes for a crawler: status, redirects, size, type, encoding, lines a CDN added. */
export function fileStateChecks(fetched: FetchedFile, userAgent: string, robots: ParsedRobots | undefined): Check[] {
  const request: Evidence = {
    kind: 'http',
    label: stateText.request,
    value: `GET ${fetched.requestedUrl}\nUser-Agent: ${userAgent}`,
  };
  const chain: Evidence[] =
    fetched.chain.length > 0 ? [{ kind: 'http', label: stateText.chain, value: chainText(fetched) }] : [];

  if (!fetched.ok) {
    return [
      {
        id: 'F1',
        group: 'file',
        status: 'fail',
        title: stateText.status,
        reason: stateText.unreachable[fetched.failure],
        evidence: [request, ...chain],
        source: fetched.failure === 'too_many_redirects' ? GOOGLE_ROBOTS : RFC,
      },
    ];
  }

  const redirects = fetched.chain.length - 1;
  const finalHost = new URL(fetched.finalUrl).host;
  const movedHost = finalHost !== new URL(fetched.requestedUrl).host;
  const redirectCheck: Check = {
    id: 'F2',
    group: 'file',
    status: 'info',
    title: stateText.redirects,
    reason:
      redirects === 0
        ? stateText.redirectsNone
        : `${stateText.redirectsCount(redirects)}${movedHost ? ` ${stateText.redirectsOtherHost(finalHost)}` : ''}`,
    evidence: redirects === 0 ? [] : chain,
  };
  const served = fetched.status >= 200 && fetched.status < 300;
  if (!served) return [statusCheck(fetched, request), redirectCheck];
  if (fetched.body === undefined) return [statusCheck(fetched, request), redirectCheck, ...contentChecks(fetched)];
  return [
    statusCheck(fetched, request),
    redirectCheck,
    sizeCheck(fetched),
    ...contentChecks(fetched),
    ...cdnChecks(robots),
  ];
}

function statusCheck(fetched: ServedFile, request: Evidence): Check {
  const { status } = fetched;
  const headers = Object.entries(fetched.headers).map(([name, value]) => `${name}: ${value}`);
  const response: Evidence = {
    kind: 'http',
    label: stateText.response,
    value: [`HTTP ${status}`, ...headers].join('\n'),
  };
  const check = { id: 'F1', group: 'file' as const, title: stateText.status, evidence: [request, response] };
  if (status >= 500) return { ...check, status: 'fail', reason: stateText.serverError(status), source: GOOGLE_ROBOTS };
  if (status === 429) return { ...check, status: 'fail', reason: stateText.tooMany, source: GOOGLE_ROBOTS };
  if (status >= 400) return { ...check, status: 'warn', reason: stateText.clientError(status), source: GOOGLE_ROBOTS };
  return { ...check, status: 'pass', reason: stateText.ok(status) };
}

function sizeCheck(fetched: ServedFile): Check {
  const size = kilobytes(fetched.bytes);
  const ignoredFrom = firstLineIgnoredByGoogle(fetched.body ?? '');
  const check = { id: 'F3', group: 'file' as const, title: stateText.size, evidence: [] };
  if (ignoredFrom === undefined) return { ...check, status: 'pass', reason: stateText.sizeOk(size) };
  const reason = `${stateText.sizeOver(size, ignoredFrom)}${fetched.truncated ? ` ${stateText.sizeCut}` : ''}`;
  return { ...check, status: 'warn', reason, source: GOOGLE_ROBOTS };
}

function contentChecks(fetched: ServedFile): Check[] {
  const type = fetched.contentType || '(none)';
  const firstLine = (fetched.body ?? '').trimStart().split('\n')[0]!.slice(0, 200);
  const plain = /^text\/plain\b/i.test(fetched.contentType);
  const check = { id: 'F4', group: 'file' as const, title: stateText.content };
  const content: Check = firstLine.startsWith('<')
    ? {
        ...check,
        status: 'warn',
        reason: stateText.contentHtml(type),
        evidence: [{ kind: 'text', label: stateText.response, value: firstLine }],
      }
    : {
        ...check,
        status: plain ? 'pass' : 'warn',
        reason: plain ? stateText.contentOk(type) : stateText.contentType(type),
        evidence: [],
      };
  const encoding = (id: string, reason: string): Check => ({
    id,
    group: 'file',
    status: 'info',
    title: stateText.encoding,
    reason,
    evidence: [],
    source: GOOGLE_ROBOTS,
  });
  return [
    content,
    ...(fetched.bom ? [encoding('F5-bom', stateText.bom)] : []),
    ...(fetched.validUtf8 ? [] : [encoding('F5-utf8', stateText.invalidUtf8)]),
  ];
}

function cdnChecks(robots: ParsedRobots | undefined): Check[] {
  const added = robots?.lines.filter((line) => line.field === 'content-signal') ?? [];
  if (added.length === 0) return [];
  return [
    {
      id: 'F6',
      group: 'file',
      status: 'info',
      title: stateText.cdn,
      reason: stateText.cdnFound(added.length),
      evidence: [
        { kind: 'line', label: 'robots.txt', lines: added.map((line) => ({ number: line.number, text: line.text })) },
      ],
      source: CLOUDFLARE_MANAGED,
    },
  ];
}
