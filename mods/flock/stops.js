// Why an agent stopped before it was done, from the text on its screen: a usage
// limit, or an error that cut it off. Free of Herdr imports so the Node tests
// can load it.
import {
  blocksOf,
  COMMAND,
  FOOTER,
  inputStart,
  isBoxed,
  MESSAGE,
  noticeIn,
  RESETS_HINT,
  withoutSidebar,
} from './summary.js';

// Claude Code's notice that the account is out of usage, and what it then says
// of going on by itself.
const LIMIT =
  /^⎿\s+You(?:'ve hit your .*limit|'re out of (?:extra usage|usage credits)) · resets (?<resets>[^(]+?)(?: \((?<zone>[^)]+)|$)/u;
const GOES_ON = /^∷ .*(?:continu\w* automatically|automatic continue)/iu;
const RESUMES = /set to continue automatically/iu;
const IS_RESET = /limit reset ·|available again/iu;
// Claude Code's own question can come after the notice.
const SURVEY = /How is Claude doing this session/u;

// Codex's errors start with a "■". Its limits name a time, or none when only
// credits or an admin help.
const CODEX_LIMIT =
  /^■ (?:You[’'](?:re out of credits|ve hit your usage limit)|Usage limit reached|You hit your spend cap|Your workspace is out of credits)/u;
const TRY_AGAIN = /\btry again at (?<resets>[^.]+)\./iu;
// Only what ends a turn: a command it refuses is an error too.
const CODEX_ERROR =
  /^■ .*(?:at capacity|capacity (?:is )?unavailable|connection failed|error sending request|high demand|incomplete response|internal error|internal server error|rate limit exceeded|retry limit|stream disconnected|timed out|unexpected status)/iu;

const CLAUDE_ERROR = /^[∷⎿]\s+API Error\b(?!: Request was aborted)/u;

// OpenCode says when in its notice; a day alone is its midnight.
const NOTICE_RESETS = /\bResets (?<resets>[^.]+)\. /u;
const DAY_ONLY = /^[A-Z][a-z]{2} \d{1,2}$/u;
// Without a notice.
const OPENCODE_LIMIT =
  /^(?:Error: .*\b(?:spend|usage) limit|You've used today's free messages\.)/u;
const OPENCODE_ERROR = /^Error: /u;
// The line that ends an answer, without a time when it failed at once.
const SHORT_FOOTER = /^\p{Uppercase_Letter}[^·]* · [^·]+$/u;
const endsAnswer = (text) => FOOTER.test(text) || SHORT_FOOTER.test(text);

const goesOn = ({ kind, text }) =>
  (MESSAGE.test(text) && !SURVEY.test(text) && !RESETS_HINT.test(text)) ||
  IS_RESET.test(text) ||
  (kind === 'person' && !COMMAND.test(text));

// A narrow screen can break a line right before a "·", which then doesn't start
// a block.
const DOT = /^\s*· /u;
const joinDots = (lines) => {
  const joined = [];
  for (const line of lines) {
    const isRest = joined.at(-1) && DOT.test(line);
    joined.push(isRest ? `${joined.pop()} ${line.trim()}` : line);
  }
  return joined;
};

// What is above the input box of an agent that stopped, or null.
const aboveInput = (screen, status) => {
  if (status === 'working') return null;
  const lines = withoutSidebar(screen);
  const start = inputStart(lines);
  return start === null
    ? null
    : { isOpenCode: isBoxed(lines[start]), lines: lines.slice(0, start) };
};

// The last block that says so, and what came after it; null when the agent went
// on since.
const lastStop = (blocks, pattern) => {
  const at = blocks.findLastIndex(({ text }) => pattern.test(text));
  if (at === -1) return null;
  const after = blocks.slice(at + 1);
  return after.some((block) => goesOn(block))
    ? null
    : { after, text: blocks[at].text };
};

// The last thing in OpenCode's answer, above the line that ends it.
const lastOfOpenCode = (lines) => {
  const blocks = blocksOf(lines);
  const end = blocks.at(-1);
  const last = end && endsAnswer(end.text) ? blocks.at(-2) : end;
  return last && last.kind !== 'person' ? last.text : '';
};

const limitOf = ({ resets = null, resumes = false, zone = null }) => ({
  resets,
  resumes,
  zone,
});

const openCodeLimit = (lines) => {
  const notice = noticeIn(lines);
  if (!notice) {
    return OPENCODE_LIMIT.test(lastOfOpenCode(lines)) ? limitOf({}) : null;
  }
  const resets = NOTICE_RESETS.exec(notice.text)?.groups.resets;
  return limitOf({
    resets: resets && DAY_ONLY.test(resets) ? `${resets}, 12am` : resets,
  });
};

// Whether a usage limit stopped the agent: `resets`, when it is over in the
// agent's own words (null: it doesn't say), `zone`, the time zone it names, and
// `resumes`, whether it then goes on by itself. Null when it went on after the
// notice.
export const limitIn = (screen, status) => {
  const above = aboveInput(screen, status);
  if (!above) return null;
  if (above.isOpenCode) return openCodeLimit(above.lines);
  const blocks = blocksOf(joinDots(above.lines));
  const codex = lastStop(blocks, CODEX_LIMIT);
  if (codex) return limitOf(TRY_AGAIN.exec(codex.text)?.groups ?? {});
  const claude = lastStop(blocks, LIMIT);
  if (!claude) return null;
  const last = claude.after.findLast(({ text }) => GOES_ON.test(text));
  const { resets, zone } = LIMIT.exec(claude.text).groups;
  return limitOf({
    resets,
    resumes: Boolean(last) && RESUMES.test(last.text),
    zone,
  });
};

// Whether an error cut the agent off, and it hasn't gone on since.
export const isCutOff = (screen, status) => {
  const above = aboveInput(screen, status);
  if (!above) return false;
  if (above.isOpenCode) {
    const last = lastOfOpenCode(above.lines);
    return OPENCODE_ERROR.test(last) && !OPENCODE_LIMIT.test(last);
  }
  const blocks = blocksOf(above.lines);
  return Boolean(
    lastStop(blocks, CLAUDE_ERROR) ?? lastStop(blocks, CODEX_ERROR),
  );
};
