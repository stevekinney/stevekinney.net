import { z } from 'zod';

import type { SourceFile } from '$lib/experiments/dropped-files';
import { formatTokenCount } from '$lib/experiments/format';
import { defineTool } from '$lib/experiments/web-mcp/tools';
import type { ExperimentTool } from '$lib/experiments/web-mcp/tools';

import { analyze, causeLabel, verdictOf } from './analysis';
import type { Analysis } from './analysis';
import type { AuditData } from './audit-data';
import type { Cluster } from './clusters';
import { floorExplainers } from './floor-explainers';
import { defaultRules } from './rules';
import { dayOf } from './timeline';

/** What the tools need from the page: its state, and the actions a visitor has. */
export type SessionLogAuditorPage = {
  /** The records the page is showing: the sample, or what was last read. */
  records: () => AuditData;
  isSample: () => boolean;
  /** A read is running. */
  busy: () => boolean;
  /** The line under the drop zone, such as `Read 3 files, 2 sessions.`, or `null`. */
  status: () => string | null;
  /** The alert the page is showing, or `null`. */
  error: () => string | null;
  /** Reads files as if they were dropped, and resolves when the read ends. */
  loadFiles: (files: SourceFile[]) => Promise<void>;
  /** Goes back to the sample. */
  showSample: () => void;
  /** Presses Cancel. Returns whether a read was running. */
  cancelRead: () => boolean;
  /** Resolves once the page shows the latest state. */
  settled: () => Promise<void>;
};

const DEFAULT_CLUSTERS = 15;

const plural = (count: number, noun: string): string =>
  `${formatTokenCount(count)} ${noun}${count === 1 ? '' : 's'}`;

/** The page's headline, in the same words. */
const headline = (analysis: Analysis): string =>
  analysis.floorShare === null
    ? `No failed tool calls in ${plural(analysis.sessions, 'session')}.`
    : `${Math.round(analysis.floorShare * 100)}% of failed tool calls came from your environment, not the model.`;

/**
 * One cluster as an agent sees it. A signature is cut from an error message, so it is transcript
 * text: only the made-up sample's is handed over. A cluster from the visitor's own files is named
 * by its rank instead.
 */
const clusterRow = (cluster: Cluster, rank: number, quotable: boolean): object => ({
  rank,
  signature: quotable ? cluster.signature : null,
  tool: cluster.tool,
  verdict: verdictOf(cluster.category),
  category: cluster.category,
  cause: causeLabel(cluster.category),
  explainer: floorExplainers[cluster.category]?.title ?? null,
  sessionsHit: cluster.sessions,
  timesItFailed: cluster.occurrences,
  lastSeen: dayOf(cluster.lastSeen),
});

/** Waits for a read that was just stopped to finish, so the audit carries its final status. */
const untilIdle = async (page: SessionLogAuditorPage): Promise<void> => {
  await page.settled();

  for (let attempt = 0; attempt < 100 && page.busy(); attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }

  await page.settled();
};

const audit = (page: SessionLogAuditorPage, limit = DEFAULT_CLUSTERS, offset = 0): object => {
  const analysis = analyze(page.records());

  return {
    showing: page.isSample() ? 'sample' : 'your files',
    busy: page.busy(),
    status: page.status(),
    error: page.error(),
    headline: headline(analysis),
    sessions: analysis.sessions,
    failedToolCalls: analysis.failures,
    floorFailedToolCalls: analysis.floorFailures,
    floorShare: analysis.floorShare,
    floorSessions: analysis.floorSessions,
    totalClusters: analysis.clusters.length,
    clusters: analysis.clusters
      .slice(offset, offset + limit)
      .map((cluster, index) => clusterRow(cluster, offset + index + 1, page.isSample())),
    signaturesWithheld: page.isSample()
      ? null
      : 'Signatures are cut from error messages in the visitor’s own transcripts, so they are shown on the page only. Name a cluster by its rank.',
    categories: analysis.categories,
    failuresPerDay: analysis.timeline,
    rules: defaultRules.map((rule) => ({
      category: rule.category,
      matches: rule.pattern.split('|').map((pattern) => pattern.trim()),
      why: rule.why,
    })),
  };
};

type ClusterQuery = { rank?: number; signature?: string; tool?: string };

const findCluster = (
  clusters: readonly Cluster[],
  { rank, signature, tool }: ClusterQuery,
): { cluster: Cluster; rank: number } | { error: string } => {
  if (rank !== undefined) {
    const cluster = clusters[rank - 1];

    return cluster
      ? { cluster, rank }
      : { error: `No cluster has rank ${rank}. get_audit lists ${clusters.length} of them.` };
  }
  if (signature === undefined) {
    return { error: 'Pass rank, or for the sample a signature, copied from get_audit.' };
  }

  const matches = clusters
    .map((cluster, index) => ({ cluster, rank: index + 1 }))
    .filter(
      ({ cluster }) =>
        cluster.signature === signature && (tool === undefined || cluster.tool === tool),
    );

  if (matches.length === 0) {
    return {
      error: `No cluster has the signature "${signature}". Copy a rank or a signature exactly from the clusters that get_audit returns.`,
    };
  }
  if (matches.length > 1) {
    return {
      error: `Several tools share that signature (${matches.map(({ cluster }) => cluster.tool).join(', ')}). Pass tool to choose one.`,
    };
  }

  return matches[0];
};

export const createWebMcpTools = (page: SessionLogAuditorPage): ExperimentTool[] => [
  defineTool({
    name: 'get_audit',
    title: 'Read the audit',
    description:
      'Returns what the page shows now: whether it is the sample or your files, the headline and counts, the failure clusters ranked by sessions hit (limit and offset page through all of them), failures per day by category, and the rules that sort failures. Cluster details such as examples come from get_cluster.',
    input: z.object({
      limit: z
        .number()
        .int()
        .min(1)
        .max(500)
        .optional()
        .describe(
          `How many clusters to return, 1 to 500. The page opens on ${DEFAULT_CLUSTERS}; default ${DEFAULT_CLUSTERS}.`,
        ),
      offset: z
        .number()
        .int()
        .min(0)
        .max(1_000_000)
        .optional()
        .describe(
          'How many of the top-ranked clusters to skip, so Show all can be read in pages. Default 0.',
        ),
    }),
    readOnly: true,
    untrustedContent: true,
    run: ({ limit, offset }) => audit(page, limit, offset),
  }),
  defineTool({
    name: 'get_cluster',
    title: 'Read one cluster',
    description:
      'Returns what opening a cluster row shows: where its examples are (file and line), the tool, exit codes, and for floor failures why it might be the floor and the fix pattern. For the sample it also returns the signature, each example’s verbatim quote, and the first command. For the visitor’s own files those stay on the page, which promises transcripts never leave the tab, and the result says what was withheld.',
    input: z.object({
      rank: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe('The cluster’s rank, copied from get_audit. The top cluster is 1.'),
      signature: z
        .string()
        .min(1)
        .optional()
        .describe(
          'For the sample only, in place of rank: the cluster signature, copied exactly from get_audit.',
        ),
      tool: z
        .string()
        .min(1)
        .optional()
        .describe('The tool name, only needed when two tools share the signature.'),
    }),
    readOnly: true,
    untrustedContent: true,
    run: (query) => {
      // The page tells visitors their transcripts never leave the tab. A signature, a quote, or a
      // command is transcript text, so only the made-up sample's are handed to an agent, and a
      // signature cannot be used to probe the visitor's files for a match.
      const quotable = page.isSample();
      const found = findCluster(
        analyze(page.records()).clusters,
        quotable ? query : { rank: query.rank },
      );
      if ('error' in found) return { ok: false, error: found.error };

      const { cluster, rank } = found;
      const explainer = floorExplainers[cluster.category];

      return {
        ...clusterRow(cluster, rank, quotable),
        examples: cluster.examples.map(({ quote, file, line, timestamp }) => ({
          ...(quotable ? { quote } : {}),
          file,
          line,
          timestamp,
        })),
        unquotable: cluster.unquotable,
        ...(quotable ? { firstCommand: cluster.command } : {}),
        withheld: quotable
          ? null
          : `The signature, ${cluster.examples.length} example ${cluster.examples.length === 1 ? 'quote' : 'quotes'}, and the first command are shown on the page only, because they are text from the visitor’s own transcripts.`,
        exitCodes: cluster.exitCodes,
        whyThisMightBeTheFloor: explainer
          ? { examples: explainer.examples, fixPattern: explainer.fix }
          : null,
      };
    },
  }),
  defineTool({
    name: 'load_transcripts',
    title: 'Read session transcripts',
    description:
      'Reads Claude Code session transcripts given as text, in place of dropping or choosing files, waits until the read ends, and returns the audit the page then shows. The text is read in the browser and is not uploaded. A transcript with no sessions in it leaves the page unchanged and returns ok: false.',
    input: z.object({
      files: z
        .array(
          z.object({
            name: z
              .string()
              .min(1)
              .describe(
                'The file name, such as session.jsonl. For a subagent transcript use its folder path, such as <session>/subagents/agent-a1.jsonl, so it counts toward its session.',
              ),
            text: z.string().describe('The whole contents of the .jsonl file.'),
          }),
        )
        .min(1)
        .max(500)
        .describe('The transcripts to read.'),
    }),
    untrustedContent: true,
    run: async ({ files }) => {
      const before = page.records();

      await page.loadFiles(
        files.map(({ name, text }) => ({ file: new File([text], name), path: name })),
      );
      await page.settled();

      if (page.records() === before) {
        return {
          ok: false,
          error:
            page.error() ??
            page.status() ??
            'Nothing was loaded. Another read may have replaced this one.',
        };
      }

      return { ok: true, ...audit(page) };
    },
  }),
  defineTool({
    name: 'show_sample',
    title: 'Show the sample',
    description:
      'Goes back to the made-up sample sessions, as the "Show the sample again" button does, and returns the audit the page then shows. It also stops a read in progress.',
    input: z.object({}),
    run: async () => {
      page.showSample();
      await untilIdle(page);

      return audit(page);
    },
  }),
  defineTool({
    name: 'cancel_read',
    title: 'Cancel the read',
    description:
      'Presses Cancel on a read that is running, keeping what was loaded before, and returns the audit the page shows. Use it from a second call while load_transcripts is still waiting. Returns cancelled: false when nothing was being read.',
    input: z.object({}),
    untrustedContent: true,
    run: async () => {
      const cancelled = page.cancelRead();
      await untilIdle(page);

      return { cancelled, ...audit(page) };
    },
  }),
];
