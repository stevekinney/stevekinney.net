/**
 * Real payloads arrive messy: copied out of a log, a lesson, or a chat reply with a code fence
 * around them. These helpers tidy that before a check and notice which event a payload is for.
 */

const byteOrderMark = new RegExp(`^${String.fromCharCode(0xfeff)}`);
const fencePattern = /^```[\w-]*[ \t]*\r?\n([\s\S]*?)\r?\n?```$/;

/** The JSON inside a pasted payload: without a byte-order mark, surrounding space, or a Markdown code fence. */
export const cleanPayload = (text: string): string => {
  const trimmed = text.replace(byteOrderMark, '').trim();

  return fencePattern.exec(trimmed)?.[1]?.trim() ?? trimmed;
};

/**
 * The event a pasted stdin payload says it is for, when that is a different event the tool has.
 * `null` when the payload isn't JSON, names no event, names the selected one, or names one the tool lacks.
 */
export const detectEvent = (
  text: string,
  events: readonly string[],
  selected: string,
): string | null => {
  let payload: unknown;
  try {
    payload = JSON.parse(cleanPayload(text));
  } catch {
    return null;
  }

  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) return null;

  const name = (payload as Record<string, unknown>).hook_event_name;

  return typeof name === 'string' && name !== selected && events.includes(name) ? name : null;
};
