/**
 * Renders built figures in headless Chromium and checks what a reader would trip over: text that
 * overflows its box or the canvas, text that overlaps other text, arrows that cross text, low
 * contrast, and colors outside the palette. For each figure it writes `<name>.png` at twice the
 * figure's size and `<name>.report.json` into the output directory.
 *
 *   node check-figures.ts --output-directory tmp/figures tmp/figures/delivery-loop-one-pass.svg
 *
 * `figures.ts check` runs this file with plain `node`, which only erases the types. It must not run
 * through `tsx` as the other Node scripts here do: `tsx` wraps the functions inside `analyzeFigure`
 * in a helper the page does not have, and the check dies with "__name is not defined".
 *
 * What it measures depends on the fonts installed. The figures name Helvetica Neue first, so the
 * numbers are the published ones only on macOS.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { chromium } from '@playwright/test';

import { PALETTE, analyzeFigure, type Analysis, type AnalysisMode } from './analyze-figure.ts';

const USAGE = 'usage: node check-figures.ts --output-directory <directory> <figure.svg>...';

const parseArguments = (args: string[]): { outputDirectory: string; files: string[] } => {
  const files: string[] = [];
  let outputDirectory: string | undefined;
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === '--output-directory') {
      outputDirectory = args[index + 1];
      index += 1;
    } else {
      files.push(args[index]);
    }
  }
  if (!outputDirectory || files.length === 0) {
    console.error(USAGE);
    process.exit(2);
  }
  return { outputDirectory: path.resolve(outputDirectory), files };
};

const { outputDirectory, files } = parseArguments(process.argv.slice(2));
await mkdir(outputDirectory, { recursive: true });

// Headless always: this runs on machines where a browser window must never open.
const browser = await chromium.launch({ headless: true });
let failed = 0;
for (const file of files) {
  const absolutePath = path.resolve(file);
  const name = path.basename(absolutePath).replace(/\.svg$/, '');
  const source = await readFile(absolutePath, 'utf8');
  const size = source.match(/<svg[^>]*\swidth="(\d+)"[^>]*\sheight="(\d+)"/);
  if (!size) {
    console.log(`${name}: ERROR the root <svg> needs numeric width and height`);
    failed += 1;
    continue;
  }
  const width = Number(size[1]);
  const height = Number(size[2]);
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const consoleErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  await page.goto(pathToFileURL(absolutePath).href);
  const isSvg = await page.evaluate(
    () => document.documentElement.tagName === 'svg' && !document.querySelector('parsererror'),
  );
  if (!isSvg) {
    console.log(`${name}: ERROR the file does not parse as SVG`);
    failed += 1;
    await context.close();
    continue;
  }
  await page.screenshot({
    path: path.join(outputDirectory, `${name}.png`),
    clip: { x: 0, y: 0, width, height },
  });

  const analyze = (mode: AnalysisMode): Promise<Analysis> =>
    page.evaluate(analyzeFigure, { palette: PALETTE, mode });

  const primary = await analyze('primary');
  await page.evaluate(() => {
    const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
    style.id = 'fallback-fonts';
    style.textContent =
      'text, tspan { font-family: Arial, sans-serif !important; } .t-mono, .i-code { font-family: "Courier New", monospace !important; } .i-em { font-family: "Times New Roman", serif !important; }';
    document.documentElement.appendChild(style);
  });
  const fallback = await analyze('fallback');
  await page.evaluate(() => {
    const style = document.getElementById('fallback-fonts');
    if (style) style.textContent = 'text { letter-spacing: 0.45px; }';
  });
  const stress = await analyze('stress');
  await context.close();

  const errors = [...primary.errors];
  for (const message of fallback.errors) {
    if (!primary.errors.includes(message)) errors.push(`with the Arial fallback: ${message}`);
  }
  const warnings = [...primary.warnings];
  for (const message of stress.errors) {
    const isNew = !primary.errors.includes(message) && !fallback.errors.includes(message);
    if (isNew && /overflows/.test(message)) {
      warnings.push(`tight fit (overflows with a 4% wider font): ${message}`);
    }
  }
  if (primary.words > 150) {
    warnings.push(`${primary.words} words is a lot for one figure; aim for under 110`);
  }
  const report = { file: absolutePath, ...primary, errors, warnings, consoleErrors };
  await writeFile(
    path.join(outputDirectory, `${name}.report.json`),
    `${JSON.stringify(report, null, 2)}\n`,
  );

  const status = errors.length ? 'FAIL' : warnings.length ? 'PASS with warnings' : 'PASS';
  console.log(
    `${name}: ${status} (${width}x${height}, ${primary.textElements} text elements, ${primary.words} words, smallest font ${primary.smallestFontSize}px)`,
  );
  for (const message of errors) console.log(`  ERROR   ${message}`);
  for (const message of warnings) console.log(`  warning ${message}`);
  if (errors.length) failed += 1;
}
await browser.close();
process.exit(failed ? 1 : 0);
