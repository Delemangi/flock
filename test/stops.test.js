// Agents that stopped early, by what each program then has on its screen.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { createMessages } from '../mods/flock/messages.js';
import { isCutOff, limitIn } from '../mods/flock/stops.js';
import { summaryOf } from '../mods/flock/summary.js';

const IDLE = 'idle';
const RULE = '─'.repeat(60);
const SAID = 'I will run the tests next.';

const claude = (...lines) => [
  '❯ Fix the login',
  '',
  `● ${SAID}`,
  '',
  ...lines,
  '',
  RULE,
  '❯ ',
  RULE,
  '  ? for shortcuts',
];
const codex = (...lines) => [
  '› Fix the login',
  '',
  `• ${SAID}`,
  '',
  ...lines,
  '',
  '› Ask Codex to do anything',
  '',
  '  gpt-6.3-astra medium · Context 57% left',
];
const FOOTER = '     Build · Some Model · 23.1s';
const openCode = (...lines) => [
  '  ┃',
  '  ┃  Fix the login',
  '  ┃',
  '',
  `     ${SAID}`,
  '',
  ...lines,
  '',
  FOOTER,
  '',
  '  ┃',
  '  ┃',
  '  ┃  Build · Some Model',
  `  ╹${'▀'.repeat(80)}`,
  '  ~                       151.5K (15%)',
];
const notice = (title, body) => [
  '  ┃',
  `  ┃ ${title}`,
  ...body.map((line) => `  ┃ ${line}`),
  '  ┃',
];

const resetsOf = (screen) => limitIn(screen, IDLE)?.resets;

describe("Codex's usage limit", () => {
  const PLUS = [
    '■ You’ve hit your usage limit. Upgrade to Pro (https://chatgpt.com/explore/pro), visit',
    'https://chatgpt.com/settings/usage to purchase more credits or try again at 2:54 AM.',
  ];

  test('is read with its time', () => {
    assert.deepEqual(limitIn(codex(...PLUS), IDLE), {
      resets: '2:54 AM',
      resumes: false,
      zone: null,
    });
    const day =
      '■ You’ve hit your usage limit for GPT-6. Switch to another model now, or try again at Jan 3rd, 2027 2:54 AM.';
    assert.equal(resetsOf(codex(day)), 'Jan 3rd, 2027 2:54 AM');
  });

  test('can have no time', () => {
    for (const text of [
      '■ You’ve hit your usage limit. To get more access now, send a request to your admin or try again later.',
      "■ You're out of credits. Your workspace is out of credits. Add credits to continue using Codex.",
      '■ You hit your spend cap set in your workspace. Increase your spend cap to continue.',
      "■ Usage limit reached. You've reached your usage limit. Increase your limits to continue using codex.",
    ]) {
      assert.equal(resetsOf(codex(text)), null);
    }
  });

  test('stays under its reminder and a command, until the agent goes on', () => {
    const hint =
      '• You have 2 usage limit resets available. Run /usage to use one.';
    const screen = codex(...PLUS, '', hint);
    assert.equal(resetsOf(screen), '2:54 AM');
    assert.equal(summaryOf(screen, IDLE).text, SAID);
    assert.equal(resetsOf(codex(...PLUS, '', '› /status')), '2:54 AM');
    assert.equal(
      limitIn(codex(...PLUS, '', '› go on', '', '• Done.'), IDLE),
      null,
    );
    assert.equal(limitIn(codex(...PLUS), 'working'), null);
  });
});

describe("OpenCode's usage limit", () => {
  const GO = 'OpenCode Go 5-hour limit reached';
  const keepGoing = 'Switch to a free model with ctrl+x m to continue.';

  test('is read with its time', () => {
    const screen = openCode(
      ...notice(GO, [
        'Resets 2:54 AM today. Switch to a free model',
        'with ctrl+x m to continue.',
        '',
        'Turn on Use balance:',
        'https://opencode.ai/console',
      ]),
    );
    assert.deepEqual(limitIn(screen, IDLE), {
      resets: '2:54 AM today',
      resumes: false,
      zone: null,
    });
    // The notice isn't taken for the person's words.
    assert.equal(summaryOf(screen, IDLE).text, SAID);
    assert.equal(isCutOff(screen, IDLE), false);
    const day = notice(GO, [`Resets Jan 20. ${keepGoing}`]);
    assert.equal(resetsOf(openCode(...day)), 'Jan 20, 12am');
  });

  test('can have no time', () => {
    assert.equal(
      resetsOf(openCode(...notice('Your balance is empty', [keepGoing]))),
      null,
    );
    assert.equal(
      resetsOf(openCode("     You've used today's free messages.")),
      null,
    );
    assert.equal(
      resetsOf(openCode('     Error: ChatGPT usage limit reached. Check it.')),
      null,
    );
  });

  test("isn't there once the person wrote again, or in their words", () => {
    const stopped = notice(GO, [`Resets 2:54 AM today. ${keepGoing}`]);
    assert.equal(
      limitIn(
        openCode(
          ...stopped,
          '',
          FOOTER,
          '',
          '  ┃',
          '  ┃  go on',
          '  ┃',
          '',
          '     Done.',
        ),
        IDLE,
      ),
      null,
    );
    assert.equal(
      limitIn(openCode('  ┃  The limit reached 5, why?'), IDLE),
      null,
    );
  });

  test("isn't one the person pasted and got an answer to", () => {
    const pasted = notice(GO, [`Resets 2:54 AM today. ${keepGoing}`]);
    const answer = 'It means that the plan is used up.';
    const screen = openCode(...pasted, '', `     ${answer}`);
    assert.equal(limitIn(screen, IDLE), null);
    assert.equal(summaryOf(screen, IDLE).text, answer);
  });

  test('right under what the person said', () => {
    const own = ['  ┃  Fix it all', '  ┃'];
    const screen = openCode(
      ...own,
      ...notice(GO, [`Resets 2:54 AM today. ${keepGoing}`]),
    );
    assert.equal(resetsOf(screen), '2:54 AM today');
  });
});

describe('an error that cut the agent off', () => {
  const LOST =
    '∷ API Error: Connection lost mid-response. The response above may be incomplete.';
  const BROKEN =
    '■ stream disconnected before completion: error sending request';
  const OVER = '     Error: The provider is overloaded';

  test('is seen in each program', () => {
    for (const screen of [
      claude(LOST),
      claude('  ⎿  API Error: 529 Overloaded. Try again in a moment.'),
      codex(BROKEN),
      codex('■ Selected model is at capacity. Please try a different model.'),
      openCode(OVER),
    ]) {
      assert.equal(isCutOff(screen, IDLE), true);
      assert.equal(isCutOff(screen, 'working'), false);
      assert.equal(limitIn(screen, IDLE), null);
    }
    assert.equal(summaryOf(claude(LOST), IDLE).text, SAID);
  });

  test('is over once the agent went on', () => {
    assert.equal(isCutOff(claude(LOST, '', '● All green.'), IDLE), false);
    assert.equal(isCutOff(claude(LOST, '', '❯ go on'), IDLE), false);
    assert.equal(isCutOff(claude(LOST, '', '❯ /usage'), IDLE), true);
    assert.equal(isCutOff(codex(BROKEN, '', '• All green.'), IDLE), false);
    assert.equal(
      isCutOff(openCode(OVER, '', FOOTER, '', '     Done now.'), IDLE),
      false,
    );
  });

  test('is seen above a line that tells the speed too, or no time', () => {
    for (const footer of [
      `${FOOTER} · 195.6 tok/s`,
      '     Build · Some Model · 1m 47s',
      '     Build · Some Model',
    ]) {
      const screen = openCode(OVER).map((line) =>
        line === FOOTER ? footer : line,
      );
      assert.equal(isCutOff(screen, IDLE), true);
    }
  });

  test("isn't one the person made, or one only spoken of", () => {
    for (const screen of [
      claude('● API Error: 500 is what the log says.'),
      claude('  ⎿  API Error: Request was aborted.'),
      codex('■ Conversation interrupted - tell the model what to do.'),
      codex("■ '/model' is disabled while a task is in progress."),
      openCode('     Error: no such file', '', '     That was the cause.'),
      openCode('  ┃  Error: what is this?'),
    ]) {
      assert.equal(isCutOff(screen, IDLE), false);
    }
  });

  test('is kept until the screen no longer has it', () => {
    let lines = claude(LOST);
    const messages = createMessages((_address, from, count) => ({
      rows: lines
        .slice(from, from + count)
        .map((text) => ({ cells: [{ text }], wrapped: false })),
      total: lines.length,
    }));
    messages.want([{ address: 't1', status: 'done' }], 0);
    assert.equal(messages.isCut('t1'), false);
    assert.equal(messages.tick(0), true);
    assert.equal(messages.isCut('t1'), true);
    const HOUR = 3_600_000;
    messages.tick(HOUR);
    lines = claude();
    assert.equal(messages.tick(2 * HOUR), true);
    assert.equal(messages.isCut('t1'), false);
  });
});
