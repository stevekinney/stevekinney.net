import { parseTokenCount } from '$lib/experiments/format';

import { isClaudeCodeLine } from './claude-code-session';
import { isCodexLine } from './codex-session';
import { isRecord, readCount } from './session-records';
import type { JsonRecord } from './session-records';
import { addTokenUsage, emptyTokenUsage } from './token-usage';
import type { TokenUsage } from './token-usage';

export type PastedUsage = {
  usage: TokenUsage;
  /** How many usage objects were added together. */
  responses: number;
};

const count = (value: unknown): number | undefined =>
  typeof value === 'number' ? Math.round(readCount(value)) : undefined;

/**
 * Reads one provider's usage object. Anthropic reports `input_tokens` without the cached part,
 * while OpenAI and Gemini include it, so the cached part is subtracted for them.
 */
const readUsageObject = (record: JsonRecord): TokenUsage | null => {
  const metadata = isRecord(record.usageMetadata) ? record.usageMetadata : record;

  if (count(metadata.promptTokenCount) !== undefined) {
    const prompt = count(metadata.promptTokenCount) ?? 0;
    const cached = Math.min(count(metadata.cachedContentTokenCount) ?? 0, prompt);

    return {
      ...emptyTokenUsage(),
      uncachedInput: prompt - cached,
      cacheRead: cached,
      output:
        (count(metadata.candidatesTokenCount) ?? 0) + (count(metadata.thoughtsTokenCount) ?? 0),
    };
  }

  const promptTokens = count(record.prompt_tokens);
  const inputTokens = count(record.input_tokens);
  const outputTokens = count(record.completion_tokens) ?? count(record.output_tokens);

  if (promptTokens === undefined && inputTokens === undefined && outputTokens === undefined) {
    return null;
  }

  const output = outputTokens ?? 0;

  const cacheRead = count(record.cache_read_input_tokens);
  const cacheCreation = isRecord(record.cache_creation) ? record.cache_creation : null;
  const cacheCreationTotal = count(record.cache_creation_input_tokens);

  if (cacheRead !== undefined || cacheCreationTotal !== undefined || cacheCreation) {
    const fiveMinutes = count(cacheCreation?.ephemeral_5m_input_tokens);
    const oneHour = count(cacheCreation?.ephemeral_1h_input_tokens);
    const hasBreakdown = fiveMinutes !== undefined || oneHour !== undefined;

    return {
      uncachedInput: inputTokens ?? 0,
      cacheRead: cacheRead ?? 0,
      cacheWrite5m: hasBreakdown ? (fiveMinutes ?? 0) : (cacheCreationTotal ?? 0),
      cacheWrite1h: hasBreakdown ? (oneHour ?? 0) : 0,
      output,
    };
  }

  const prompt = promptTokens ?? inputTokens ?? 0;
  const details = [record.prompt_tokens_details, record.input_tokens_details].find(isRecord);
  const cached = Math.min(count(details?.cached_tokens) ?? 0, prompt);

  return { ...emptyTokenUsage(), uncachedInput: prompt - cached, cacheRead: cached, output };
};

const MAXIMUM_DEPTH = 12;

/** Finds every usage object in parsed JSON. A usage object isn't searched for another inside it. */
const collectUsage = (value: unknown, found: TokenUsage[], depth = 0): void => {
  if (depth > MAXIMUM_DEPTH) return;

  if (Array.isArray(value)) {
    for (const item of value) collectUsage(item, found, depth + 1);

    return;
  }

  if (!isRecord(value)) return;

  const usage = readUsageObject(value);

  if (usage) {
    found.push(usage);

    return;
  }

  for (const child of Object.values(value)) collectUsage(child, found, depth + 1);
};

const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

/** The JSON in the text: all of it, or each line of it when it is a stream of objects. */
const jsonValues = (text: string): unknown[] => {
  const whole = parseJson(text);

  if (whole !== undefined) return [whole];

  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('{') || line.startsWith('['))
    .map(parseJson)
    .filter((value) => value !== undefined);
};

const isTranscriptRecord = (value: unknown): boolean =>
  Array.isArray(value)
    ? value.some(isTranscriptRecord)
    : isRecord(value) && (isClaudeCodeLine(value) || isCodexLine(value));

/** Reject transcript envelopes even when a record contains an API usage object. */
export const containsTranscriptRecords = (text: string): boolean =>
  jsonValues(text).some(isTranscriptRecord);

const LABEL_PATTERN = /["']?([a-z_]+)["']?\s*[:=]\s*(\d[\d,_]*(?:\.\d+)?\s*[kmb]?)(?![\w.])/gi;

const LABELS = new Set([
  'input_tokens',
  'prompt_tokens',
  'output_tokens',
  'completion_tokens',
  'cache_read_input_tokens',
  'cache_creation_input_tokens',
  'cached_tokens',
]);

/** Plain `name: number` text, such as a Python dict, keyword arguments or a copied log line. */
const readLabelledCounts = (text: string): TokenUsage | null => {
  const counts: Record<string, number> = {};

  for (const match of text.matchAll(LABEL_PATTERN)) {
    const label = match[1].toLowerCase();
    const parsed = parseTokenCount(match[2]);

    if (LABELS.has(label) && parsed !== null && !(label in counts)) counts[label] = parsed;
  }

  const { cached_tokens: cachedTokens, ...rest } = counts;

  return readUsageObject(
    cachedTokens === undefined
      ? rest
      : { ...rest, prompt_tokens_details: { cached_tokens: cachedTokens } },
  );
};

/**
 * Reads token counts from text a person copied: the `usage` object of an Anthropic, OpenAI or
 * Gemini response, a stream or array of them, or plain `input_tokens: 1200` lines. Several
 * objects are added together. Returns `null` when no counts are found.
 */
export const parsePastedUsage = (text: string): PastedUsage | null => {
  const found: TokenUsage[] = [];

  for (const value of jsonValues(text)) collectUsage(value, found);

  if (found.length === 0) {
    const labelled = readLabelledCounts(text);

    if (labelled) found.push(labelled);
  }

  if (found.length === 0) return null;

  const usage = emptyTokenUsage();
  for (const entry of found) addTokenUsage(usage, entry);

  return { usage, responses: found.length };
};
