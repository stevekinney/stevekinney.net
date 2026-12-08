import { describe, expect, it } from 'vitest';

import { blankDocument, sampleDocument, writeValue } from './document';
import { changedGroup, sameSnapshot, undoShortcut } from './history-snapshot';
import type { EditorSnapshot } from './history-snapshot';

const snapshot = (overrides: Partial<EditorSnapshot> = {}): EditorSnapshot => ({
  agent: sampleDocument(),
  target: 'claude',
  claudeSource: null,
  emptyAllowlist: false,
  pristine: true,
  ...overrides,
});

describe('sameSnapshot', () => {
  it('treats equal documents as the same and a changed one as different', () => {
    expect(sameSnapshot(snapshot(), snapshot())).toBe(true);
    expect(sameSnapshot(snapshot(), snapshot({ agent: blankDocument() }))).toBe(false);
    expect(sameSnapshot(snapshot(), snapshot({ target: 'codex' }))).toBe(false);
    expect(sameSnapshot(snapshot(), snapshot({ pristine: false }))).toBe(false);
  });
});

describe('changedGroup', () => {
  it('names the single field that changed', () => {
    const before = sampleDocument();

    expect(changedGroup(before, { ...before, name: 'other' })).toBe('name');
    expect(changedGroup(before, writeValue(before, 'claude', 'permissionMode', 'plan'))).toBe(
      'claude.permissionMode',
    );
  });

  it('leaves it out when several fields changed together', () => {
    const before = sampleDocument();

    expect(changedGroup(before, { ...before, name: 'x', model: 'opus' })).toBeUndefined();
    expect(changedGroup(before, blankDocument())).toBeUndefined();
  });

  it('leaves it out when nothing changed', () => {
    const before = sampleDocument();

    expect(changedGroup(before, { ...before })).toBeUndefined();
  });
});

describe('undoShortcut', () => {
  const press = (key: string, modifiers: Partial<Record<string, boolean>> = {}) =>
    undoShortcut({
      key,
      metaKey: false,
      ctrlKey: false,
      shiftKey: false,
      altKey: false,
      ...modifiers,
    });

  it('maps Cmd or Ctrl+Z to undo and the shifted or Ctrl+Y forms to redo', () => {
    expect(press('z', { metaKey: true })).toBe('undo');
    expect(press('Z', { ctrlKey: true, shiftKey: true })).toBe('redo');
    expect(press('y', { ctrlKey: true })).toBe('redo');
  });

  it('ignores plain keys, Alt combinations, and Cmd+Y', () => {
    expect(press('z')).toBeNull();
    expect(press('z', { ctrlKey: true, altKey: true })).toBeNull();
    expect(press('y', { metaKey: true })).toBeNull();
  });
});
