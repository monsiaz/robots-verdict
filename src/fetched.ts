export interface Hop {
  url: string;
  status: number;
  location?: string;
}

export type FetchFailure =
  | 'dns_failed'
  | 'timeout'
  | 'network'
  | 'too_many_redirects'
  | 'redirect_loop'
  | 'bad_redirect'
  | 'blocked_target'
  | 'blocked_address';

export interface ServedFile {
  ok: true;
  requestedUrl: string;
  finalUrl: string;
  /** Every response of the request, redirects first, the file last. */
  chain: Hop[];
  status: number;
  /** Lowercase names. */
  headers: Record<string, string>;
  contentType: string;
  /** Absent when the type is not text. */
  body?: string;
  bytes: number;
  /** The fetch stopped reading before the end of the body. */
  truncated: boolean;
  bom: boolean;
  validUtf8: boolean;
}

export interface FailedFetch {
  ok: false;
  requestedUrl: string;
  chain: Hop[];
  failure: FetchFailure;
}

/** What your HTTP client got when it asked for /robots.txt. */
export type FetchedFile = ServedFile | FailedFetch;
