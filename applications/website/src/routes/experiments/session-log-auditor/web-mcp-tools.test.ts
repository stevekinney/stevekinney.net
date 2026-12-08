import { describe, expect, it } from 'vitest';

import type { SourceFile } from '$lib/experiments/dropped-files';
import { toModelContextTools } from '$lib/experiments/web-mcp/tools';

import { analyze } from './analysis';
import { buildAnswer } from './answer';
import type { AuditData } from './audit-data';
import { fixtureLines, fixturePaths, readFixtures } from './fixture-reader';
import { readSessionFiles } from './read-sessions';
import { readSample } from './sample';
import { createWebMcpTools } from './web-mcp-tools';
import type { SessionLogAuditorPage } from './web-mcp-tools';

type Audit = {
  showing: string;
  headline: string;
  sessions: number;
  failedToolCalls: number;
  floorShare: number | null;
  totalClusters: number;
  clusters: { rank: number; signature: string | null; verdict: string; sessionsHit: number }[];
  signaturesWithheld: string | null;
  answer: { headline: string; tone: string | null; toneLabel: string | null; steps: string[] };
  status: string | null;
  error: string | null;
};

const sample = readSample();

const setUp = (): {
  call: (name: string, input?: object) => Promise<unknown>;
  state: { records: AuditData; status: string | null; error: string | null; reading: boolean };
} => {
  const state = {
    records: sample,
    status: null as string | null,
    error: null as string | null,
    reading: false,
  };
  const page: SessionLogAuditorPage = {
    records: () => state.records,
    isSample: () => state.records === sample,
    busy: () => state.reading,
    status: () => state.status,
    error: () => state.error,
    loadFiles: async (files: SourceFile[]) => {
      const result = await readSessionFiles(files);

      if (result.sessions.length === 0) {
        state.error = 'Nothing in those files looked like a Claude Code session.';
      } else {
        state.error = null;
        state.records = result;
        state.status = `Read ${result.files.length} files, ${result.sessions.length} sessions.`;
      }
    },
    showSample: () => {
      state.records = sample;
      state.status = null;
      state.error = null;
    },
    cancelRead: () => {
      const running = state.reading;
      if (running) {
        setTimeout(() => {
          state.reading = false;
          state.status = 'Cancelled. Nothing new was loaded.';
        }, 30);
      }

      return running;
    },
    settled: () => Promise.resolve(),
  };
  const tools = toModelContextTools('session-log-auditor', createWebMcpTools(page));
  const options = { signal: new AbortController().signal };

  return {
    state,
    call: (name, input = {}) => {
      const tool = tools.find((candidate) => candidate.name === `session_log_auditor_${name}`);
      if (!tool) throw new Error(`No tool named ${name}.`);

      return tool.execute(input, options);
    },
  };
};

const fixtureFiles = (): { name: string; text: string }[] =>
  fixturePaths().map((path) => ({ name: path, text: fixtureLines(path).join('\n') }));

describe('session log auditor WebMCP tools', () => {
  it('reads the sample the page opens on', async () => {
    const { call } = setUp();

    const result = (await call('get_audit')) as Audit;

    expect(result.showing).toBe('sample');
    expect(result.headline).toContain('55%');
    expect(result.sessions).toBe(24);
    expect(result.totalClusters).toBe(9);
    expect(result.clusters).toHaveLength(9);
  });

  it('returns the same answer and next steps the page shows, for the sample and for files', async () => {
    const { call } = setUp();

    const sampleAudit = (await call('get_audit')) as Audit;
    // The sample's sessions are made up, so its answer carries no tone on the page or here.
    expect(sampleAudit.answer).toMatchObject({
      headline: sampleAudit.headline,
      tone: null,
      toneLabel: null,
    });
    expect(sampleAudit.answer.steps.length).toBeGreaterThan(0);
    expect(sampleAudit.answer.steps).toEqual(buildAnswer(analyze(sample)).steps);

    const loaded = (await call('load_transcripts', { files: fixtureFiles() })) as Audit;
    const words = JSON.stringify(loaded.answer);
    expect(loaded.answer.headline).toBe(loaded.headline);
    for (const cluster of analyze(readFixtures()).clusters) {
      expect(words).not.toContain(cluster.signature);
    }
  });

  it('returns only as many clusters as asked for', async () => {
    const { call } = setUp();

    const result = (await call('get_audit', { limit: 2 })) as Audit;

    expect(result.clusters).toHaveLength(2);
    expect(result.totalClusters).toBe(9);
  });

  it('pages through the clusters with an offset', async () => {
    const { call } = setUp();

    const all = (await call('get_audit', { limit: 500 })) as Audit;
    const page = (await call('get_audit', { limit: 2, offset: 3 })) as Audit;

    expect(page.clusters.map(({ signature }) => signature)).toEqual(
      all.clusters.slice(3, 5).map(({ signature }) => signature),
    );
    await expect(call('get_audit', { offset: 99 })).resolves.toMatchObject({ clusters: [] });
  });

  it('refuses a limit or offset the page could not honor', async () => {
    const { call } = setUp();

    for (const input of [{ limit: 0 }, { limit: 501 }, { limit: Number.NaN }, { offset: -1 }]) {
      await expect(call('get_audit', input)).resolves.toMatchObject({ ok: false });
    }
  });

  it('reads transcripts given as text, subagents included', async () => {
    const { call, state } = setUp();

    const result = (await call('load_transcripts', { files: fixtureFiles() })) as Audit & {
      ok: boolean;
    };

    expect(result.ok).toBe(true);
    expect(result.showing).toBe('your files');
    expect(result.sessions).toBe(2);
    expect(result.failedToolCalls).toBe(5);
    expect(result.headline).toContain('60%');
    expect(state.records).not.toBe(sample);
  });

  it('refuses text with no sessions in it and keeps what the page showed', async () => {
    const { call, state } = setUp();

    const result = await call('load_transcripts', {
      files: [{ name: 'notes.jsonl', text: 'not json\n' }],
    });

    expect(result).toMatchObject({ ok: false, error: expect.stringContaining('Nothing in those') });
    expect(state.records).toBe(sample);
  });

  it('refuses an empty list of files', async () => {
    const { call } = setUp();

    await expect(call('load_transcripts', { files: [] })).resolves.toMatchObject({ ok: false });
  });

  it('opens a cluster, with its examples and why it might be the floor', async () => {
    const { call } = setUp();

    const result = await call('get_cluster', { signature: 'zsh: command not found: timeout' });

    expect(result).toMatchObject({
      verdict: 'floor',
      whyThisMightBeTheFloor: { examples: expect.arrayContaining([expect.any(String)]) },
      examples: expect.arrayContaining([expect.objectContaining({ file: expect.any(String) })]),
    });
  });

  it('quotes the sample, and keeps signatures, quotes and commands from the visitor’s own files on the page', async () => {
    const { call } = setUp();
    type ClusterDetail = {
      rank: number;
      signature: string | null;
      examples: { quote?: string; file: string }[];
      firstCommand?: string | null;
      withheld: string | null;
    };

    const fromSample = (await call('get_cluster', {
      signature: 'zsh: command not found: timeout',
    })) as ClusterDetail;

    expect(fromSample.withheld).toBeNull();
    expect(fromSample.signature).toBe('zsh: command not found: timeout');
    expect(fromSample.examples[0].quote).toEqual(expect.any(String));
    expect(fromSample).toHaveProperty('firstCommand');
    await expect(call('get_cluster', { rank: fromSample.rank })).resolves.toEqual(fromSample);

    const loaded = (await call('load_transcripts', { files: fixtureFiles() })) as Audit;

    expect(loaded.clusters.length).toBeGreaterThan(0);
    expect(loaded.signaturesWithheld).toContain('shown on the page only');
    for (const cluster of loaded.clusters) expect(cluster.signature).toBeNull();
    expect(loaded.clusters.map(({ rank }) => rank)).toEqual(loaded.clusters.map((_, i) => i + 1));

    const fromFiles = (await call('get_cluster', { rank: 1 })) as ClusterDetail;

    expect(fromFiles.withheld).toContain('shown on the page only');
    expect(fromFiles.signature).toBeNull();
    expect(fromFiles.examples.length).toBeGreaterThan(0);
    for (const example of fromFiles.examples) expect(example).not.toHaveProperty('quote');
    expect(fromFiles).not.toHaveProperty('firstCommand');
  });

  it('hands an agent no text from the visitor’s own transcripts, and will not match a guess', async () => {
    const { call, state } = setUp();

    await call('load_transcripts', { files: fixtureFiles() });
    const signatures = analyze(state.records).clusters.map(({ signature }) => signature);
    const audit = JSON.stringify(await call('get_audit', { limit: 500 }));
    const detail = JSON.stringify(await call('get_cluster', { rank: 1 }));

    expect(signatures.length).toBeGreaterThan(0);
    for (const signature of signatures) {
      expect(audit).not.toContain(signature);
      expect(detail).not.toContain(signature);
    }
    await expect(call('get_cluster', { signature: signatures[0] })).resolves.toMatchObject({
      ok: false,
    });
  });

  it('says how to fix a signature it does not know, and a tool that does not match', async () => {
    const { call } = setUp();

    await expect(call('get_cluster', { signature: 'nope' })).resolves.toMatchObject({
      ok: false,
      error: expect.stringContaining('get_audit'),
    });
    await expect(
      call('get_cluster', { signature: 'zsh: command not found: timeout', tool: 'Nope' }),
    ).resolves.toMatchObject({ ok: false });
  });

  it('cancels a running read and returns its final status', async () => {
    const { call, state } = setUp();
    state.reading = true;

    const result = (await call('cancel_read')) as Audit & { cancelled: boolean };

    expect(result.cancelled).toBe(true);
    expect(result.status).toBe('Cancelled. Nothing new was loaded.');
    expect(result.showing).toBe('sample');
  });

  it('goes back to the sample, and reports a cancel with nothing to cancel', async () => {
    const { call, state } = setUp();
    await call('load_transcripts', { files: fixtureFiles() });

    const result = (await call('show_sample')) as Audit;

    expect(result.showing).toBe('sample');
    expect(state.records).toBe(sample);
    await expect(call('cancel_read')).resolves.toMatchObject({ cancelled: false });
  });
});
