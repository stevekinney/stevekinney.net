/**
 * A /context readout for the "Load the sample" button, in the interactive form. It carries an MCP
 * tools row, so the result shows the advice that row earns. The numbers are made up for the page.
 */
export const sampleReadout = [
  ' Context Usage',
  ' ⛁ ⛀ ⛀ ⛀ ⛀ ⛀ ⛀ ⛀ ⛀ ⛀   claude-opus-5 · 332k/1000k tokens (33%)',
  '',
  ' ⛁ System prompt: 8.2k tokens (0.8%)',
  ' ⛁ System tools: 12.5k tokens (1.3%)',
  ' ⛁ MCP tools: 90k tokens (9.0%)',
  ' ⛁ Memory files: 6.1k tokens (0.6%)',
  ' ⛁ Skills: 3.2k tokens (0.3%)',
  ' ⛁ Messages: 100k tokens (10.0%)',
  ' ⛶ Free space: 668k (66.8%)',
  ' ⛝ Autocompact buffer: 112k tokens (11.2%)',
].join('\n');
