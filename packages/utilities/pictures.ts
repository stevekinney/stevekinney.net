/**
 * The pictures in the site's menu and in the band across the top of every page, drawn once and used
 * by both: `navigation.svelte` renders them as SVG and the band's script draws them on a canvas.
 * Every path sits on a 48 by 48 grid.
 */
export type PictureShape =
  /** Filled with ink (`on`), or filled with the background to cut a hole (`off`). */
  | { kind: 'on' | 'off'; path: string }
  /** Stroked with ink (`line`), or stroked with the background (`cut`). */
  | { kind: 'line' | 'cut'; path: string; width: number };

export const pictureNames = [
  'writing',
  'courses',
  'projects',
  'experiments',
  'raven',
  'mail',
  'ufo',
  'eye',
  'ghost',
  'dino',
  'banana',
  'toast',
  'duck',
  'cactus',
  'sock',
  'tooth',
  'skull',
  'jelly',
  'mushroom',
  'pizza',
  'floppy',
  'snail',
] as const;

export type PictureName = (typeof pictureNames)[number];

export const pictures: Record<PictureName, readonly PictureShape[]> = {
  writing: [
    { kind: 'on', path: 'M11 3h17.5L41 15.5V42a3 3 0 0 1-3 3H11a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3z' },
    { kind: 'cut', path: 'M28 2.5V16h13.5', width: 2.6 },
    { kind: 'cut', path: 'M15 23.5h18', width: 3 },
    { kind: 'cut', path: 'M15 30.5h18', width: 3 },
    { kind: 'cut', path: 'M15 37.5h10', width: 3 },
  ],
  courses: [
    {
      kind: 'on',
      path: 'M6 8h36a4 4 0 0 1 4 4v24a4 4 0 0 1 -4 4h-36a4 4 0 0 1 -4 -4v-24a4 4 0 0 1 4 -4z',
    },
    {
      kind: 'off',
      path: 'M15.5 14.5h17a7 7 0 0 1 7 7v0a7 7 0 0 1 -7 7h-17a7 7 0 0 1 -7 -7v0a7 7 0 0 1 7 -7z',
    },
    { kind: 'on', path: 'M11.2 21.5a4.8 4.8 0 1 0 9.6 0a4.8 4.8 0 1 0 -9.6 0z' },
    { kind: 'on', path: 'M27.2 21.5a4.8 4.8 0 1 0 9.6 0a4.8 4.8 0 1 0 -9.6 0z' },
    { kind: 'off', path: 'M14.4 21.5a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0z' },
    { kind: 'off', path: 'M30.4 21.5a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0z' },
    { kind: 'cut', path: 'M13.5 41l3.5-7.5h14l3.5 7.5', width: 2.6 },
  ],
  projects: [
    { kind: 'line', path: 'M16.5 13V9a3 3 0 0 1 3-3h9a3 3 0 0 1 3 3v4', width: 4 },
    {
      kind: 'on',
      path: 'M7 12h34a4 4 0 0 1 4 4v22a4 4 0 0 1 -4 4h-34a4 4 0 0 1 -4 -4v-22a4 4 0 0 1 4 -4z',
    },
    { kind: 'cut', path: 'M2 26h44', width: 2.6 },
    {
      kind: 'off',
      path: 'M21.5 20.5h5a3 3 0 0 1 3 3v5a3 3 0 0 1 -3 3h-5a3 3 0 0 1 -3 -3v-5a3 3 0 0 1 3 -3z',
    },
    {
      kind: 'on',
      path: 'M22.6 23.2h2.8a1.4 1.4 0 0 1 1.4 1.4v2.8a1.4 1.4 0 0 1 -1.4 1.4h-2.8a1.4 1.4 0 0 1 -1.4 -1.4v-2.8a1.4 1.4 0 0 1 1.4 -1.4z',
    },
  ],
  experiments: [
    { kind: 'line', path: 'M17 4.8h14', width: 3.8 },
    {
      kind: 'on',
      path: 'M18 5v13L6.6 38.2C4.8 41.6 6.8 45 10.6 45h26.8c3.8 0 5.8-3.4 4-6.8L30 18V5z',
    },
    { kind: 'off', path: 'M21.4 7.5h5.2v11.4L32.6 29.5H15.4l6-10.6z' },
    { kind: 'off', path: 'M15 36.5a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0z' },
    { kind: 'off', path: 'M24.8 34.8a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0 -3.4 0z' },
    { kind: 'off', path: 'M28.7 39.5a2.3 2.3 0 1 0 4.6 0a2.3 2.3 0 1 0 -4.6 0z' },
  ],
  raven: [
    { kind: 'on', path: 'M29 14.5L43.5 19.4C40 21.2 35.5 20.8 30.5 23z' },
    {
      kind: 'on',
      path: 'M2 45.5C1 36 1.2 23 4 15.5 6.5 8 11.5 2.5 17.6 2.5c4 0 6.6.9 8.7 3.3 2.4 2.7 4.3 4.2 7 5.2l5.3 1.3-.2 1.1c3.6 1.2 6 3.3 7 5.2.6 1.2.8 2.2.7 3.2C43 19.6 39 18.5 34.6 18.7c-2.8 1.5-4.9 4.7-5.4 8-.1 2.4.3 4.6.7 6.4l1.9 3-2-.6 1 5.4-2.1-2.4.7 7z',
    },
    { kind: 'off', path: 'M23 9.6a2 2 0 1 0 4 0a2 2 0 1 0 -4 0z' },
  ],
  mail: [
    {
      kind: 'on',
      path: 'M6 8.5h36a4 4 0 0 1 4 4v24a4 4 0 0 1 -4 4h-36a4 4 0 0 1 -4 -4v-24a4 4 0 0 1 4 -4z',
    },
    { kind: 'cut', path: 'M3.5 13l18 14.2a4 4 0 0 0 5 0L44.5 13', width: 3 },
  ],
  ufo: [
    { kind: 'on', path: 'M13 22a11 12 0 0 1 22 0z' },
    { kind: 'on', path: 'M2 26a22 7 0 1 0 44 0a22 7 0 1 0 -44 0z' },
    { kind: 'cut', path: 'M12 21.5q12 4 24 0', width: 2 },
    { kind: 'off', path: 'M8.2 26a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0 -3.6 0z' },
    { kind: 'off', path: 'M22.2 28.5a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0 -3.6 0z' },
    { kind: 'off', path: 'M36.2 26a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0 -3.6 0z' },
  ],
  eye: [
    { kind: 'on', path: 'M4 24a20 20 0 1 0 40 0a20 20 0 1 0 -40 0z' },
    { kind: 'cut', path: 'M5 20l5 2 3-3M7 32l5-2M43 21l-5 2M40 34l-4-3', width: 1.3 },
  ],
  ghost: [
    { kind: 'on', path: 'M7 44V21a17 17 0 0 1 34 0v23l-5.7-5L29.7 44 24 39l-5.7 5-5.6-5z' },
    { kind: 'off', path: 'M15.2 20a2.8 3.6 0 1 0 5.6 0a2.8 3.6 0 1 0 -5.6 0z' },
    { kind: 'off', path: 'M27.2 20a2.8 3.6 0 1 0 5.6 0a2.8 3.6 0 1 0 -5.6 0z' },
    { kind: 'off', path: 'M21 30a3 4 0 1 0 6 0a3 4 0 1 0 -6 0z' },
  ],
  dino: [
    {
      kind: 'on',
      path: 'M27 4h14a4 4 0 0 1 4 4v8a3 3 0 0 1-3 3h-8v4h5v4h-5v5c0 5-3 8-7 9v5h-5.5v-5H18v5h-5.5v-7C7 37 3 31 3 21c4 5 8 6 12 5 5-1 8-4 8-10V8a4 4 0 0 1 4-4z',
    },
    { kind: 'off', path: 'M29.2 9.5a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0 -3.6 0z' },
    { kind: 'cut', path: 'M36 14.5h10', width: 1.8 },
  ],
  banana: [
    {
      kind: 'on',
      path: 'M9 5c3-1.5 6-1 6.5 2C17 19 26 28 41 30c4 .5 5 4 2.5 6C29 47 5 36 7 9c0-2 .5-3 2-4z',
    },
    { kind: 'cut', path: 'M12.5 14c2 12 10 20 22 22', width: 1.8 },
  ],
  toast: [
    {
      kind: 'on',
      path: 'M10 6h28c7 0 9 9 4 12v22a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4V18C1 15 3 6 10 6z',
    },
    { kind: 'off', path: 'M35 6a6 6 0 1 0 12 0a6 6 0 1 0 -12 0z' },
    { kind: 'off', path: 'M41 14a5 5 0 1 0 10 0a5 5 0 1 0 -10 0z' },
    { kind: 'off', path: 'M15.9 23a2.1 2.1 0 1 0 4.2 0a2.1 2.1 0 1 0 -4.2 0z' },
    { kind: 'off', path: 'M27.9 23a2.1 2.1 0 1 0 4.2 0a2.1 2.1 0 1 0 -4.2 0z' },
    { kind: 'cut', path: 'M18.5 30q5.5 5 11 0', width: 2.4 },
  ],
  duck: [
    { kind: 'on', path: 'M9 14a11 11 0 1 0 22 0a11 11 0 1 0 -22 0z' },
    { kind: 'on', path: 'M4 30c0 9 9 15 20 15s21-8 21-20c-4 4-9 4-13 2-7-4-28-6-28 3z' },
    { kind: 'on', path: 'M11 9.5L0 14.5 11 19z' },
    { kind: 'off', path: 'M15 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0z' },
    { kind: 'cut', path: 'M22 33c4 4 10 3 13-1', width: 2.4 },
  ],
  cactus: [
    {
      kind: 'on',
      path: 'M24 2h0a6.5 6.5 0 0 1 6.5 6.5v30a6.5 6.5 0 0 1 -6.5 6.5h-0a6.5 6.5 0 0 1 -6.5 -6.5v-30a6.5 6.5 0 0 1 6.5 -6.5z',
    },
    { kind: 'line', path: 'M9 16v7a5 5 0 0 0 5 5h5', width: 7 },
    { kind: 'line', path: 'M39 11v7a5 5 0 0 1-5 5h-5', width: 7 },
    { kind: 'cut', path: 'M24 10v3.5M24 20v3.5M24 30v3.5M24 38v2', width: 2 },
  ],
  sock: [
    { kind: 'on', path: 'M13 3h20v21l9 9c5 5 1 12-6 12-4 0-7-1-10-4L15 32c-1.5-1.5-2-3-2-6z' },
    { kind: 'cut', path: 'M12 11h22', width: 2.6 },
    { kind: 'cut', path: 'M33 24c-6 0-9 4-8 9', width: 2.4 },
  ],
  tooth: [
    {
      kind: 'on',
      path: 'M14 4c5 0 6 2.5 10 2.5S29 4 34 4c7 0 10 6 9 13-1 8-4 9-5 17-.6 6-2 10-5 10-4 0-3-12-9-12s-5 12-9 12c-3 0-4.4-4-5-10-1-8-4-9-5-17C4 10 7 4 14 4z',
    },
    { kind: 'off', path: 'M15.9 16a2.1 2.1 0 1 0 4.2 0a2.1 2.1 0 1 0 -4.2 0z' },
    { kind: 'off', path: 'M27.9 16a2.1 2.1 0 1 0 4.2 0a2.1 2.1 0 1 0 -4.2 0z' },
    { kind: 'cut', path: 'M19.5 22.5q4.5 4 9 0', width: 2.4 },
  ],
  skull: [
    {
      kind: 'on',
      path: 'M24 3c12 0 19 8 19 18 0 6-2 10-6 12v8a4 4 0 0 1-4 4H15a4 4 0 0 1-4-4v-8c-4-2-6-6-6-12C5 11 12 3 24 3z',
    },
    { kind: 'off', path: 'M11 21a5 5 0 1 0 10 0a5 5 0 1 0 -10 0z' },
    { kind: 'off', path: 'M27 21a5 5 0 1 0 10 0a5 5 0 1 0 -10 0z' },
    { kind: 'off', path: 'M24 27l3 5.5h-6z' },
    { kind: 'cut', path: 'M19 39v7M24 39v7M29 39v7', width: 2 },
  ],
  jelly: [
    {
      kind: 'on',
      path: 'M4 25a20 20 0 0 1 40 0c0 3-3 4-5.5 2-3-2-5.5-2-8.5 0-4 2-8 2-12 0-3-2-5.5-2-8.5 0C7 29 4 28 4 25z',
    },
    { kind: 'off', path: 'M15.9 17a2.1 2.1 0 1 0 4.2 0a2.1 2.1 0 1 0 -4.2 0z' },
    { kind: 'off', path: 'M27.9 17a2.1 2.1 0 1 0 4.2 0a2.1 2.1 0 1 0 -4.2 0z' },
  ],
  mushroom: [
    { kind: 'on', path: 'M3 25C3 12 12 4 24 4s21 8 21 21c0 3-2 4-4 4H7c-2 0-4-1-4-4z' },
    { kind: 'on', path: 'M17 31.5h14l2 9.5a3.5 3.5 0 0 1-3.5 4h-11a3.5 3.5 0 0 1-3.5-4z' },
    { kind: 'off', path: 'M10.2 17a3.8 3.8 0 1 0 7.6 0a3.8 3.8 0 1 0 -7.6 0z' },
    { kind: 'off', path: 'M24.7 12a3.3 3.3 0 1 0 6.6 0a3.3 3.3 0 1 0 -6.6 0z' },
    { kind: 'off', path: 'M34.2 21a2.8 2.8 0 1 0 5.6 0a2.8 2.8 0 1 0 -5.6 0z' },
    { kind: 'off', path: 'M22.1 22.5a2.4 2.4 0 1 0 4.8 0a2.4 2.4 0 1 0 -4.8 0z' },
  ],
  pizza: [
    { kind: 'on', path: 'M3 10C16 2 32 2 45 10l-3 6C31 9.5 17 9.5 6 16z' },
    { kind: 'on', path: 'M8.5 19.5c10-5.5 21-5.5 31 0L24 46z' },
    { kind: 'off', path: 'M16 23a3 3 0 1 0 6 0a3 3 0 1 0 -6 0z' },
    { kind: 'off', path: 'M26 25a3 3 0 1 0 6 0a3 3 0 1 0 -6 0z' },
    { kind: 'off', path: 'M21.1 33.5a2.4 2.4 0 1 0 4.8 0a2.4 2.4 0 1 0 -4.8 0z' },
  ],
  floppy: [
    { kind: 'on', path: 'M7 4h28l9 9v28a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z' },
    { kind: 'off', path: 'M14 3h18v13H14z' },
    {
      kind: 'on',
      path: 'M17.5 3h11a1 1 0 0 1 1 1v8.5a1 1 0 0 1 -1 1h-11a1 1 0 0 1 -1 -1v-8.5a1 1 0 0 1 1 -1z',
    },
    {
      kind: 'off',
      path: 'M24.8 5h1.9a0.8 0.8 0 0 1 0.8 0.8v4.9a0.8 0.8 0 0 1 -0.8 0.8h-1.9a0.8 0.8 0 0 1 -0.8 -0.8v-4.9a0.8 0.8 0 0 1 0.8 -0.8z',
    },
    {
      kind: 'off',
      path: 'M13 24h22a2 2 0 0 1 2 2v17a2 2 0 0 1 -2 2h-22a2 2 0 0 1 -2 -2v-17a2 2 0 0 1 2 -2z',
    },
    { kind: 'line', path: 'M15 31h18M15 37h18', width: 2.2 },
  ],
  snail: [
    { kind: 'on', path: 'M14 22a15 15 0 1 0 30 0a15 15 0 1 0 -30 0z' },
    {
      kind: 'cut',
      path: 'M29 22a3 3 0 0 1 5.5 0a6.5 6.5 0 0 1-12.5 1a10 10 0 0 1 17-7',
      width: 2.4,
    },
    { kind: 'on', path: 'M2 27c0-4 7-4 8 0 1 5 3 8 8 8h22c4 0 7 3 7 8H14C6 43 2 35 2 27z' },
    { kind: 'line', path: 'M4 25l-2-8M8 25l3-8', width: 2.2 },
    { kind: 'cut', path: 'M17 34.5h23', width: 1.4 },
  ],
};
