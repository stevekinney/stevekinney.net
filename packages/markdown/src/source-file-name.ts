import type { VFile } from 'vfile';

/** mdsvex stores the source file as `filename`, which vfile does not map onto `path`. */
export const sourceFileName = (file: VFile): string | undefined =>
  file.path ?? (file as unknown as { filename?: string }).filename ?? file.history[0];
