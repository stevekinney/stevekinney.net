import { describe, expect, it } from 'vitest';

import { canRedo, canUndo, createHistory, recordEdit, redo, undo } from './edit-history';

describe('edit history', () => {
  it('starts with nothing to undo or redo', () => {
    const history = createHistory('a');

    expect(history.present).toBe('a');
    expect(canUndo(history)).toBe(false);
    expect(canRedo(history)).toBe(false);
  });

  it('records edits and walks back and forward through them', () => {
    let history = createHistory('a');
    history = recordEdit(history, 'b', { at: 0 });
    history = recordEdit(history, 'c', { at: 10 });

    expect(history.present).toBe('c');

    history = undo(history);
    expect(history.present).toBe('b');
    history = undo(history);
    expect(history.present).toBe('a');
    expect(canUndo(history)).toBe(false);

    history = redo(history);
    history = redo(history);
    expect(history.present).toBe('c');
    expect(canRedo(history)).toBe(false);
  });

  it('does nothing when there is nothing to undo or redo', () => {
    const history = createHistory('a');

    expect(undo(history)).toBe(history);
    expect(redo(history)).toBe(history);
  });

  it('undoes to a falsy earlier document', () => {
    let history = createHistory('');
    history = recordEdit(history, 'a', { at: 0 });

    expect(undo(history).present).toBe('');
  });

  it('ignores an edit that changes nothing', () => {
    const history = recordEdit(createHistory('a'), 'b', { at: 0 });

    expect(recordEdit(history, 'b', { at: 5 })).toBe(history);
  });

  it('compares with the equality it was given', () => {
    const history = createHistory({ name: 'a' }, { equals: (x, y) => x.name === y.name });

    expect(recordEdit(history, { name: 'a' }, { at: 0 })).toBe(history);
    expect(recordEdit(history, { name: 'b' }, { at: 0 }).past).toHaveLength(1);
  });

  it('drops what redo would bring back when a new edit lands', () => {
    let history = createHistory('a');
    history = recordEdit(history, 'b', { at: 0 });
    history = undo(history);
    history = recordEdit(history, 'c', { at: 10 });

    expect(canRedo(history)).toBe(false);
    expect(undo(history).present).toBe('a');
  });

  it('keeps only the most recent steps past the limit', () => {
    let history = createHistory(0, { limit: 3 });
    for (let value = 1; value <= 6; value += 1) {
      history = recordEdit(history, value, { at: value });
    }

    expect(history.past).toEqual([3, 4, 5]);
    expect(history.present).toBe(6);
  });

  describe('coalescing', () => {
    it('joins quick edits to the same field into one step', () => {
      let history = createHistory('');
      history = recordEdit(history, 'h', { at: 0, group: 'name' });
      history = recordEdit(history, 'he', { at: 200, group: 'name' });
      history = recordEdit(history, 'hel', { at: 400, group: 'name' });

      expect(history.past).toEqual(['']);
      expect(undo(history).present).toBe('');
    });

    it('keeps typing together while each keystroke is within the window of the last', () => {
      let history = createHistory('');
      for (let index = 1; index <= 5; index += 1) {
        history = recordEdit(history, 'x'.repeat(index), { at: index * 900, group: 'name' });
      }

      expect(history.past).toHaveLength(1);
    });

    it('starts a new step after a pause', () => {
      let history = createHistory('');
      history = recordEdit(history, 'a', { at: 0, group: 'name' });
      history = recordEdit(history, 'ab', { at: 5000, group: 'name' });

      expect(history.past).toEqual(['', 'a']);
    });

    it('starts a new step when another field changes', () => {
      let history = createHistory('');
      history = recordEdit(history, 'a', { at: 0, group: 'name' });
      history = recordEdit(history, 'ab', { at: 100, group: 'description' });

      expect(history.past).toEqual(['', 'a']);
    });

    it('never joins a whole-document change to the edits around it', () => {
      let history = createHistory('');
      history = recordEdit(history, 'a', { at: 0, group: 'name' });
      history = recordEdit(history, 'sample', { at: 100 });
      history = recordEdit(history, 'samplex', { at: 200, group: 'name' });

      expect(history.past).toEqual(['', 'a', 'sample']);
    });

    it('does not join an edit to the step an undo returned to', () => {
      let history = createHistory('');
      history = recordEdit(history, 'a', { at: 0, group: 'name' });
      history = recordEdit(history, 'ab', { at: 5000, group: 'name' });
      history = undo(history);
      history = recordEdit(history, 'ac', { at: 5100, group: 'name' });

      expect(history.past).toEqual(['', 'a']);
      expect(undo(history).present).toBe('a');
    });

    it('clears redo when a coalesced edit lands', () => {
      let history = createHistory('');
      history = recordEdit(history, 'a', { at: 0, group: 'name' });
      history = recordEdit(history, 'ab', { at: 5000, group: 'name' });
      history = undo(history);
      history = recordEdit(history, 'ac', { at: 5100, group: 'name' });

      expect(canRedo(history)).toBe(false);
    });
  });
});
