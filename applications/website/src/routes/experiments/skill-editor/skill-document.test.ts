import { describe, expect, it } from 'vitest';

import { EMPTY_PASTE_MESSAGE, normalizePastedSkill, skillVerdict } from './skill-document';

const error = { severity: 'error' as const, message: 'Name must be lowercase.' };
const warning = { severity: 'warning' as const, message: 'Description is short.' };

describe('skillVerdict', () => {
  it('calls a skill with errors a problem and names what to fix first', () => {
    const verdict = skillVerdict('claude', [error, warning], false, 'notes');

    expect(verdict).toMatchObject({ headline: '1 error to fix', tone: 'problem' });
    // One error and one warning: no "starting with the first", no "the warnings".
    expect(verdict.steps).toEqual([
      'Fix the error listed below.',
      'Then read the warning listed below. It says what it affects.',
    ]);
  });

  it('words its steps for several errors and several warnings', () => {
    const verdict = skillVerdict('claude', [error, error, warning, warning], false, 'notes');

    expect(verdict.steps).toEqual([
      'Fix the errors listed below, starting with the first.',
      'Then read the warnings listed below. Each says what it affects.',
    ]);
    expect(skillVerdict('codex', [warning], false, 'notes').steps?.[0]).toBe(
      'Read the warning listed below. It says what it affects.',
    );
    expect(skillVerdict('codex', [warning, warning], false, 'notes').steps?.[0]).toBe(
      'Read the warnings listed below. Each says what it affects.',
    );
  });

  it('never claims a warning leaves the skill loadable', () => {
    const steps = [
      ...(skillVerdict('claude', [error, warning], false, 'notes').steps ?? []),
      ...(skillVerdict('claude', [warning], false, 'notes').steps ?? []),
    ].join(' ');

    expect(steps).not.toMatch(/stop|none of them/i);
  });

  it('tells the reader to save every file when the export writes more than one', () => {
    const verdict = skillVerdict('codex', [], false, 'pdf-forms', 2);

    expect(verdict.steps).toEqual([
      'Copy or download both files below, and save `SKILL.md` and `agents/openai.yaml` together in `.agents/skills/pdf-forms/`.',
    ]);
  });

  it('calls a skill with only warnings a caution that is still ready', () => {
    const verdict = skillVerdict('codex', [warning], false, 'notes');

    expect(verdict).toMatchObject({ headline: 'Ready for Codex', tone: 'caution' });
    expect(verdict.steps?.at(-1)).toBe(
      'Copy or download `SKILL.md` below and save it as `.agents/skills/notes/SKILL.md`.',
    );
  });

  it('calls a clean skill good and says where to save it', () => {
    const verdict = skillVerdict('claude', [], false, '');

    expect(verdict).toMatchObject({ headline: 'Ready for Claude Code', tone: 'good' });
    expect(verdict.steps).toEqual([
      'Copy or download `SKILL.md` below and save it as `.claude/skills/your-skill/SKILL.md`.',
    ]);
  });

  it('gives a blank skill no tone and a way to begin', () => {
    const verdict = skillVerdict('claude', [], true, '');

    expect(verdict.headline).toBe('Nothing to check yet');
    expect(verdict.tone).toBeUndefined();
    expect(verdict.steps?.[0]).toContain('paste a `SKILL.md`');
  });
});

describe('normalizePastedSkill', () => {
  it('keeps the fence on a body that is one code block', () => {
    const result = normalizePastedSkill('```bash\nls\n```');

    expect(result.text).toBe('```bash\nls\n```\n');
    expect(result.notes).not.toContain('Removed the code fence around what you pasted.');
  });

  const byteOrderMark = String.fromCodePoint(0xfeff);
  const skill = '---\nname: notes\ndescription: Drafts notes.\n---\n\nBody.';

  it('passes a clean skill through with a final newline and no notes', () => {
    expect(normalizePastedSkill(skill)).toEqual({ text: `${skill}\n`, notes: [], error: null });
  });

  it('reads a byte order mark, Windows line endings, and blank lines around it', () => {
    const result = normalizePastedSkill(
      `${byteOrderMark}\r\n\r\n${skill.replaceAll('\n', '\r\n')}\r\n\r\n`,
    );

    expect(result.text).toBe(`${skill}\n`);
    expect(result.error).toBeNull();
  });

  it('takes off a code fence from a chat message and says so', () => {
    const result = normalizePastedSkill(`\`\`\`markdown\n${skill}\n\`\`\``);

    expect(result.text).toBe(`${skill}\n`);
    expect(result.notes).toEqual(['Removed the code fence around what you pasted.']);
  });

  it('keeps fences inside the body', () => {
    const body = `${skill}\n\n\`\`\`sh\nls\n\`\`\``;
    const result = normalizePastedSkill(body);

    expect(result.text).toBe(`${body}\n`);
    expect(result.notes).toEqual([]);
  });

  it('unwraps a longer outer fence that holds an inner one', () => {
    const inner = `${skill}\n\n\`\`\`sh\nls\n\`\`\``;
    const result = normalizePastedSkill(`\`\`\`\`markdown\n${inner}\n\`\`\`\``);

    expect(result.text).toBe(`${inner}\n`);
  });

  it('asks for text when there is none', () => {
    expect(normalizePastedSkill('  \n\n')).toEqual({
      text: '',
      notes: [],
      error: EMPTY_PASTE_MESSAGE,
    });
  });

  it('says when the frontmatter never closes', () => {
    const result = normalizePastedSkill('---\nname: notes\n\nBody');

    expect(result.error).toContain('never closes');
  });

  it('says when there is no frontmatter and treats it as the body', () => {
    const result = normalizePastedSkill('Just steps.');

    expect(result.error).toBeNull();
    expect(result.notes).toEqual([
      'There was no frontmatter, so everything you pasted became the body.',
    ]);
  });
});
