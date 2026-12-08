import { describe, expect, it } from 'vitest';

import { parsePastedUsage } from './parse-pasted-usage';
import { readPastedText } from './read-pasted-text';
import { sampleSessionText } from './sample-session';

const counts = (
  uncachedInput: number,
  cacheRead: number,
  cacheWrite5m: number,
  cacheWrite1h: number,
  output: number,
) => ({ uncachedInput, cacheRead, cacheWrite5m, cacheWrite1h, output });

describe('parsePastedUsage', () => {
  it('reads an Anthropic response, keeping the cache parts separate', () => {
    const text = JSON.stringify({
      id: 'msg_1',
      type: 'message',
      usage: {
        input_tokens: 12,
        cache_read_input_tokens: 5000,
        cache_creation_input_tokens: 300,
        cache_creation: { ephemeral_5m_input_tokens: 100, ephemeral_1h_input_tokens: 200 },
        output_tokens: 80,
      },
    });

    expect(parsePastedUsage(text)).toEqual({ usage: counts(12, 5000, 100, 200, 80), responses: 1 });
  });

  it('treats a cache-creation total with no breakdown as five-minute writes', () => {
    const text = '{"input_tokens": 5, "cache_creation_input_tokens": 700, "output_tokens": 9}';

    expect(parsePastedUsage(text)?.usage).toEqual(counts(5, 0, 700, 0, 9));
  });

  it('takes the cached part out of an OpenAI prompt count', () => {
    const chat =
      '{"usage":{"prompt_tokens":1000,"completion_tokens":50,"prompt_tokens_details":{"cached_tokens":400}}}';
    const responses =
      '{"usage":{"input_tokens":1000,"output_tokens":50,"input_tokens_details":{"cached_tokens":400}}}';

    expect(parsePastedUsage(chat)?.usage).toEqual(counts(600, 400, 0, 0, 50));
    expect(parsePastedUsage(responses)?.usage).toEqual(counts(600, 400, 0, 0, 50));
  });

  it('reads Gemini usage metadata, counting thinking tokens as output', () => {
    const text =
      '{"usageMetadata":{"promptTokenCount":900,"cachedContentTokenCount":100,"candidatesTokenCount":40,"thoughtsTokenCount":10}}';

    expect(parsePastedUsage(text)?.usage).toEqual(counts(800, 100, 0, 0, 50));
  });

  it('adds up several responses, one JSON object per line', () => {
    const text = [
      '{"usage":{"input_tokens":10,"output_tokens":1}}',
      'not json',
      '{"usage":{"input_tokens":20,"output_tokens":2}}',
    ].join('\n');

    expect(parsePastedUsage(text)).toEqual({ usage: counts(30, 0, 0, 0, 3), responses: 2 });
  });

  it('reads plain labelled lines, with shorthand and separators', () => {
    const text = 'input_tokens: 1,200\noutput_tokens = 1.5k\ncache_read_input_tokens: 3000';

    expect(parsePastedUsage(text)?.usage).toEqual(counts(1200, 3000, 0, 0, 1500));
  });

  it('reads a Python dict printed with single quotes', () => {
    const text = 'Usage(input_tokens=11, output_tokens=22)';

    expect(parsePastedUsage(text)?.usage).toEqual(counts(11, 0, 0, 0, 22));
  });

  it('ignores negative and absurd counts instead of pricing them', () => {
    expect(parsePastedUsage('{"input_tokens": -5, "output_tokens": 1e30}')?.usage).toEqual(
      counts(0, 0, 0, 0, 0),
    );
  });

  it('returns null when the text holds no counts', () => {
    expect(parsePastedUsage('hello there')).toBeNull();
    expect(parsePastedUsage('{"name":"x","values":[1,2,3]}')).toBeNull();
    expect(parsePastedUsage('')).toBeNull();
  });
});

describe('readPastedText', () => {
  it('reads a transcript as a session, not as many separate responses', async () => {
    const reading = await readPastedText(sampleSessionText);

    expect(reading.kind).toBe('session');
    if (reading.kind === 'session') expect(reading.session.requests).toBe(3);
  });

  it('reads an API response as usage', async () => {
    const reading = await readPastedText(
      '{"type":"message","role":"assistant","model":"claude-sonnet-5-5","usage":{"input_tokens":7,"output_tokens":3}}',
    );

    expect(reading).toEqual({ kind: 'usage', usage: counts(7, 0, 0, 0, 3), responses: 1 });
  });

  it('says what it expects when the text is empty or unreadable', async () => {
    await expect(readPastedText('   ')).resolves.toMatchObject({ kind: 'unreadable' });
    await expect(readPastedText('just some words')).resolves.toMatchObject({
      kind: 'unreadable',
      message: expect.stringContaining('input_tokens'),
    });
  });
});
