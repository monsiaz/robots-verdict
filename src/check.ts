export type CheckStatus = 'pass' | 'fail' | 'warn' | 'info';

export interface FileLine {
  number: number;
  text: string;
  /** The line that decided the verdict. */
  marked?: boolean;
  /** A line of the group that applies. */
  inGroup?: boolean;
  /** What is wrong with the line, or what an engine does with it. */
  note?: string;
}

export interface Evidence {
  kind: 'http' | 'line' | 'text';
  label: string;
  value?: string;
  lines?: FileLine[];
}

export interface SourceRef {
  label: string;
  url: string;
  /** ISO date the page was read. */
  read: string;
}

export interface Check {
  id: string;
  group: 'file' | 'vendor';
  status: CheckStatus;
  title: string;
  /** One line under the title: why this status. */
  reason?: string;
  evidence: Evidence[];
  source?: SourceRef;
}
