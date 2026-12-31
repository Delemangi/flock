// What an agent last said, from the text on its screen: the question it asks,
// its recap, or its last message. Null when the screen doesn't make that clear.
// Free of Herdr imports so the Node tests can load it.

// Enough for the tooltip; a row shows as much as fits.
const MAX_LENGTH = 240;
// The input box is at the bottom, with only a few status lines under it.
const BELOW_INPUT = 8;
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
const STARTS = /^(?:[●•⏺※↳✻✽✶✢·*❯›⎿└├│┌┃╹▄▀]|-\s|\d+[.)]\s|#{1,6}\s)/u;
// The output of a tool, which makes the block above it that tool's.
const OUTPUT = /^[⎿└├│┌]/u;
const NOISE = [
  // Tables, boxes, tool calls and headings.
  /^[─━│┃┌┐└┘├┤┬┴┼╭╮╰╯║╔╚╠═╹▀▄█▌▐░▣⎿→←$✱⚙%~#]/u,
  // "✻ Churned for 13s", "✽ Lollygagging… (2m)".
  /^[^\p{Letter}\p{Number}\s]\s+\p{Uppercase_Letter}[\p{Letter}\p{Mark}'-]+(?:…| for \d)/u,
  /^(?:[●•⏺]\s+)?(?:Cogitated|Thought|Worked) for \d/u,
  /^[●•⏺]\s+(?:Background command|Conversation reverted|Edited|Explored|Exploring|Ran|Running|Updated Plan|Waited|Waiting)\b/u,
  // "● Bash(git status)", "● Reading 2 files…".
  /^[●•⏺]\s+\w+\(/u,
  /…(?:\s*\([^)]*\))?$/u,
  // OpenCode's "Build · Model · 1m 47s · 193.4 tok/s".
  /\btok\/s$/u,
];
// A scrollbar or a box's edge beside the text.
const EDGE = /^[▀▄█▌▐](?:\s+|$)|\s[▀▄█▌▐]$/u;
const SENTENCE_END =
  /(?<=[.!?]["')\]]?) (?=[\p{Uppercase_Letter}\p{Number}"'(])/u;
const ASKS = /\?["')\]]*$/u;
const PICKED_ANSWER = /^\s*[❯›]\s*\d+[.)]\s/u;
// Asked before any command, so it says nothing by itself.
const ANY_COMMAND =
  /^(?:allow (?:command|this)|do you want to (?:allow|continue|make this edit|proceed)|permission required|would you like to (?:make|proceed|run))/iu;

const shorten = (text) => {
  const flat = text.replaceAll(/\s+/gu, ' ').replaceAll('**', '').trim();
  return flat.length > MAX_LENGTH
    ? `${flat.slice(0, MAX_LENGTH - 1).trimEnd()}…`
    : flat;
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
  const bottom = lines.findLastIndex((line) => INPUT.test(line));
  if (
    bottom !== -1 &&
    lines.slice(bottom + 1, last + 1).filter(Boolean).length <= BELOW_INPUT &&
    // A dialog's picked answer ("❯ 1. Yes") isn't an input box.
    !PICKED_ANSWER.test(lines[bottom])
  ) {
    const above = lines.slice(0, bottom).findLastIndex(Boolean);
    return above !== -1 && RULE.test(lines[above]) ? above : bottom;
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
    return next && OUTPUT.test(next) ? 'noise' : 'message';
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

// A few words, or a line that leads into a list, say too little by themselves.
const LEAST_WORDS = 4;
const isProse = ({ kind, text }) =>
  kind === 'message' ||
  (kind === 'text' &&
    !text.endsWith(':') &&
    text.split(' ').length >= LEAST_WORDS);

const said = (text, isQuestion = false) => {
  const clean = shorten(text);
  return clean ? { isQuestion, text: clean } : null;
};
const saidBy = (block) =>
  block
    ? said(
        block.text
          .replace(RECAP, '')
          .replace(RECAP_HINT, '')
          .replace(MESSAGE, ''),
      )
    : null;

// A dialog's question; one asked before any command says less than what the
// agent said it would do.
const fromDialog = (blocks) => {
  const question = blocks
    .slice(-DIALOG_BLOCKS)
    .map((block) => questionIn(block.text))
    .findLast(Boolean);
  if (!question) return null;
  const message = blocks.findLast((block) => block.kind === 'message');
  return message && ANY_COMMAND.test(question)
    ? saidBy(message)
    : said(question, true);
};

const fromWorking = (blocks) =>
  saidBy(
    blocks.findLast((block) => block.kind === 'message') ??
      blocks.findLast((block) => block.kind === 'recap'),
  );

const fromFinished = (blocks) => {
  // Only what came after the person's last message.
  const turn = blocks.slice(
    blocks.findLastIndex((block) => block.kind === 'person') + 1,
  );
  const prose = turn.filter(isProse);
  const question = prose.length > 0 ? questionIn(prose.at(-1).text) : null;
  if (question) return said(question, true);
  const message = turn.findLastIndex((block) => block.kind === 'message');
  const recap = turn.findLastIndex((block) => block.kind === 'recap');
  // A message starts with what matters; without a mark, only its end is sure.
  return saidBy(
    recap > message ? turn[recap] : (turn[message] ?? prose.at(-1)),
  );
};

export const summaryOf = (lines, status) => {
  const start = inputStart(lines);
  const blocks = blocksOf(start === null ? lines : lines.slice(0, start));
  if (status === 'working') return fromWorking(blocks);
  if (status === 'blocked' && start === null) return fromDialog(blocks);
  return start === null ? null : fromFinished(blocks);
};
