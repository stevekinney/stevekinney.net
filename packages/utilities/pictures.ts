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
  'subway',
  'guitar',
  'amplifier',
  'pedal',
  'circuit',
  'resistor',
  'capacitor',
  'transistor',
  'led',
  'triceratops',
  'stegosaurus',
  'brachiosaurus',
  'sun',
  'moon',
  'octopus',
  'squid',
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
    { kind: 'on', path: 'M32 11.4L44.6 14.4C40.6 15.7 36.4 15.6 31.8 15.8z' },
    {
      kind: 'on',
      path: 'M1 44C.4 39 .6 34 2 31C5 25.4 8.5 21.4 12.6 18.4C14.4 16.8 15 14.4 16.2 11.8C18.4 7 22 4 27 3.8C30.4 3.7 32.8 4.7 34.6 6.7L40.4 8.8C43.6 10.1 46 12.4 47.4 15.6L35.4 13.4C33.6 13.9 33 15.2 33 17L36 21.8L33.5 21L35.4 27.2L32.9 25.8L34 33.2L31.3 31.4L31 38.2L28.5 36.2L26.6 43.2L24 41.2L20.8 46.8L18 43.6L14.6 46.8L11.6 43.4L8 46.2L6 42.4z',
    },
    { kind: 'off', path: 'M27.2 8L32 9.3C31.4 11.2 27.9 11.3 27.2 8z' },
    { kind: 'cut', path: 'M19 22C14 25.5 9.5 31 7 38', width: 1.6 },
    { kind: 'cut', path: 'M23 27C18.5 30.5 14.5 36 12.5 42', width: 1.6 },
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
  subway: [
    {
      kind: 'on',
      path: 'M11 1h26a7 7 0 0 1 7 7v31a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V8a7 7 0 0 1 7-7z',
    },
    { kind: 'on', path: 'M16 42h16v4.5H16z' },
    { kind: 'off', path: 'M16.4 10.5a7.6 7.6 0 1 0 15.2 0a7.6 7.6 0 1 0 -15.2 0z' },
    { kind: 'line', path: 'M20.8 7h6.4l-3.4 7.6', width: 2.8 },
    { kind: 'off', path: 'M8 21h13v10.5H8z' },
    { kind: 'off', path: 'M27 21h13v10.5H27z' },
    { kind: 'cut', path: 'M24 21.5V42', width: 1.8 },
    { kind: 'off', path: 'M8.9 37.5a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0 -5.2 0z' },
    { kind: 'off', path: 'M33.9 37.5a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0 -5.2 0z' },
  ],
  guitar: [
    {
      kind: 'on',
      path: 'M16.2 27.8C17 25 18.6 20.7 16.7 19C14.8 17.2 12.2 20.7 11.1 23.2C10 25.7 8.6 26.7 5.9 27.7C0.5 29.9 -1.3 36.3 5.7 42.7C12.8 49 19 46.5 20.6 41C21.3 38.2 22.2 36.6 23.6 35.6C25.9 34.2 27.1 31.8 25.8 30.7C24.2 29.2 21.5 30.3 19.4 30.7z',
    },
    { kind: 'line', path: 'M16.1 31.2L34.5 10.7', width: 5.6 },
    { kind: 'on', path: 'M31.4 10.3L36.6 1L42.3 2.7L43.1 8.1L35.3 13.7z' },
    { kind: 'line', path: 'M35.9 2.7L34 0.3M33.4 6.3L31.5 3.8', width: 2.4 },
    { kind: 'cut', path: 'M10.9 30.5L17.3 36.3M6.9 35L13.2 40.8', width: 2.8 },
  ],
  amplifier: [
    { kind: 'line', path: 'M16 7.5V4h16v3.5', width: 2.6 },
    {
      kind: 'on',
      path: 'M6 7h36a3 3 0 0 1 3 3v31a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V10a3 3 0 0 1 3-3z',
    },
    { kind: 'off', path: 'M8 12.7a2 2 0 1 0 4 0a2 2 0 1 0 -4 0z' },
    { kind: 'off', path: 'M14.5 12.7a2 2 0 1 0 4 0a2 2 0 1 0 -4 0z' },
    { kind: 'off', path: 'M21 12.7a2 2 0 1 0 4 0a2 2 0 1 0 -4 0z' },
    { kind: 'off', path: 'M27.5 12.7a2 2 0 1 0 4 0a2 2 0 1 0 -4 0z' },
    { kind: 'cut', path: 'M35.5 12.7h4', width: 2.4 },
    { kind: 'off', path: 'M7.5 18.5h33v21.5h-33z' },
    { kind: 'on', path: 'M14.4 29.2a9.6 9.6 0 1 0 19.2 0a9.6 9.6 0 1 0 -19.2 0z' },
    { kind: 'cut', path: 'M17.8 29.2a6.2 6.2 0 1 0 12.4 0a6.2 6.2 0 1 0 -12.4 0z', width: 1.8 },
    { kind: 'off', path: 'M21.8 29.2a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0 -4.4 0z' },
  ],
  pedal: [
    { kind: 'line', path: 'M6 25h36', width: 6 },
    {
      kind: 'on',
      path: 'M12 2h24a3 3 0 0 1 3 3v38a3 3 0 0 1-3 3H12a3 3 0 0 1-3-3V5a3 3 0 0 1 3-3z',
    },
    { kind: 'off', path: 'M12.4 9a3.1 3.1 0 1 0 6.2 0a3.1 3.1 0 1 0 -6.2 0z' },
    { kind: 'off', path: 'M20.9 9a3.1 3.1 0 1 0 6.2 0a3.1 3.1 0 1 0 -6.2 0z' },
    { kind: 'off', path: 'M29.4 9a3.1 3.1 0 1 0 6.2 0a3.1 3.1 0 1 0 -6.2 0z' },
    { kind: 'line', path: 'M15.5 9V7M24 9l1.4-1.4M32.5 9h2', width: 1.3 },
    { kind: 'off', path: 'M22.5 16a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0z' },
    { kind: 'cut', path: 'M13 21h22v20.5H13z', width: 2 },
    { kind: 'cut', path: 'M18 36h12', width: 2.4 },
  ],
  circuit: [
    { kind: 'on', path: 'M9 5h31l5 5v26l-3 3v5H9z' },
    { kind: 'on', path: 'M1 10h11v11H1z' },
    { kind: 'cut', path: 'M13.5 9v13H1', width: 2 },
    { kind: 'on', path: 'M2 31h10v9H2z' },
    { kind: 'cut', path: 'M2 29.8h11.5V41', width: 2 },
    { kind: 'cut', path: 'M20 10.5h.1M26 10.5h.1M32 10.5h.1M38 10.5h.1', width: 3.2 },
    { kind: 'off', path: 'M19 23h20v10H19z' },
    {
      kind: 'cut',
      path: 'M23 21v-3.5M29 21v-3.5M35 21v-3.5M23 35v3.5M29 35v3.5M35 35v3.5',
      width: 2.4,
    },
  ],
  resistor: [
    { kind: 'line', path: 'M1.5 24h45', width: 3.4 },
    {
      kind: 'on',
      path: 'M9 24c0-9 3-11 7.5-11 3.5 0 4 2 7.5 2s4-2 7.5-2c4.5 0 7.5 2 7.5 11s-3 11-7.5 11c-3.5 0-4-2-7.5-2s-4 2-7.5 2C12 35 9 33 9 24z',
    },
    { kind: 'cut', path: 'M17 11v26M24 11v26M31 11v26', width: 2.8 },
  ],
  capacitor: [
    { kind: 'line', path: 'M18 34v12M30 34v8', width: 2.6 },
    {
      kind: 'on',
      path: 'M14 2h20a3 3 0 0 1 3 3v28a3 3 0 0 1-3 3H14a3 3 0 0 1-3-3V5a3 3 0 0 1 3-3z',
    },
    { kind: 'cut', path: 'M10 9h28', width: 1.8 },
    { kind: 'off', path: 'M27 12.5h6.5v20H27z' },
    { kind: 'line', path: 'M29 17h2.5M29 22.5h2.5M29 28h2.5', width: 1.8 },
  ],
  transistor: [
    { kind: 'line', path: 'M16.5 26v7l-4 4v9M24 26v20M31.5 26v7l4 4v9', width: 2.8 },
    { kind: 'on', path: 'M10 27V15C10 7 15 2 24 2s14 5 14 13v12a2 2 0 0 1-2 2H12a2 2 0 0 1-2-2z' },
    { kind: 'cut', path: 'M17 13h14M19 19.5h10', width: 2.2 },
  ],
  led: [
    { kind: 'line', path: 'M19 34v12M29 34v8', width: 2.6 },
    { kind: 'on', path: 'M12.5 28V14.5a11.5 11.5 0 0 1 23 0V28H38v6.5H10V28z' },
    { kind: 'cut', path: 'M20 27.5V17l4 3.5M28.5 27.5V16', width: 2.2 },
  ],
  triceratops: [
    { kind: 'on', path: 'M11 21C9 12 13 4 20 3c6 3 9 12 6 22z' },
    { kind: 'cut', path: 'M12.5 21C11.5 14 14 9 18 7', width: 1.6 },
    {
      kind: 'on',
      path: 'M1 30c0-6 4-10 10-11 4-.6 8 1 10 3 5-7 14-7 19-1 3 4 4 8 8 9-2 3-6 3-8 1.5V44h-6.5v-8H24v8h-6.5V34.5C13 36 8 34 5 33.5 3 33 1 33 1 30z',
    },
    { kind: 'on', path: 'M14 19.5L3.5 7.5 9 21z' },
    { kind: 'on', path: 'M7 22L1 16.5 2.5 26z' },
    { kind: 'off', path: 'M9.3 25a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0 -3.4 0z' },
    { kind: 'cut', path: 'M20 21c2.5 3 3 7 1 10', width: 1.6 },
  ],
  stegosaurus: [
    { kind: 'on', path: 'M9 25L6.5 16l9.5 3z' },
    { kind: 'on', path: 'M15 20.5L13 8.5l10 7.5z' },
    { kind: 'on', path: 'M22 17L25.5 3 32 17z' },
    { kind: 'on', path: 'M31 17.5L38 8.5l.5 13z' },
    { kind: 'on', path: 'M37.5 22.5l7-5-2 9z' },
    { kind: 'cut', path: 'M6 28C11 20 17 17 25 17s13 4 17 11', width: 2.6 },
    {
      kind: 'on',
      path: 'M0 32.5C0 28.5 4 27 8.5 28 12 21.5 18 18.5 25 18.5c8 0 12.5 4 15.5 9 1.5 2.5 4 3.5 7.5 2-.5 5-5 8-9.5 6.5V45H32v-7.5H20.5V45H14v-8.5C8 37.5 1 37 0 32.5z',
    },
    { kind: 'line', path: 'M43 32l3.5-8', width: 2 },
    { kind: 'off', path: 'M3.7 31.5a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0 -2.6 0z' },
  ],
  brachiosaurus: [
    {
      kind: 'on',
      path: 'M1 9.5C1 5 5 2.5 10 2.5c5 0 7.5 3 7.5 7.5v9c0 4 4 3 9 3 8 0 13 4 14.5 9 1 3 3.5 5 7 4.5-2 4-6.5 4.5-9.5 2.5v8h-6v-7.5H24V46h-6v-9c-6-3-8-8-8-15v-8C6 15 1 14 1 9.5z',
    },
    { kind: 'off', path: 'M7.9 8a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0z' },
    { kind: 'cut', path: 'M1 11.2h6', width: 1.3 },
  ],
  sun: [
    { kind: 'on', path: 'M10 24a14 14 0 1 0 28 0a14 14 0 1 0 -28 0z' },
    { kind: 'off', path: 'M12.5 19h23v2.5a5 5 0 0 1-10 .5h-3a5 5 0 0 1-10-.5z' },
    { kind: 'cut', path: 'M18.5 30.5q5.5 4.5 11 0', width: 2.2 },
  ],
  moon: [
    { kind: 'on', path: 'M31 3A21.5 21.5 0 1 0 45.5 32 18.5 18.5 0 0 1 31 3z' },
    {
      kind: 'cut',
      path: 'M8 22.5q2.7 2.7 5.4 0M19 22.5q2.7 2.7 5.4 0M13 29.5q3.5 3 7 0',
      width: 2.2,
    },
    { kind: 'off', path: 'M25.3 38.5a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0 -4.4 0z' },
    { kind: 'off', path: 'M17.4 9.5a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0z' },
  ],
  octopus: [
    { kind: 'on', path: 'M7 19C7 8 14 1 24 1s17 7 17 18c0 5-3 7-3 13H10c0-6-3-8-3-13z' },
    { kind: 'off', path: 'M13.4 19a3.6 3.6 0 1 0 7.2 0a3.6 3.6 0 1 0 -7.2 0z' },
    { kind: 'off', path: 'M27.4 19a3.6 3.6 0 1 0 7.2 0a3.6 3.6 0 1 0 -7.2 0z' },
    { kind: 'on', path: 'M16.6 18a1.4 1.4 0 1 0 2.8 0a1.4 1.4 0 1 0 -2.8 0z' },
    { kind: 'on', path: 'M30.6 18a1.4 1.4 0 1 0 2.8 0a1.4 1.4 0 1 0 -2.8 0z' },
    { kind: 'cut', path: 'M20.5 26.5q3.5 3 7 0', width: 2.2 },
  ],
  squid: [
    { kind: 'on', path: 'M24 0C30 6 34 13 34 22v10H14V22C14 13 18 6 24 0z' },
    { kind: 'on', path: 'M18 3C10 6 4 12 3 19c5 1 9 0 13-3z' },
    { kind: 'on', path: 'M30 3c8 3 14 9 15 16-5 1-9 0-13-3z' },
    { kind: 'cut', path: 'M18.5 7c-2 3-3 6-3.5 10M29.5 7c2 3 3 6 3.5 10', width: 1.8 },
    { kind: 'off', path: 'M16.2 25.5a2.7 2.7 0 1 0 5.4 0a2.7 2.7 0 1 0 -5.4 0z' },
    { kind: 'off', path: 'M26.4 25.5a2.7 2.7 0 1 0 5.4 0a2.7 2.7 0 1 0 -5.4 0z' },
  ],
};
