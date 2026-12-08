import { parsePastedUsage } from './parse-pasted-usage';
import { readSessionFiles } from './session-files';
import type { SessionUsage } from './session-usage';
import type { TokenUsage } from './token-usage';

export type PastedReading =
  | { kind: 'session'; session: SessionUsage }
  | { kind: 'usage'; usage: TokenUsage; responses: number }
  | { kind: 'unreadable'; message: string };

export const EMPTY_PASTE_MESSAGE =
  'Paste a session transcript or the usage from an API response first.';

export const UNREADABLE_PASTE_MESSAGE =
  'Couldn’t find token usage in that text. Paste a session transcript (the contents of a `.jsonl` file) or the usage object from an API response, such as `{"input_tokens": 1200, "output_tokens": 300}`.';

/**
 * Reads pasted text as a Claude Code or Codex transcript first, since a transcript also holds
 * usage objects that would be counted twice, and then as the usage from an API response.
 */
export const readPastedText = async (text: string): Promise<PastedReading> => {
  if (text.trim() === '') return { kind: 'unreadable', message: EMPTY_PASTE_MESSAGE };

  const session = await readSessionFiles([
    { file: new File([text], 'pasted-session.jsonl'), path: 'pasted text' },
  ]);

  if (session.requests > 0) return { kind: 'session', session };

  const pasted = parsePastedUsage(text);

  return pasted
    ? { kind: 'usage', usage: pasted.usage, responses: pasted.responses }
    : { kind: 'unreadable', message: UNREADABLE_PASTE_MESSAGE };
};
