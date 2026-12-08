import { describe, expect, it } from 'vitest';

import { analyzeWorkflow } from './analyze-workflow';
import { blankWorkflow, stripByteOrderMark, stripCodeFence } from './workflow-input';
import { checkWorkflow } from './workflow-checks';

const script = `export const meta = { name: 'fenced', description: 'A made-up workflow' };\n\nawait agent('Go.', { label: 'Go' });\n`;

describe('blankWorkflow', () => {
  it('parses and passes every check, so a blank start shows no errors', () => {
    expect(analyzeWorkflow(blankWorkflow).ok).toBe(true);
    expect(checkWorkflow(blankWorkflow)).toEqual([]);
  });
});

describe('stripByteOrderMark', () => {
  it('removes a leading mark and leaves other text alone', () => {
    expect(stripByteOrderMark(['\uFEFF', script].join(''))).toBe(script);
    expect(stripByteOrderMark(script)).toBe(script);
  });
});

describe('stripCodeFence', () => {
  it('unwraps a script pasted inside a fence, with or without a language', () => {
    expect(stripCodeFence(`\`\`\`js\n${script}\`\`\``)).toBe(script);
    expect(stripCodeFence(`\`\`\`\n${script}\`\`\`\n`)).toBe(script);
    expect(stripCodeFence(`\n  \`\`\`javascript\r\n${script}\r\n\`\`\`  \n`)).toBe(script);
    expect(stripCodeFence(`~~~js\n${script}~~~`)).toBe(script);
  });

  it('returns null for a script that is not wrapped in one fence', () => {
    expect(stripCodeFence(script)).toBeNull();
    expect(stripCodeFence('')).toBeNull();
    expect(stripCodeFence('```js\n```')).toBeNull();
    expect(stripCodeFence(`Here it is:\n\`\`\`js\n${script}\`\`\``)).toBeNull();
    expect(stripCodeFence(`\`\`\`js\n${script}\`\`\`\nand\n\`\`\`js\n${script}\`\`\``)).toBeNull();
  });
});
