import { describe, expect, it } from 'vitest';

import { blankDocument } from './skill-document';
import type { SkillDocument } from './skill-document';
import { editGroup, historyShortcut, sameSkill } from './skill-history';

const withFrontmatter = (values: Record<string, unknown>): SkillDocument => ({
  ...blankDocument(),
  frontmatter: values,
});

describe('sameSkill', () => {
  it('treats a copy as the same skill and a changed value as different', () => {
    const skill = withFrontmatter({ name: 'a' });

    expect(sameSkill(skill, structuredClone(skill))).toBe(true);
    expect(sameSkill(skill, withFrontmatter({ name: 'b' }))).toBe(false);
  });
});

describe('editGroup', () => {
  it('names the field that changed', () => {
    const before = withFrontmatter({ name: 'a', description: 'x' });

    expect(editGroup(before, { ...before, body: 'steps' })).toBe('body');
    expect(editGroup(before, { ...before, directoryName: 'folder' })).toBe('directory');
    expect(editGroup(before, withFrontmatter({ name: 'ab', description: 'x' }))).toBe(
      'frontmatter.name',
    );
    expect(editGroup(before, withFrontmatter({ name: 'a' }))).toBe('frontmatter.description');
    expect(editGroup(before, { ...before, openai: { policy: { products: [] } } })).toBe(
      'openai.policy',
    );
    expect(editGroup(before, { ...before, drafts: { hooks: 'a: b', metadata: '' } })).toBe(
      'draft.hooks',
    );
  });

  it('gives an unnameable change its own group', () => {
    const before = withFrontmatter({ name: 'a' });

    expect(editGroup(before, structuredClone(before))).toBe('document');
  });
});

describe('historyShortcut', () => {
  const press = (
    key: string,
    modifiers: Partial<{ ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }>,
  ) =>
    historyShortcut({
      key,
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      altKey: false,
      ...modifiers,
    });

  it('undoes with Ctrl or Cmd and Z, and redoes with Shift or Ctrl and Y', () => {
    expect(press('z', { ctrlKey: true })).toBe('undo');
    expect(press('z', { metaKey: true })).toBe('undo');
    expect(press('Z', { metaKey: true, shiftKey: true })).toBe('redo');
    expect(press('y', { ctrlKey: true })).toBe('redo');
  });

  it('ignores a plain letter, an Alt chord, and Cmd with Y', () => {
    expect(press('z', {})).toBeNull();
    expect(press('z', { ctrlKey: true, altKey: true })).toBeNull();
    expect(press('y', { metaKey: true })).toBeNull();
  });
});
