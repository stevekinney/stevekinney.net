import { listPageHeadings } from '@stevekinney/markdown/page-headings';
import { expect, test } from 'vitest';

test('lists the linkable second-level headings in order', () => {
  const html = `
    <h2 id="first">First &amp; <code>second()</code></h2>
    <h3 id="below">Below</h3>
    <blockquote><h2 id="nested">Nested</h2></blockquote>
    <h2>No address</h2>
    <h2 id="first">Repeated</h2>`;

  expect(listPageHeadings(html)).toEqual([
    { id: 'first', text: 'First & second()' },
    { id: 'nested', text: 'Nested' },
  ]);
});
