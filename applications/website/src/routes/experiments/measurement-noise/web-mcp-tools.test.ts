import { describe, expect, it } from 'vitest';

import { toModelContextTools } from '$lib/experiments/web-mcp/tools';

import { MAX_ROWS } from './compare';
import { createWebMcpTools } from './web-mcp-tools';
import type { MeasurementNoisePage, TaskRow } from './web-mcp-tools';

type Answer = {
  example: {
    paired: boolean;
    verdict: string;
    tasksQuickerUnderB?: number;
    answer?: { headline: string; tone: string | null };
  };
  yours: {
    rows: { task: number; a: string; b: string }[];
    summary: string | null;
    rowNotes: string[];
    result: {
      verdict: string;
      minutesBSaves: number;
      answer: { headline: string; tone: string | null; toneLabel: string | null };
    } | null;
    noVerdictBecause: string | null;
  };
};

const setUp = (): {
  call: (name: string, input?: object) => Promise<unknown>;
  state: { examplePaired: boolean; gridPaired: boolean; rows: TaskRow[] };
} => {
  const state = {
    examplePaired: false,
    gridPaired: true,
    rows: Array.from({ length: 5 }, () => ({ a: '', b: '' })),
  };
  const page: MeasurementNoisePage = {
    examplePaired: () => state.examplePaired,
    setExamplePaired: (paired) => {
      state.examplePaired = paired;
    },
    rows: () => state.rows.map((row) => ({ ...row })),
    gridPaired: () => state.gridPaired,
    setGridPaired: (paired) => {
      state.gridPaired = paired;
    },
    setCell: (index, side, text) => {
      state.rows[index][side] = text;
    },
    addRow: () => {
      state.rows.push({ a: '', b: '' });

      return Promise.resolve();
    },
    loadSample: () => {
      state.rows = [
        { a: '40', b: '35' },
        { a: '55', b: '46' },
        { a: '30', b: '26' },
        { a: '70', b: '60' },
        { a: '45', b: '38' },
      ];
      state.gridPaired = true;
    },
    startBlank: () => {
      state.rows = Array.from({ length: 5 }, () => ({ a: '', b: '' }));
    },
    pasteTimings: (text) => {
      state.rows = text
        .trim()
        .split('\n')
        .map((line) => {
          const [a = '', b = ''] = line.split('\t');

          return { a, b };
        });

      return `Filled ${state.rows.length} tasks from your paste.`;
    },
    settled: () => Promise.resolve(),
  };
  const tools = toModelContextTools('measurement-noise', createWebMcpTools(page));
  const options = { signal: new AbortController().signal };

  return {
    state,
    call: (name, input = {}) => {
      const tool = tools.find((candidate) => candidate.name === `measurement_noise_${name}`);
      if (!tool) throw new Error(`No tool named ${name}.`);

      return tool.execute(input, options);
    },
  };
};

const fillTimes = [
  { task: 1, a: 40, b: 35 },
  { task: 2, a: 55, b: 46 },
  { task: 3, a: 30, b: 26 },
  { task: 4, a: 70, b: 60 },
  { task: 5, a: 45, b: 38 },
];

describe('measurement noise WebMCP tools', () => {
  it('reads the example as unpaired, with no verdict for an empty grid', async () => {
    const { call } = setUp();

    const result = (await call('get_comparison')) as Answer;

    expect(result.example).toMatchObject({ paired: false, verdict: 'cant-tell' });
    expect(result.yours.result).toBeNull();
    expect(result.yours.noVerdictBecause).toBe(
      'Fill in both times for at least two tasks to get a verdict.',
    );
  });

  it('pairs the example and finds the difference distinguishable', async () => {
    const { call, state } = setUp();

    const result = (await call('set_example_design', { paired: true })) as Answer;

    expect(state.examplePaired).toBe(true);
    expect(result.example).toMatchObject({
      verdict: 'distinguishable',
      tasksQuickerUnderB: 5,
    });
  });

  it('types times into the grid and returns the verdict the page shows', async () => {
    const { call, state } = setUp();

    const result = (await call('set_task_times', { tasks: fillTimes })) as Answer;

    expect(state.rows[0]).toEqual({ a: '40', b: '35' });
    expect(result.yours.result).toMatchObject({ verdict: 'distinguishable' });
    expect(result.yours.summary).toBe('Using 5 of 5 tasks.');
  });

  it('switches the grid to unpaired and gets a different verdict', async () => {
    const { call } = setUp();
    await call('set_task_times', { tasks: fillTimes });

    const result = (await call('set_grid_design', { paired: false })) as Answer;

    expect(result.yours.result?.verdict).toBe('cant-tell');
  });

  it('adds rows for a task past the end, and clears a cell with an empty string', async () => {
    const { call, state } = setUp();

    await call('set_task_times', { tasks: [{ task: 7, a: '12', b: 9 }] });
    expect(state.rows).toHaveLength(7);
    expect(state.rows[6]).toEqual({ a: '12', b: '9' });

    const result = (await call('set_task_times', { tasks: [{ task: 7, b: '' }] })) as Answer;
    expect(state.rows[6]).toEqual({ a: '12', b: '' });
    expect(result.yours.rowNotes).toEqual(['Task 7: missing B, so this task is left out.']);
  });

  it('refuses text that is not minutes, and changes nothing', async () => {
    const { call, state } = setUp();

    const result = await call('set_task_times', {
      tasks: [
        { task: 1, a: 40 },
        { task: 2, b: 'abc' },
      ],
    });

    expect(result).toMatchObject({ ok: false });
    expect(JSON.stringify(result)).toContain('Task 2, B');
    expect(state.rows[0].a).toBe('');
    await expect(call('set_task_times', { tasks: [{ task: 1, a: -3 }] })).resolves.toMatchObject({
      ok: false,
    });
  });

  it('refuses a task number outside the grid', async () => {
    const { call, state } = setUp();

    await expect(call('set_task_times', { tasks: [{ task: 0, a: 1 }] })).resolves.toMatchObject({
      ok: false,
    });
    await expect(
      call('set_task_times', { tasks: [{ task: MAX_ROWS + 1, a: 1 }] }),
    ).resolves.toMatchObject({ ok: false });
    expect(state.rows).toHaveLength(5);
  });

  it('refuses an absurdly large time, as a number or as text', async () => {
    const { call, state } = setUp();

    await expect(call('set_task_times', { tasks: [{ task: 1, a: 1e300 }] })).resolves.toMatchObject(
      { ok: false },
    );
    await expect(
      call('set_task_times', { tasks: [{ task: 1, a: '1e300' }] }),
    ).resolves.toMatchObject({ ok: false });
    expect(state.rows[0].a).toBe('');
  });

  it('adds one row, and stops at the limit', async () => {
    const { call, state } = setUp();

    await call('add_task');
    expect(state.rows).toHaveLength(6);

    while (state.rows.length < MAX_ROWS) state.rows.push({ a: '', b: '' });

    await expect(call('add_task')).resolves.toMatchObject({ ok: false });
    expect(state.rows).toHaveLength(MAX_ROWS);
  });

  it('pastes timings, refuses text with none, and uses the page words in its answer', async () => {
    const { call, state } = setUp();

    const result = (await call('paste_timings', { text: '40\t35\n55\t46\n30\t26' })) as Answer & {
      pasteResult: string;
    };
    expect(state.rows).toHaveLength(3);
    expect(result.pasteResult).toBe('Filled 3 tasks from your paste.');
    expect(result.yours.result?.answer).toMatchObject({ tone: null, toneLabel: null });

    const before = state.rows.length;
    await expect(call('paste_timings', { text: '   \n  ' })).resolves.toMatchObject({ ok: false });
    expect(state.rows).toHaveLength(before);
  });

  it('refuses a paste that holds words and no numbers, and leaves the grid alone', async () => {
    const { call, state } = setUp();
    const before = structuredClone(state.rows);

    const result = (await call('paste_timings', { text: 'review\tslow\ndeploy\tfast' })) as {
      ok: boolean;
      error: string;
    };

    expect(result.ok).toBe(false);
    expect(result.error).toContain('None of that reads as a number of minutes');
    expect(state.rows).toEqual(before);
  });

  it('loads the sample and starts blank', async () => {
    const { call, state } = setUp();

    const sample = (await call('load_sample')) as Answer;
    expect(sample.yours.result?.verdict).toBe('distinguishable');
    expect(sample.yours.result?.answer.headline).toBe(
      'B is 3.83–10.17 minutes faster per task than A.',
    );

    const blank = (await call('start_blank')) as Answer;
    expect(blank.yours.result).toBeNull();
    expect(state.rows.every((row) => row.a === '' && row.b === '')).toBe(true);
  });

  it('reports the same next steps the page shows for a can’t tell verdict', async () => {
    const { call } = setUp();

    const result = (await call('get_comparison')) as Answer;

    expect(result.example).toMatchObject({
      answer: { tone: null, headline: 'Can’t tell yet whether B is faster.' },
    });
  });
});
