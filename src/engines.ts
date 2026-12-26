import { type Bot, bots, vendorOf } from './bots.ts';
import type { SourceRef } from './check.ts';

export interface Agent {
  token: string;
  /** Tokens whose group the engine documents following when robots.txt does not name it, in order. */
  fallbacks: string[];
  /** The reference entry, for the bots that have one. */
  bot?: Bot;
  source?: SourceRef;
}

const GOOGLE_CRAWLERS: SourceRef = {
  label: 'Google, Common crawlers',
  url: 'https://developers.google.com/crawling/docs/crawlers-fetchers/google-common-crawlers',
  read: '2026-12-25',
};

// Amzn-SearchBot also documents a fallback, to "other search bots": no token is named, so no group can be chosen for it.
const fromReference = bots.map(
  (bot): Agent => ({
    token: bot.token,
    fallbacks: bot.fallback === 'Googlebot' ? ['Googlebot'] : [],
    bot,
    source: vendorOf(bot).source,
  }),
);

// Google lists two robots.txt tokens for these crawlers: their own, then Googlebot.
const googleVariants = ['Googlebot-Image', 'Googlebot-News'].map(
  (token): Agent => ({ token, fallbacks: ['Googlebot'], source: GOOGLE_CRAWLERS }),
);

export const knownAgents: Agent[] = [...fromReference, ...googleVariants];

/** The agent of a token, with what its vendor documents when the token is a known one. */
export const agentFor = (token: string): Agent =>
  knownAgents.find((agent) => agent.token.toLowerCase() === token.toLowerCase()) ?? { token, fallbacks: [] };

export const RFC: SourceRef = {
  label: 'RFC 9309, Robots Exclusion Protocol',
  url: 'https://www.rfc-editor.org/rfc/rfc9309.html',
  read: '2026-12-25',
};
export const GOOGLE_ROBOTS: SourceRef = {
  label: 'Google, How Google interprets the robots.txt specification',
  url: 'https://developers.google.com/crawling/docs/robots-txt/robots-txt-spec',
  read: '2026-12-26',
};
export const CLOUDFLARE_MANAGED: SourceRef = {
  label: 'Cloudflare, Managed robots.txt',
  url: 'https://developers.cloudflare.com/bots/additional-configurations/managed-robots-txt',
  read: '2026-12-25',
};

/** Google ignores what lies past this size (500 KiB). */
export const GOOGLE_MAX_BYTES = 500 * 1024;
