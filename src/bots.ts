import file from './bots.json' with { type: 'json' };

export type BotClass = 'training' | 'search' | 'user' | 'control' | 'other';
export type RobotsStance = 'respected' | 'may-ignore' | 'control' | 'not-documented';

export interface Source {
  label: string;
  url: string;
  /** ISO date the page was read, when it is not the date of the whole file. */
  read?: string;
}

export interface Bot {
  token: string;
  vendor: string;
  class: BotClass;
  purpose: string;
  /** As the vendor publishes it, placeholders included. */
  userAgent: string | null;
  userAgentState: 'published' | 'not-published' | 'none';
  ipRanges: string | null;
  robots: RobotsStance;
  robotsQuote?: string;
  javascript: 'renders' | 'not-documented' | 'no-fetch';
  javascriptQuote?: string;
  crawlDelay?: boolean;
  /** The group the vendor says it follows when robots.txt does not name the bot. */
  fallback?: 'Googlebot' | 'search';
  delay?: string;
  /** Pages read for a fact the vendor's main page does not carry. */
  extraSources?: Required<Source>[];
}

const vendors: Record<string, { name: string; source: Source }> = file.vendors;

export const botsReadOn = file.read;
export const bots = file.bots as Bot[];

export function vendorOf(bot: Bot): { name: string; source: Required<Source> } {
  const { name, source } = vendors[bot.vendor]!;
  return { name, source: { ...source, read: source.read ?? file.read } };
}
