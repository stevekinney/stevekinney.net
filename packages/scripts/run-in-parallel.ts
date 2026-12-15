#!/usr/bin/env bun
/**
 * Runs each argument as a shell command concurrently and exits with the first failing command's exit code (in argument order).
 * Every command's output is held until it finishes, then printed in one block, so lines from
 * different commands never interleave. Used by `continuous-integration:validate`.
 */
export type ParallelResult = { command: string; exitCode: number; output: string };

export const runInParallel = async (commands: string[]): Promise<ParallelResult[]> =>
  Promise.all(
    commands.map(async (command): Promise<ParallelResult> => {
      const child = Bun.spawn(['sh', '-c', command], {
        stdin: 'ignore',
        stdout: 'pipe',
        stderr: 'pipe',
      });
      const [stdout, stderr, exitCode] = await Promise.all([
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
        child.exited,
      ]);
      const output = stdout + stderr;
      // Print as soon as this command finishes so a long run shows progress.
      console.log(`\n=== ${command} (exit ${exitCode}) ===\n${output.trimEnd()}`);
      return { command, exitCode, output };
    }),
  );

if (import.meta.main) {
  const commands = process.argv.slice(2);
  if (commands.length === 0) {
    console.error('Usage: run-in-parallel.ts <command> [<command>...]');
    process.exit(2);
  }
  const results = await runInParallel(commands);
  const failed = results.filter((result) => result.exitCode !== 0);
  if (failed.length > 0) {
    console.error(`\nFailed: ${failed.map((result) => result.command).join(', ')}`);
    // The first failure in argument order decides the exit code, so it is stable between runs.
    process.exit(failed[0]?.exitCode ?? 1);
  }
}
