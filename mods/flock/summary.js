// What an agent last said, from the text on its screen: the question it asks,
// its recap, or its last message. Null when the screen doesn't make that clear.
// Free of Herdr imports so the Node tests can load it.

// Enough for the tooltip; a row shows as much as fits.
const MAX_LENGTH = 240;
// The input box is at the bottom, with only a few status lines under it, or a
// menu of commands.
const BELOW_INPUT = 8;
const BELOW_MENU = 24;
// A question or a dialog this many blocks up is still what it waits for.
const DIALOG_BLOCKS = 12;

// Claude Code's and Codex's input line, OpenCode's input box and its bottom.
const INPUT = /^\s*[❯›](?:\s|$)/u;
const BOX = /^\s*[┃╹]/u;
const RULE = /^\s*[─━▔▁]{8}/u;
const RECAP = /^[※↳]\s*recap:\s*/iu;
const RECAP_HINT = '(turn off recaps in /config)';
// What agents put before a message of their own.
const MESSAGE = /^[●•⏺]\s+/u;
const LIST_ITEM = /^(?:[-*]|\d+[.)])\s+/u;
// A line that starts a block, whatever is above it.
const STARTS = /^(?:[●•⏺※↳∷✻✽✶✢·*❯›⎿└├│┌┃╹▄▀]|-\s|\d+[.)]\s|#{1,6}\s)/u;
// The output of a tool, which makes the block above it that tool's.
const OUTPUT = /^[⎿└]/u;
// A command in Codex, whose further lines start with a "│". Under a message that
// is a quote or a table.
const COMMAND_RUN = /^•\s+(?:Ran|Running|You ran) /u;
const isToolPart = (text, next) =>
  OUTPUT.test(next) || (next.startsWith('│') && COMMAND_RUN.test(text));
const NOISE = [
  // Tables, boxes, tool calls and headings.
  /^[─━│┃┌┐└┘├┤┬┴┼╭╮╰╯║╔╚╠═╹▀▄█▌▐░▣⎿∷→←$✱⚙%~#]/u,
  // "✻ Churned for 13s", "✽ Lollygagging… (2m)".
  /^[^\p{Letter}\p{Number}\s]\s+\p{Uppercase_Letter}[\p{Letter}\p{Mark}'-]+(?:…| for \d)/u,
  /^(?:[●•⏺]\s+)?(?:Cogitated|Thought|Worked) for \d/u,
  // Only as tools write them: a message can start with the same word.
  /^[●•⏺]\s+(?:Background command "|Conversation reverted|Explored$|Exploring$|Updated Plan$|Wait(?:ed|ing) for background)/u,
  /^[●•⏺]\s.*\d (?:files?|patterns?|shell commands?)…?(?: · .*)?$/u,
  /^[●•⏺]\s+(?:Added|Deleted|Edited)\b.*\(\+\d+ -\d+\)/u,
  /esc to interrupt/u,
  /How is Claude doing this session/u,
  // "● Bash(git status)".
  /^[●•⏺]\s+\w+\(/u,
  /^[^●•⏺].*…(?:\s*\([^)]*\))?$/u,
  // OpenCode's "Build · Model · 1m 47s · 193.4 tok/s".
  /\btok\/s$/u,
];
// A scrollbar or a box's edge beside the text.
const EDGE = /^[▀▄█▌▐](?:\s+|$)|\s[▀▄█▌▐]$/u;
const SENTENCE_END =
  /(?<=[.!?]["')\]]?) (?=[\p{Uppercase_Letter}\p{Number}"'(])|(?<=[。！？])(?=.)/u;
// Japanese often asks with "か。".
const ASKS =
  /(?:[?？؟]|か。)["')\]`*]*(?:\s*\p{Extended_Pictographic}\p{Mark}?)*$/u;
const FIRST_ANSWER = /^(?:[❯›]\s*)?1[.)]\s/u;
const PERMISSION = /Permission required/u;
const BOX_EDGE = /^[┃△\s]+/u;
// The keys under OpenCode's question, and what it adds to one with several answers.
const DISMISS = /\besc dismiss$/u;
const SELECT_ALL = /\(select all that apply\)$/u;
// Between the box and OpenCode's sidebar.
const WIDE_GAP = /\s{3,}/u;
const BLANK_LINES = /\n{2,}/u;
const PICKED_ANSWER = /^\s*[❯›]\s*\d+[.)]\s/u;
// Asked before any command, so it says nothing by itself.
const ANY_COMMAND =
  /^(?:allow (?:command|this)|do you want to (?:allow|continue|make this edit|proceed)|permission required|would you like to (?:make|proceed|run))/iu;

// The start of a text, not ending in half a character (an emoji's first half).
const HALF = /[\uD800-\uDBFF]$/u;
export const startOf = (text, length) =>
  text.slice(0, length).replace(HALF, '').trimEnd();

const shorten = (text) => {
  const flat = text.replaceAll(/\s+/gu, ' ').replaceAll('**', '').trim();
  return flat.length > MAX_LENGTH ? `${startOf(flat, MAX_LENGTH - 1)}…` : flat;
};

// Terminal rows as lines of text; one that wraps goes on in the next.
export const linesOf = (rows) => {
  const lines = [];
  let open = false;
  for (const { cells, wrapped } of rows) {
    const text = cells.map((cell) => cell.text || ' ').join('');
    if (open) lines[lines.length - 1] += text;
    else lines.push(text);
    open = wrapped;
  }
  return lines.map((line) => line.trimEnd());
};

// Where the input box and what is under it start, or null without one: a
// dialog is up instead.
const inputStart = (lines) => {
  const last = lines.findLastIndex(Boolean);
  // Claude Code's is between two rules, however much is typed in it.
  const closing = lines.findLastIndex((line) => RULE.test(line));
  const opening = lines
    .slice(0, Math.max(closing, 0))
    .findLastIndex((line) => RULE.test(line));
  if (
    opening !== -1 &&
    INPUT.test(lines[opening + 1]) &&
    last - closing <= BELOW_MENU
  ) {
    return opening;
  }
  const bottom = lines.findLastIndex((line) => INPUT.test(line));
  if (
    bottom !== -1 &&
    lines.slice(bottom + 1, last + 1).filter(Boolean).length <= BELOW_INPUT &&
    // A dialog's picked answer ("❯ 1. Yes") isn't an input box.
    !PICKED_ANSWER.test(lines[bottom])
  ) {
    return bottom;
  }
  let box = lines.findLastIndex((line) => BOX.test(line));
  if (box === -1 || last - box > BELOW_INPUT) return null;
  while (box > 0 && BOX.test(lines[box - 1])) box -= 1;
  return box;
};

const kindOf = (text, next) => {
  if (RECAP.test(text)) return 'recap';
  if (INPUT.test(text) || BOX.test(text)) return 'person';
  if (NOISE.some((noise) => noise.test(text))) return 'noise';
  if (MESSAGE.test(text)) {
    return next && isToolPart(text, next) ? 'noise' : 'message';
  }
  return LIST_ITEM.test(text) ? 'item' : 'text';
};

// The lines as blocks: paragraphs, list items, messages and the rest.
const blocksOf = (lines) => {
  const blocks = [];
  let isOpen = false;
  for (const line of lines) {
    const text = line.trim().replace(EDGE, '').trim();
    if (!text || RULE.test(line)) isOpen = false;
    else if (isOpen && !STARTS.test(text)) blocks.at(-1).push(text);
    else {
      blocks.push([text]);
      // A line in OpenCode's side box is the person's, or a thought.
      isOpen = !BOX.test(line);
    }
  }
  return blocks.map((parts, i) => ({
    kind: kindOf(parts.join(' '), blocks[i + 1]?.[0]),
    text: parts.join(' '),
  }));
};

const questionIn = (text) =>
  text.split(SENTENCE_END).findLast((sentence) => ASKS.test(sentence)) ?? null;

// A few words, or a line that leads into a list, say too little by themselves,
// unless they ask something. Not every language has spaces.
const LEAST_LETTERS = 16;
const isProse = ({ kind, text }) =>
  kind === 'message' ||
  (kind === 'text' &&
    (ASKS.test(text) || (!text.endsWith(':') && text.length >= LEAST_LETTERS)));

const said = (text, { isQuestion = false, isSure = true } = {}) => {
  const clean = shorten(text.replace(MESSAGE, ''));
  return clean ? { isQuestion, isSure, text: clean } : null;
};
// A paragraph without a mark may only be the end of what it said.
const saidBy = (block) =>
  block
    ? said(block.text.replace(RECAP, '').replace(RECAP_HINT, ''), {
        isSure: block.kind !== 'text',
      })
    : null;

// What came after the person's last message. In Claude Code and Codex, plain
// text right under that is still theirs.
const turnOf = (blocks) => {
  const at = blocks.findLastIndex((block) => block.kind === 'person');
  const turn = blocks.slice(at + 1);
  if (at === -1 || !INPUT.test(blocks[at].text)) return turn;
  const start = turn.findIndex(
    (block) => block.kind !== 'text' && block.kind !== 'item',
  );
  return start === -1 ? [] : turn.slice(start);
};

const lastOf = (blocks, kind) =>
  blocks.findLast((block) => block.kind === kind);

// A dialog's question, above its answers; one asked before any command says
// less than what the agent said it would do.
const fromDialog = (blocks) => {
  const answers = blocks.findLastIndex((block) =>
    FIRST_ANSWER.test(block.text),
  );
  const question = (answers === -1 ? blocks : blocks.slice(0, answers))
    .slice(-DIALOG_BLOCKS)
    .map((block) => questionIn(block.text))
    .findLast(Boolean);
  if (!question) return null;
  const message = lastOf(turnOf(blocks.slice(0, answers)), 'message');
  return message && ANY_COMMAND.test(question)
    ? saidBy(message)
    : said(question, { isQuestion: true });
};

// OpenCode's, in its side box: what it wants to do is on the next line.
const fromPermission = (lines) => {
  const at = lines.findLastIndex((line) => PERMISSION.test(line));
  if (at === -1) return null;
  const what = lines
    .slice(at + 1)
    .map((line) => line.replace(BOX_EDGE, '').trim())
    .find(Boolean);
  return said(what ? `Permission required: ${what}` : 'Permission required', {
    isQuestion: true,
  });
};

// OpenCode's question, in its side box too: right above its answers, or none once
// all are given and it only waits for the person to send them.
const fromQuestion = (lines) => {
  const end = lines.findLastIndex(Boolean);
  if (end === -1 || !BOX.test(lines[end])) return null;
  const start = lines.findLastIndex((line, i) => i < end && !BOX.test(line));
  const inside = lines
    .slice(start + 1, end + 1)
    .map((line) => line.replace(BOX_EDGE, '').trim().split(WIDE_GAP)[0]);
  const isQuestion =
    inside.some((line) => DISMISS.test(line)) &&
    inside.every((line) => !PERMISSION.test(line));
  if (!isQuestion) return null;
  const answers = inside.findIndex((line) => FIRST_ANSWER.test(line));
  if (answers === -1) return said('Check your answers', { isQuestion: true });
  const above = inside.slice(0, answers).join('\n').trim().split(BLANK_LINES);
  return said(above.at(-1).replace(SELECT_ALL, ''), { isQuestion: true });
};

const fromWorking = (turn) =>
  saidBy(lastOf(turn, 'message') ?? lastOf(turn, 'recap'));

// A command of Claude Code's own ("❯ /usage") doesn't set the agent going.
const COMMAND = /^❯\s+\//u;

// What can still come after a question to the person ("Let me know."), in
// paragraphs.
const MOST_AFTER = 2;
// A question that wants the person's word, which more text can follow. Another
// one counts only as the last thing said, as an agent answers many itself ("Why
// did it fail? The cache was stale.").
const OFFER = /^(?:[^?]*[,:;–—] )?(?:can|could|may|shall|should) (?:i|we)\b/iu;
const TO_PERSON = /\b(?:are|can|could|did|do|have|will|would) you\b|\byour\b/iu;
const wantsWord = (question) =>
  OFFER.test(question) || TO_PERSON.test(question);
const ANSWERED = /^(?:because|no|yes)\b/iu;
const openQuestion = (prose) => {
  const sentences = prose
    .slice(-MOST_AFTER - 1)
    .flatMap(({ text }) => text.split(SENTENCE_END));
  const at = sentences.findLastIndex((sentence) => ASKS.test(sentence));
  if (at === -1) return null;
  const after = sentences.slice(at + 1);
  const isOpen =
    after.length === 0 ||
    (wantsWord(sentences[at].replace(MESSAGE, '')) && !ANSWERED.test(after[0]));
  return isOpen ? sentences[at] : null;
};

const fromFinished = (blocks) => {
  const turn = turnOf(blocks);
  const prose = turn.filter(isProse);
  const person = blocks.findLastIndex((block) => block.kind === 'person');
  // A command of the agent's own ("/model") answers nothing.
  if (prose.length === 0 && person > 0 && COMMAND.test(blocks[person].text)) {
    return fromFinished(blocks.slice(0, person));
  }
  const question = openQuestion(prose);
  if (question) return said(question, { isQuestion: true });
  const message = turn.findLastIndex((block) => block.kind === 'message');
  const recap = turn.findLastIndex((block) => block.kind === 'recap');
  // A message starts with what matters; without a mark, only its end is sure.
  return saidBy(
    recap > message ? turn[recap] : (turn[message] ?? prose.at(-1)),
  );
};

// Claude Code's notice that the account is out of usage, and what it then says
// of going on by itself.
const LIMIT =
  /^⎿\s+You(?:'ve hit your .*limit|'re out of (?:extra usage|usage credits)) · resets (?<resets>[^(]+?)(?: \((?<zone>[^)]+)|$)/u;
const GOES_ON = /^∷ .*(?:continu\w* automatically|automatic continue)/iu;
const RESUMES = /set to continue automatically/iu;
const IS_RESET = /limit reset ·|available again/iu;
// Claude Code's own question can come after the notice.
const SURVEY = /How is Claude doing this session/u;
const goesOn = ({ kind, text }) =>
  (MESSAGE.test(text) && !SURVEY.test(text)) ||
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

// Whether a usage limit stopped the agent: `resets`, when it is over in Claude
// Code's words, `zone`, the time zone it names, and `resumes`, whether it then
// goes on by itself. Null when it went on after the notice.
export const limitIn = (lines, status) => {
  const start = status === 'working' ? null : inputStart(lines);
  if (start === null) return null;
  const blocks = blocksOf(joinDots(lines.slice(0, start)));
  const at = blocks.findLastIndex(({ text }) => LIMIT.test(text));
  if (at === -1) return null;
  const after = blocks.slice(at + 1);
  if (after.some((block) => goesOn(block))) return null;
  const last = after.findLast(({ text }) => GOES_ON.test(text));
  const { resets, zone = null } = LIMIT.exec(blocks[at].text).groups;
  return {
    resets,
    resumes: Boolean(last) && RESUMES.test(last.text),
    zone,
  };
};

// OpenCode's sidebar, in a wide window, is beside its messages; its input box is
// as wide as them.
const BOX_BOTTOM = /^\s*╹▀{60,}/u;
const withoutSidebar = (lines) => {
  const bottom = lines.findLast((line) => BOX_BOTTOM.test(line));
  if (!bottom) return lines;
  const [{ length }] = BOX_BOTTOM.exec(bottom);
  return lines.map((line) => line.slice(0, length).trimEnd());
};

export const summaryOf = (screen, status) => {
  const lines = withoutSidebar(screen);
  const start = inputStart(lines);
  const blocks = blocksOf(start === null ? lines : lines.slice(0, start));
  if (status === 'working') return fromWorking(turnOf(blocks));
  const boxed =
    status === 'blocked'
      ? (fromQuestion(lines) ?? fromPermission(lines))
      : null;
  if (boxed) return boxed;
  if (start !== null) return fromFinished(blocks);
  return status === 'blocked' ? fromDialog(blocks) : null;
};
