const EMBEDDED_SOURCE_MARKER_PATTERN = /^<!-- obsidian-embedded-source: ([^\s]+) -->$/;

/**
 * The comment that opens and closes an embedded note's region, so later passes know which note a
 * node came from. The path is percent-encoded, so it holds no whitespace and cannot end the comment.
 */
export const embeddedSourceMarker = (sourcePath: string): string =>
  `<!-- obsidian-embedded-source: ${encodeURIComponent(sourcePath)} -->`;

/** The source path inside a marker comment, or `undefined` when the text is not a marker. */
export const parseEmbeddedSourceMarker = (html: string): string | undefined => {
  const marker = EMBEDDED_SOURCE_MARKER_PATTERN.exec(html.trim());
  return marker ? decodeURIComponent(marker[1]!) : undefined;
};
