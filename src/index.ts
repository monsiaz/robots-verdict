export { type Bot, type BotClass, bots, botsReadOn, type RobotsStance, type Source, vendorOf } from './bots.ts';
export type { Check, CheckStatus, Evidence, FileLine, SourceRef } from './check.ts';
export { type Agent, agentFor, GOOGLE_MAX_BYTES, knownAgents } from './engines.ts';
export {
  analyse,
  fileLines,
  matrixCsv,
  type Pair,
  robotsTxtNote,
  shortReason,
  vendorNotes,
  verdictSentence,
} from './explain.ts';
export type { FailedFetch, FetchedFile, FetchFailure, Hop, ServedFile } from './fetched.ts';
export { fileStateChecks, firstLineIgnoredByGoogle } from './file-state.ts';
export {
  chooseGroups,
  type GroupChoice,
  type MatchedRule,
  normalizePath,
  octetsOf,
  patternMatches,
  targetOf,
  type Verdict,
  verdictFor,
} from './match.ts';
export {
  type Group,
  type LineKind,
  type LineProblem,
  type ParsedRobots,
  parseRobots,
  productToken,
  type RobotsLine,
  type Rule,
} from './parse.ts';
