import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { createMessages } from '../mods/flock/messages.js';
import { limitIn } from '../mods/flock/stops.js';
import { linesOf, startOf, summaryOf } from '../mods/flock/summary.js';

const RULE = '─'.repeat(60);
const INPUT = [
  RULE,
  '❯ ',
  RULE,
  '  web │ ⎇ main │ ctx 37%',
  '  ⏵⏵ bypass permissions on',
];
const FOOTER = '     Build · Some Model · 1m 47s · 193.4 tok/s        █';
const BOX = [
  '',
  '  ┃',
  '  ┃  Build · Some Model',
  '  ╹▀▀▀▀▀▀▀▀▀▀',
  '  ~/web:main',
];

const textOf = (lines, status = 'done') => summaryOf(lines, status)?.text;

const row = (text, wrapped = false) => ({
  cells: Array.from(text, (one) => ({
    text: one === ' ' ? '' : one,
    wide: false,
  })),
  wrapped,
});

const dialog = (question) => [
  "● I'll push the branch.",
  '',
  RULE,
  ` ${question}`,
  ' ❯ 1. Yes',
  '   2. No',
  '',
  ' Esc to cancel',
];

describe('what a finished agent last said', () => {
  const answer = [
    '❯ Look into the login',
    '',
    '● Bash(git log)',
    '  ⎿  Did it work? Yes.',
    '',
    '● The login form is fixed.',
    '',
    '  All 12 tests pass.',
  ];

  test('its question comes first, without what follows it', () => {
    const lines = [
      ...answer,
      '',
      '  It is ready. Should I merge #12 and deploy',
      '  it? The office network needs a key.',
      '',
      '✻ Churned for 13s',
      '',
      '※ recap: We fixed the login.',
      ...INPUT,
    ];
    assert.deepEqual(summaryOf(lines, 'done'), {
      isQuestion: true,
      isSure: true,
      text: 'Should I merge #12 and deploy it?',
    });
  });

  test('then a recap, else how its message starts', () => {
    const recap = [
      '✻ Churned for 13s · done 7:40 PM',
      '',
      '※ recap: We fixed the login; next is',
      '  the deploy. (turn off recaps in /config)',
    ];
    assert.equal(
      textOf([...answer, ...recap, ...INPUT]),
      'We fixed the login; next is the deploy.',
    );
    assert.equal(textOf([...answer, ...INPUT]), 'The login form is fixed.');
    // A recap from before that message is old news.
    assert.equal(
      textOf([...recap, ...answer.slice(1), ...INPUT]),
      'The login form is fixed.',
    );
  });

  test("a long command of Codex's isn't its message", () => {
    const lines = [
      '› Look at the history',
      '',
      '• I will look at the log first.',
      '',
      '• Ran git log --oneline --decorate',
      '  │ --all -n 20',
      '  └ e1cfed7 fix',
      '',
      '› Ask Codex to do anything',
    ];
    assert.equal(textOf(lines), 'I will look at the log first.');
  });

  test('a quote under a message leaves it one', () => {
    const SAID = 'The build fails because the key is missing.';
    const lines = [
      `• ${SAID}`,
      '',
      '│ Error: key not found',
      '',
      '› Ask Codex',
    ];
    assert.equal(textOf(['› Why?', '', ...lines]), SAID);
  });

  test("Codex's recap and OpenCode's last paragraph", () => {
    assert.equal(
      textOf([
        '• I would wait a week.',
        '',
        '  Worked for 14s • 4:08 PM',
        '',
        '  ↳ Recap: The report is sent.',
        '           Grading is still open.',
        '',
        '› Ask Codex to do anything',
        '',
        '  ~/web · Some Model · Ready',
      ]),
      'The report is sent. Grading is still open.',
    );
    assert.equal(
      textOf(
        [
          '  ┃  Update the server',
          '     Packages are clean now.             █',
          '                                         █',
          FOOTER,
          ...BOX,
        ],
        'idle',
      ),
      'Packages are clean now.',
    );
  });

  test('nothing when the screen has no message to be sure of', () => {
    assert.equal(
      textOf([String.raw`PS C:\work> dir`, 'one two three four']),
      undefined,
    );
    assert.equal(textOf(['     Debian', '', FOOTER, ...BOX]), undefined);
    assert.equal(textOf([]), undefined);
    assert.equal(textOf(INPUT), undefined);
  });

  test('a long one is cut', () => {
    const text = textOf([`● ${'word '.repeat(200)}`, ...INPUT]);
    assert.equal(text.length, 240);
    assert.ok(text.endsWith('…'));
  });
});

describe('what a working or waiting agent says', () => {
  test('working: its last message, not its tools', () => {
    assert.equal(
      textOf(
        [
          '● One test failed; checking why.',
          '',
          '● Reading the log',
          '  ⎿  $ cat log',
          '',
          '● Running 2 shell commands · 2m 18s…',
          '',
          '✽ Lollygagging… (2m 24s · ↓ 642 tokens)',
          ...INPUT,
        ],
        'working',
      ),
      'One test failed; checking why.',
    );
  });

  test("waiting: the dialog's question", () => {
    assert.deepEqual(summaryOf(dialog('Which database is live?'), 'blocked'), {
      isQuestion: true,
      isSure: true,
      text: 'Which database is live?',
    });
    // Asked before any command: what it is about to do says more.
    assert.equal(
      textOf(dialog('Do you want to proceed?'), 'blocked'),
      "I'll push the branch.",
    );
  });
});

test('wrapped terminal rows are one line', () => {
  assert.deepEqual(linesOf([row('one ', true), row('two  '), row('three')]), [
    'one two',
    'three',
  ]);
});

describe('reading screens', () => {
  const screens = new Map();
  const reads = [];
  const read = (address, from, count) => {
    const lines = screens.get(address);
    if (lines === undefined) throw new Error('gone');
    if (lines === null) return null;
    if (count > 1) reads.push(address);
    return {
      rows: lines.slice(from, from + count).map((line) => row(line)),
      total: lines.length,
    };
  };

  test('one at a time, again when the status changes or later', () => {
    const list = ['a', 'b', 'c', 'd'].map((address) => {
      screens.set(address, [`● Agent ${address} is done.`, ...INPUT]);
      return { address, status: 'done' };
    });
    const messages = createMessages(read);
    messages.want(list, 0);
    assert.equal(messages.of('a'), null);
    for (const now of [0, 400, 800, 1_200]) {
      assert.equal(messages.tick(now), true);
    }
    assert.equal(messages.tick(1_600), false);
    assert.deepEqual(reads, ['a', 'b', 'c', 'd']);
    assert.equal(messages.of('d').text, 'Agent d is done.');
    // Looking at a finished agent turns it idle, which is no news.
    messages.want([{ address: 'a', status: 'idle' }], 2_000);
    messages.tick(5_000);
    assert.equal(reads.length, 4);
    screens.set('a', ['● On it now.', ...INPUT]);
    messages.want([{ address: 'a', status: 'working' }], 5_000);
    messages.tick(5_100);
    assert.equal(messages.of('a').text, 'Agent a is done.');
    assert.equal(messages.tick(6_000), true);
    assert.equal(messages.of('a').text, 'On it now.');
    assert.equal(messages.tick(10_000), false);
    assert.equal(reads.length, 5);
    messages.tick(37_000);
    assert.equal(reads.length, 6);
  });

  test('looks further back only when the last rows say nothing', () => {
    const messages = createMessages(read);
    const long = [
      '● It is live.',
      '',
      ...Array.from({ length: 70 }, (_, i) => `- Detail ${i}`),
    ];
    screens.set('long', [...long, ...INPUT]);
    reads.length = 0;
    messages.want([{ address: 'long', status: 'done' }], 0);
    messages.tick(0);
    assert.equal(messages.of('long').text, 'It is live.');
    assert.equal(reads.length, 2);
  });

  // How often one agent's screen is looked at, over some minutes.
  const looksIn = (address, status, [from, to]) => {
    let looks = 0;
    const messages = createMessages((...args) => {
      if (args[2] === 1) looks += 1;
      return read(...args);
    });
    messages.want([{ address, status }], 0);
    for (let now = 0; now < to * 60_000; now += 400) {
      if (now === from * 60_000) looks = 0;
      messages.tick(now);
    }
    return looks;
  };

  test('one that stopped long ago is left alone', () => {
    screens.set('old', ['● It is live.', ...INPUT]);
    assert.ok(looksIn('old', 'idle', [0, 10]) > 3);
    assert.equal(looksIn('old', 'idle', [20, 60]), 0);
    // One without a screen may get one.
    screens.set('late', null);
    assert.ok(looksIn('late', 'idle', [20, 60]) > 10);
  });

  test('one that ran while its machine was away is read again', () => {
    screens.set('vps/t1', ['● First.', ...INPUT]);
    const messages = createMessages(read);
    const want = (since, now) =>
      messages.want([{ address: 'vps/t1', since, status: 'idle' }], now);
    const HOUR = 3_600_000;
    want(1, 0);
    messages.tick(0);
    messages.tick(HOUR);
    screens.set('vps/t1', ['● Second.', ...INPUT]);
    want(1, 2 * HOUR);
    messages.tick(3 * HOUR);
    assert.equal(messages.of('vps/t1').text, 'First.');
    want(2, 4 * HOUR);
    messages.tick(4 * HOUR + 1_000);
    assert.equal(messages.of('vps/t1').text, 'Second.');
    // Gone, nothing it said is kept.
    messages.want([], 5 * HOUR);
    assert.equal(messages.of('vps/t1'), null);
  });

  test('one that works without a word is read less often after a while', () => {
    screens.set('mute', ['']);
    assert.ok(looksIn('mute', 'working', [0, 1]) > 10);
    assert.ok(looksIn('mute', 'working', [2, 4]) <= 4);
  });

  test('an agent without a screen, or gone, has none', () => {
    const messages = createMessages(read);
    screens.set('x', null);
    const list = ['x', 'gone'].map((address) => ({ address, status: 'done' }));
    messages.want(list, 0);
    assert.equal(messages.tick(0), false);
    assert.equal(messages.tick(400), false);
    assert.equal(messages.of('x'), null);
    assert.equal(messages.of('gone'), null);
  });
});

describe('screens that could mislead', () => {
  const cases = [
    [
      'Codex at work',
      'working',
      [
        '• I will add the retry first.',
        '',
        '• Working (12s • esc to interrupt)',
      ],
      'I will add the retry first.',
    ],
    [
      'an edit',
      'working',
      [
        '• I will add it.',
        '',
        '• Added retry.py (+2 -0)',
        '    1 +import time',
      ],
      'I will add it.',
    ],
    [
      'a message before a table',
      'done',
      [
        '● Checking both.',
        '',
        '● The new one is faster:',
        '',
        '┌──┬──┐',
        '│ a│ b│',
      ],
      'The new one is faster:',
    ],
    [
      "the turn before the person's message",
      'working',
      ['● It is all live.', '', '❯ Now the next thing', '', '✽ Brewing… (3s)'],
      undefined,
    ],
    [
      "the person's own question",
      'done',
      ['● Hello there.', '', '❯ First part', '', '  Is this safe to run?'],
      undefined,
    ],
    [
      "Claude Code's survey",
      'done',
      [
        '● The login is fixed. Shall I deploy it?',
        '',
        '● How is Claude doing this session? (optional)',
        '  1: Bad  2: Fine',
      ],
      'Shall I deploy it?',
    ],
    [
      'a short question',
      'done',
      ['● I fixed it.', '', '  Merge **it?**'],
      'Merge it?',
    ],
    [
      'a question with its mark',
      'done',
      ['● Should I merge it?'],
      'Should I merge it?',
    ],
    [
      'a message that starts like a tool',
      'done',
      ['● Before.', '', '● Ran all 40 tests and two of them fail.'],
      'Ran all 40 tests and two of them fail.',
    ],
  ];
  for (const [name, status, lines, expected] of cases) {
    test(name, () => {
      assert.equal(textOf([...lines, '', ...INPUT], status), expected);
    });
  }

  test("a question's answers aren't the question", () => {
    assert.equal(
      textOf(
        [
          ' Which database should I use?',
          '',
          ' ❯ 1. Postgres',
          '   2. SQLite',
          '      Just testing? Pick this.',
        ],
        'blocked',
      ),
      'Which database should I use?',
    );
  });

  test("OpenCode's permission box", () => {
    assert.equal(
      textOf(
        [
          '     I will clean up.',
          '',
          '  ┃  △ Permission required',
          '  ┃  $ rm -r build',
          '  ╹▀▀▀',
        ],
        'blocked',
      ),
      'Permission required: $ rm -r build',
    );
  });

  test('typing in the input box changes nothing', () => {
    const typed = ['❯ 1. first', '  2. second', '', '  a', '  b', '  c', '  d'];
    const menu = Array.from({ length: 12 }, (_, i) => `  /command-${i}`);
    assert.equal(
      textOf(['● It is live.', '', RULE, ...typed, RULE, ...menu]),
      'It is live.',
    );
  });
});

const ZONE = 'Europe/Skopje';
describe('a usage limit that stopped the agent', () => {
  const BEFORE = [
    '❯ Fix the login',
    '',
    '● I will run the tests next.',
    '',
    '  Ran 1 shell command',
  ];
  const HIT =
    "  ⎿  You've hit your 5-hour limit · resets 9:40pm (Europe/Skopje)";
  const WAITS =
    '∷ Usage limit reached · set to continue automatically at 9:40pm';
  const limitOn = (...lines) =>
    limitIn([...BEFORE, ...lines, '', ...INPUT], 'idle');

  test('is read, and whether it goes on by itself', () => {
    assert.deepEqual(limitOn(HIT), {
      resets: '9:40pm',
      resumes: false,
      zone: ZONE,
    });
    assert.deepEqual(limitOn(HIT, '', WAITS), {
      resets: '9:40pm',
      resumes: true,
      zone: ZONE,
    });
    const cancelled =
      '∷ Automatic continue cancelled · /rate-limit-options to wait again';
    assert.equal(limitOn(HIT, '', WAITS, '', cancelled).resumes, false);
  });

  test('is read where a narrow screen breaks it', () => {
    const lines = [
      "  ⎿  You've hit your weekly limit · resets Jan",
      '     1, 2027, 8pm (Europe/Skopje)',
      '',
      '✻ Churned for 13s',
    ];
    assert.deepEqual(limitOn(...lines), {
      resets: 'Jan 1, 2027, 8pm',
      resumes: false,
      zone: ZONE,
    });
    const waits = [
      "  ⎿  You've hit your 5-hour limit · resets",
      '     9:40pm (Europe/Skopje)',
      '',
      '∷ Usage limit reached · set to continue',
      '  automatically at 9:40pm',
    ];
    assert.deepEqual(limitOn(...waits), {
      resets: '9:40pm',
      resumes: true,
      zone: ZONE,
    });
  });

  test('stays through commands, and a break before a dot', () => {
    const waits = {
      resets: '9:40pm',
      resumes: true,
      zone: ZONE,
    };
    const menu = ['', '❯ /rate-limit-options', '', WAITS];
    assert.deepEqual(limitOn(HIT, ...menu), waits);
    assert.equal(limitOn(HIT, '', '❯ /usage').resets, '9:40pm');
    assert.equal(limitOn(HIT, '', '❯ /review', '', '● On it.'), null);
    const broken = [
      "  ⎿  You've hit your 5-hour limit",
      '     · resets 9:40pm (Europe/Skopje)',
      '',
      '∷ Usage limit reached',
      '  · set to continue automatically at 9:40pm',
    ];
    assert.deepEqual(limitOn(...broken), waits);
  });

  test('stays when Claude Code asks how it is doing', () => {
    const SURVEY = '● How is Claude doing this session? (optional)';
    assert.equal(limitOn(HIT, '', SURVEY).resets, '9:40pm');
  });

  test('is over once anything follows, and none when only spoken of', () => {
    assert.equal(limitOn(HIT, '', '● All green.'), null);
    assert.equal(limitOn(HIT, '', '❯ go on', '', '● All green.'), null);
    assert.equal(
      limitOn(HIT, '', '∷ Usage limit reset · Continuing automatically'),
      null,
    );
    assert.equal(
      limitOn('', "● You've hit your 5-hour limit · resets 9:40pm"),
      null,
    );
    assert.equal(limitIn([...BEFORE, HIT, '', ...INPUT], 'working'), null);
  });

  test('is kept with what the agent last said, until it is gone', () => {
    let lines = [...BEFORE, HIT, '', ...INPUT];
    const messages = createMessages((_address, from, count) => ({
      rows: lines
        .slice(from, from + count)
        .map((text) => ({ cells: [{ text }], wrapped: false })),
      total: lines.length,
    }));
    messages.want([{ address: 't1', status: 'done' }], 0);
    assert.equal(messages.limitOf('t1'), null);
    assert.equal(messages.tick(0), true);
    assert.equal(messages.limitOf('t1').resets, '9:40pm');
    assert.equal(messages.of('t1').text, 'I will run the tests next.');
    const HOUR = 3_600_000;
    messages.tick(HOUR);
    lines = INPUT;
    messages.tick(2 * HOUR);
    assert.equal(messages.limitOf('t1'), null);
  });
});

test('a text is never cut in the middle of an emoji', () => {
  assert.equal(startOf('abc😀', 4), 'abc');
  assert.equal(startOf('abc😀', 5), 'abc😀');
  assert.equal(startOf('ab cd', 3), 'ab');
});

const MERGE = '● Shall I merge it?';
const wide = (left, right) => `${left.padEnd(80)}  ${right}`;
describe('whether an agent waits for an answer', () => {
  const rule = '─'.repeat(40);
  const asks = (...lines) =>
    summaryOf(['❯ Go on', '', ...lines, '', rule, '❯ ', rule], 'idle')
      ?.isQuestion;

  test('more can follow a question to the person', () => {
    for (const lines of [
      ['● It is ready. Shall I merge it?'],
      ['● Shall I merge it? I will wait for your word.'],
      [MERGE, '', '  Let me know and I will do it.'],
      ['● Shall I merge it? 🚀'],
      ['● Which do you prefer?', '', '  1. Postgres', '', '  I like Postgres.'],
      ['● Should I run this?', '', '    npm run deploy -- --all'],
      ['● 準備ができました。マージしてもよろしいですか。'],
      ['● Готово е. Да го спојам?'],
      [MERGE, '', '❯ /model', '  ⎿  Set model to Opus'],
    ]) {
      assert.equal(asks(...lines), true, lines.join(' / '));
    }
  });

  test('one it answers itself does not count', () => {
    for (const lines of [
      ['● Why did it fail? The cache was stale. It is fixed now.'],
      ['● Is it safe to deploy? Yes, all 40 tests pass.'],
      ['● Can we drop it? No, two callers use it.'],
      [
        MERGE,
        '',
        '  One.',
        '',
        '  It is a long way down.',
        '',
        '  And then some more text.',
        '',
        '  The end of all of it.',
      ],
      [MERGE, '', '❯ Yes', '', '● It is merged.'],
    ]) {
      assert.equal(asks(...lines), false, lines.join(' / '));
    }
  });

  test("OpenCode's sidebar is not part of it", () => {
    const screen = [
      wide('  ┃  Go on', 'Context'),
      '',
      wide('     It is ready. Shall I merge it?', '12% used'),
      wide('', '• context7    Connected'),
      wide('     Build · Model · 1m 2s · 90.1 tok/s', ''),
      '',
      '  ┃',
      '  ┃  Build · Model',
      `  ╹${'▀'.repeat(77)}`,
      '  ~                       ctrl+p commands',
    ];
    assert.deepEqual(summaryOf(screen, 'idle'), {
      isQuestion: true,
      isSure: true,
      text: 'Shall I merge it?',
    });
  });
});

// As OpenCode 2 draws them (1 has no "Questions").
const ABOVE = ['     I looked at the schema and both would work here.', ''];
const boxed = (...lines) => [...ABOVE, ...lines.map((line) => `  ┃  ${line}`)];

test("OpenCode's question is the one in its box", () => {
  const one = boxed(
    '',
    'Questions',
    '',
    'Which database should I use for the new',
    'service?            Context',
    '',
    '1. Postgres',
    '   Good for production',
    '2. Type your own answer',
    '',
    '↑↓ select  enter submit  esc dismiss     ~/work',
    '',
  );
  assert.deepEqual(summaryOf(one, 'blocked'), {
    isQuestion: true,
    isSure: true,
    text: 'Which database should I use for the new service?',
  });
  const several = boxed(
    ' Database   Features   Confirm',
    '',
    'Which features do you want? (select all that apply)',
    '',
    '1. [ ] Auth',
    '',
    '⇆ tab  ↑↓ select  enter toggle  esc dismiss',
  );
  assert.equal(textOf(several, 'blocked'), 'Which features do you want?');
  const last = boxed(
    'Database: Postgres',
    '',
    '⇆ tab  enter submit  esc dismiss',
  );
  assert.equal(textOf(last, 'blocked'), 'Check your answers');
});

test('running out of extra usage is a limit too', () => {
  const rule = '─'.repeat(40);
  const notice = "  ⎿  You're out of extra usage · resets 4pm (UTC)";
  assert.deepEqual(limitIn([notice, '', rule, '❯ ', rule], 'done'), {
    resets: '4pm',
    resumes: false,
    zone: 'UTC',
  });
});

test('a question is forgotten once the screen no longer has it', () => {
  const rule = '─'.repeat(40);
  let screen = [MERGE, '', rule, '❯ ', rule];
  const messages = createMessages(() => ({
    rows: screen.map((text) => ({
      cells: Array.from(text, (letter) => ({ text: letter })),
      wrapped: false,
    })),
    total: screen.length,
  }));
  const at = (now) => {
    messages.want([{ address: 'q', since: 1, status: 'idle' }], now);
    messages.tick(now);
    return messages.of('q')?.isQuestion ?? false;
  };
  assert.equal(at(0), true);
  assert.equal(at(20 * 60_000), true);
  // Cleared long after it stopped.
  screen = [rule, '❯ ', rule];
  assert.equal(at(23 * 60_000), false);
});
