import { pictureNames, pictures } from '@stevekinney/utilities/pictures';
import type { PictureName, PictureShape } from '@stevekinney/utilities/pictures';

import type { Flyer } from './crowd';

/**
 * Draws the pictures and the creatures they turn into. Everything is painted in red, because the
 * shader prints the red channel as scan lines; black cuts a hole, and a darker red prints thinner.
 */

type Pen = CanvasRenderingContext2D;
type Shape = { kind: PictureShape['kind']; path: Path2D; width: number };

const INK = '#f00';
const HOLE = '#000';

let compiled: Record<PictureName, Shape[]> | undefined;

/** Path2D exists only in a browser, so the shapes are built the first time something is drawn. */
const shapesOf = (name: PictureName): Shape[] => {
  compiled ??= Object.fromEntries(
    pictureNames.map((key) => [
      key,
      pictures[key].map((shape) => ({
        kind: shape.kind,
        path: new Path2D(shape.path),
        width: 'width' in shape ? shape.width : 0,
      })),
    ]),
  ) as Record<PictureName, Shape[]>;
  return compiled[name];
};

/** Runs `draw` and then puts the pen back as it was. */
const aside = (pen: Pen, draw: () => void): void => {
  pen.save();
  draw();
  pen.restore();
};

const drawShape = (pen: Pen, { kind, path, width }: Shape): void => {
  const color = kind === 'on' || kind === 'line' ? INK : HOLE;
  if (kind === 'on' || kind === 'off') {
    pen.fillStyle = color;
    pen.fill(path);
    return;
  }
  pen.strokeStyle = color;
  pen.lineWidth = width;
  pen.lineCap = pen.lineJoin = 'round';
  pen.stroke(path);
};

export const drawPicture = (pen: Pen, name: PictureName): void => {
  for (const shape of shapesOf(name)) drawShape(pen, shape);
};

const circle = (pen: Pen, x: number, y: number, radius: number): void => {
  pen.beginPath();
  pen.arc(x, y, radius, 0, Math.PI * 2);
  pen.fill();
};

const between = (value: number): number => Math.max(0, Math.min(1, value));

/** The pictures that do something when you poke them, and for how long, in milliseconds. */
export const performances = {
  writing: 1700,
  courses: 2600,
  projects: 2100,
  experiments: 2600,
  raven: 1800,
  mail: 1900,
  ghost: 2200,
} as const satisfies Partial<Record<PictureName, number>>;

export type Performer = keyof typeof performances;

export const performers = Object.keys(performances) as Performer[];

const acts: Record<Performer, (pen: Pen, progress: number) => void> = {
  // The page's lines write themselves, one after another.
  writing(pen, progress) {
    shapesOf('writing').forEach((shape, index) => {
      if (index < 2) return drawShape(pen, shape);
      const written = between(progress * 3.4 - (index - 2));
      if (written === 0) return;
      aside(pen, () => {
        pen.setLineDash([18 * written, 99]);
        drawShape(pen, shape);
      });
    });
  },

  // The tape plays.
  courses(pen, progress) {
    drawPicture(pen, 'courses');
    const turned = progress * progress * (3 - 2 * progress) * 22;
    for (const x of [16, 32]) {
      aside(pen, () => {
        pen.translate(x, 21.5);
        pen.rotate(turned);
        pen.strokeStyle = HOLE;
        pen.lineWidth = 1.5;
        pen.lineCap = 'butt';
        pen.beginPath();
        for (let spoke = 0; spoke < 3; spoke += 1) {
          const angle = (spoke * Math.PI * 2) / 3;
          pen.moveTo(0, 0);
          pen.lineTo(Math.cos(angle) * 5, Math.sin(angle) * 5);
        }
        pen.stroke();
      });
    }
  },

  // The case opens and the other pictures jump out.
  projects(pen, progress) {
    (['writing', 'experiments', 'raven', 'mail'] as const).forEach((name, index) => {
      const jump = between(progress * 1.4 - index * 0.1 - 0.06);
      if (jump === 0 || jump === 1) return;
      const side = index - 1.5;
      aside(pen, () => {
        pen.translate(24 + side * 17 * Math.sin(jump * 1.9), 27 - Math.sin(Math.PI * jump) * 25);
        pen.rotate(side * jump * 1.3);
        pen.scale(0.27, 0.27);
        pen.translate(-24, -24);
        drawPicture(pen, name);
      });
    });
    const half = (y: number, height: number, tilt: number): void =>
      aside(pen, () => {
        pen.translate(45, 26);
        pen.rotate(tilt);
        pen.translate(-45, -26);
        pen.beginPath();
        pen.rect(-10, y, 80, height);
        pen.clip();
        drawPicture(pen, 'projects');
      });
    half(26, 40, 0);
    half(-20, 46, Math.sin(Math.PI * progress) * 0.34);
  },

  // The flask bubbles over.
  experiments(pen, progress) {
    drawPicture(pen, 'experiments');
    pen.fillStyle = INK;
    for (let bubble = 0; bubble < 16; bubble += 1) {
      const rise = progress * 1.7 - bubble * 0.05;
      if (rise <= 0 || rise >= 1) continue;
      const y = 31 - rise * 42;
      const drift = y < 5 ? (5 - y) * 0.55 : y > 18 ? 3.4 : 1;
      const x = 24 + Math.sin(bubble * 2.4 + rise * 6) * drift;
      circle(pen, x, y, 1 + (bubble % 3) * 0.55 + (y < 5 ? 0.8 : 0));
    }
  },

  // The raven caws twice.
  raven(pen, progress) {
    const caw = progress < 0.8 ? Math.max(0, Math.sin(progress * Math.PI * 4 - 0.5)) : 0;
    const [beak, ...rest] = shapesOf('raven');
    pen.translate(8, 45);
    pen.rotate(-Math.sin(Math.PI * progress) * 0.12 - caw * 0.05);
    pen.translate(-8, -45);
    aside(pen, () => {
      pen.translate(33, 13);
      pen.rotate(caw * 0.42);
      pen.translate(-33, -13);
      drawShape(pen, beak);
    });
    for (const shape of rest) drawShape(pen, shape);
    pen.strokeStyle = INK;
    pen.lineWidth = 2;
    pen.lineCap = 'round';
    for (let wave = 0; wave < 2; wave += 1) {
      if (caw <= 0.3 + wave * 0.3) continue;
      pen.beginPath();
      pen.arc(33, 13, 15 + wave * 4, 0.42, 0.9);
      pen.stroke();
    }
  },

  // The letter flies off and comes back around.
  mail(pen, progress) {
    const out = progress < 0.5 ? (progress * 2) ** 3 : 0;
    const back = progress < 0.5 ? 0 : (2 - progress * 2) ** 3;
    pen.translate(24 + out * 50, 24 - out * 52 - back * 66);
    pen.rotate(-Math.sin(Math.min(1, progress * 2) * Math.PI) * 0.35);
    pen.translate(-24, -24);
    drawPicture(pen, 'mail');
  },

  // The ghost fades out, then jumps back in with a boo.
  ghost(pen, progress) {
    const gone = between((progress - 0.08) / 0.34);
    const boo = between((progress - 0.55) / 0.12);
    const calm = between((progress - 0.8) / 0.2);
    if (boo === 0) {
      // A fainter red prints as thinner lines, so it goes out like a picture losing its signal.
      pen.globalAlpha = 1 - gone;
      pen.translate(Math.sin(progress * 40) * 2.5 * gone, gone * 4);
      drawPicture(pen, 'ghost');
      return;
    }
    const surprise = Math.sin((boo * Math.PI) / 2) * (1 - calm);
    pen.translate(24, 24);
    pen.scale(1 + surprise * 0.16, 1 + surprise * 0.16);
    pen.translate(-24, -24);
    const [body, leftEye, rightEye] = shapesOf('ghost');
    for (const shape of [body, leftEye, rightEye]) drawShape(pen, shape);
    pen.fillStyle = HOLE;
    pen.beginPath();
    pen.ellipse(24, 30 + surprise * 1.5, 3 + surprise * 1.6, 4 + surprise * 2.6, 0, 0, Math.PI * 2);
    pen.fill();
  },
};

export const drawPerformance = (pen: Pen, name: Performer, progress: number): void =>
  acts[name](pen, progress);

type Flight =
  'wings' | 'balloon' | 'jet' | 'propeller' | 'legs' | 'spin' | 'drift' | 'rays' | 'stars' | 'glow';

/** Anything not listed here has wings. */
const flights: Partial<Record<PictureName, Flight>> = {
  cactus: 'balloon',
  mushroom: 'balloon',
  capacitor: 'balloon',
  duck: 'jet',
  snail: 'jet',
  triceratops: 'jet',
  dino: 'propeller',
  skull: 'propeller',
  circuit: 'propeller',
  stegosaurus: 'propeller',
  transistor: 'propeller',
  tooth: 'legs',
  floppy: 'legs',
  courses: 'legs',
  subway: 'legs',
  amplifier: 'legs',
  banana: 'spin',
  pizza: 'spin',
  guitar: 'spin',
  resistor: 'spin',
  ufo: 'drift',
  ghost: 'drift',
  jelly: 'drift',
  octopus: 'drift',
  squid: 'drift',
  sun: 'rays',
  moon: 'stars',
  led: 'glow',
};

const useInk = (pen: Pen, strength = 255): void => {
  pen.fillStyle = pen.strokeStyle = `rgb(${strength},0,0)`;
  pen.lineCap = pen.lineJoin = 'round';
};

type Moment = { time: number; index: number; small: boolean };

const drawWings = (pen: Pen, { time, index }: Moment): void => {
  for (const side of [-1, 1]) {
    aside(pen, () => {
      pen.translate(24 + side * 23, 24);
      pen.scale(side * 0.8, Math.cos(time * 9 + index) * 0.8);
      pen.beginPath();
      pen.moveTo(0, 2);
      pen.bezierCurveTo(6, -12, 16, -20, 30, -20);
      pen.quadraticCurveTo(29, -13, 23, -10);
      pen.quadraticCurveTo(23, -4, 16, -2);
      pen.quadraticCurveTo(13, 5, 0, 6);
      pen.fill();
    });
  }
};

const drawPropeller = (pen: Pen, { time, index }: Moment): void => {
  pen.lineWidth = 3;
  pen.beginPath();
  pen.moveTo(24, 6);
  pen.lineTo(24, -6);
  pen.stroke();
  const reach = 21 * Math.abs(Math.cos(time * 17 + index)) + 3;
  pen.beginPath();
  pen.ellipse(24, -7, reach, 2.6, 0, 0, Math.PI * 2);
  pen.fill();
};

const drawBalloon = (pen: Pen, { time, index, small }: Moment): void => {
  // A phone's band has no room for a balloon above the creature, so there it only sways.
  if (small) return;
  pen.lineWidth = 1.6;
  pen.beginPath();
  pen.moveTo(24, 4);
  pen.quadraticCurveTo(20 + Math.sin(time * 2 + index) * 5, -4, 24, -10);
  pen.stroke();
  pen.beginPath();
  pen.ellipse(24, -25, 13, 15, 0, 0, Math.PI * 2);
  pen.fill();
  pen.beginPath();
  pen.moveTo(24, -11);
  pen.lineTo(20.5, -6);
  pen.lineTo(27.5, -6);
  pen.fill();
  pen.strokeStyle = HOLE;
  pen.lineWidth = 2;
  pen.beginPath();
  pen.arc(24, -25, 8.5, 3.5, 4.5);
  pen.stroke();
};

const drawJet = (pen: Pen, { time, index }: Moment): void => {
  const flame = 11 + Math.sin(time * 31 + index) * 4 + Math.sin(time * 47) * 2;
  pen.beginPath();
  pen.moveTo(46, 29);
  pen.quadraticCurveTo(52, 27, 48 + flame, 35);
  pen.quadraticCurveTo(52, 43, 46, 41);
  pen.fill();
  for (let puff = 0; puff < 3; puff += 1) {
    const age = (time * 2.2 + puff / 3) % 1;
    useInk(pen, 255 - age * 190);
    circle(pen, 56 + age * 20, 35 + Math.sin(puff * 3 + index) * 5 * age, 1.5 + age * 3);
  }
};

const drawLegs = (pen: Pen, { time, index }: Moment): void => {
  pen.lineWidth = 3;
  for (const [hip, offset] of [
    [17, 0],
    [31, Math.PI],
  ]) {
    const swing = Math.sin(time * 8 + index + offset);
    const lift = Math.max(0, Math.cos(time * 8 + index + offset));
    pen.beginPath();
    pen.moveTo(hip, 38);
    pen.lineTo(hip - swing * 5, 49 - lift * 3);
    pen.lineTo(hip - swing * 8 + 1, 57 - lift * 7);
    pen.lineTo(hip - swing * 8 - 5, 57 - lift * 7);
    pen.stroke();
  }
};

/** The sun's rays turn around its face. */
const drawRays = (pen: Pen, { time, index }: Moment): void => {
  for (let ray = 0; ray < 10; ray += 1) {
    aside(pen, () => {
      pen.translate(24, 24);
      pen.rotate((ray * Math.PI) / 5 + time * 0.5 + index);
      pen.beginPath();
      pen.moveTo(16.5, -3.4);
      pen.lineTo(ray % 2 ? 23 : 26, 0);
      pen.lineTo(16.5, 3.4);
      pen.fill();
    });
  }
};

/** Two stars twinkle in the crook of the moon. */
const drawStars = (pen: Pen, { time, index }: Moment): void => {
  for (const [x, y, size, offset] of [
    [36, 17, 8.5, 0],
    [46, 5, 6.5, 2],
  ]) {
    const reach = size * (0.75 + Math.sin(time * 3 + index + offset) * 0.25);
    pen.beginPath();
    pen.moveTo(x, y - reach);
    pen.quadraticCurveTo(x, y, x + reach, y);
    pen.quadraticCurveTo(x, y, x, y + reach);
    pen.quadraticCurveTo(x, y, x - reach, y);
    pen.quadraticCurveTo(x, y, x, y - reach);
    pen.fill();
  }
};

/** The light swells and fades, slowly enough never to flash. */
const drawGlow = (pen: Pen, { time, index }: Moment): void => {
  const glow = (1 + Math.sin(time * 2.4 + index)) / 2;
  pen.lineWidth = 2.6;
  for (let beam = 0; beam < 5; beam += 1) {
    const angle = Math.PI + (beam * Math.PI) / 4;
    const reach = 16 + glow * 7;
    pen.beginPath();
    pen.moveTo(24 + Math.cos(angle) * 16, 14.5 + Math.sin(angle) * 16);
    pen.lineTo(24 + Math.cos(angle) * reach, 14.5 + Math.sin(angle) * reach);
    pen.stroke();
  }
};

const flightDrawings: Partial<Record<Flight, (pen: Pen, moment: Moment) => void>> = {
  wings: drawWings,
  propeller: drawPropeller,
  balloon: drawBalloon,
  jet: drawJet,
  legs: drawLegs,
  rays: drawRays,
  stars: drawStars,
  glow: drawGlow,
};

const drawTentacles = (pen: Pen, { time }: Moment): void => {
  pen.lineWidth = 2.4;
  for (let tentacle = 0; tentacle < 5; tentacle += 1) {
    pen.beginPath();
    pen.moveTo(10 + tentacle * 7, 27);
    for (let y = 3; y <= 24; y += 3) {
      pen.lineTo(10 + tentacle * 7 + Math.sin(y * 0.3 - time * 5 + tentacle) * y * 0.13, 27 + y);
    }
    pen.stroke();
  }
};

/** The octopus's arms spread out and curl. */
const drawArms = (pen: Pen, { time, index }: Moment): void => {
  pen.lineWidth = 4;
  for (let arm = 0; arm < 6; arm += 1) {
    const side = arm - 2.5;
    pen.beginPath();
    pen.moveTo(24 + side * 4.4, 28);
    for (let reach = 0.1; reach <= 1.01; reach += 0.1) {
      const wave = Math.sin(reach * 5 - time * 3.4 + arm * 1.3 + index) * reach * 3.2;
      pen.lineTo(24 + side * (4.4 + reach * 5.2) + wave, 28 + reach * (21 - Math.abs(side) * 3.4));
    }
    pen.stroke();
  }
};

/** The squid trails short arms, and two long ones that end in clubs. */
const drawSquidArms = (pen: Pen, { time, index }: Moment): void => {
  for (let arm = 0; arm < 6; arm += 1) {
    const long = arm === 0 || arm === 5;
    const length = long ? 25 : 14;
    const start = 16.5 + arm * 3;
    const across = (down: number): number =>
      start + (arm - 2.5) * down * 0.09 + Math.sin(down * 0.28 - time * 5 + index) * down * 0.1;
    pen.lineWidth = long ? 1.8 : 2.4;
    pen.beginPath();
    pen.moveTo(start, 31);
    for (let down = 2; down <= length; down += 2) pen.lineTo(across(down), 31 + down);
    pen.stroke();
    if (!long) continue;
    pen.beginPath();
    pen.ellipse(across(length), 31 + length, 2.4, 3.8, 0, 0, Math.PI * 2);
    pen.fill();
  }
};

const abductees = ['sock', 'duck', 'cactus', 'pizza'] as const;

const drawAbduction = (pen: Pen, { time, index, small }: Moment): void => {
  const turn = time * 0.32 + index * 0.3;
  const lifted = turn % 1;
  const ground = small ? 56 : 72;
  const spread = small ? 13 : 18;
  useInk(pen, 95);
  pen.beginPath();
  pen.moveTo(17, 32);
  pen.lineTo(31, 32);
  pen.lineTo(24 + spread, ground);
  pen.lineTo(24 - spread, ground);
  pen.fill();
  aside(pen, () => {
    pen.translate(24, small ? 49 - lifted * 16 : 63 - lifted * 30);
    pen.rotate(lifted * 5);
    const scale = 0.34 * Math.min(1, (1 - lifted) * 2.2, lifted * 6);
    pen.scale(scale, scale);
    pen.translate(-24, -24);
    drawPicture(pen, abductees[Math.floor(turn) % abductees.length]);
  });
};

/** The eye watches the pointer, and blinks. */
const drawPupil = (
  pen: Pen,
  { time, index }: Moment,
  pointer: readonly [number, number] | null,
): void => {
  let angle = time * 0.9;
  if (pointer) {
    const { a, b, c, d, e, f } = pen.getTransform();
    angle = Math.atan2(pointer[1] - (b * 24 + d * 24 + f), pointer[0] - (a * 24 + c * 24 + e));
  }
  const x = 24 + Math.cos(angle) * 8.5;
  const y = 24 + Math.sin(angle) * 8.5;
  pen.fillStyle = HOLE;
  circle(pen, x, y, 8.5);
  pen.fillStyle = INK;
  circle(pen, x + 2.6, y - 2.8, 2.4);
  if ((time + index) % 3.4 >= 0.16) return;
  circle(pen, 24, 24, 20.2);
  pen.strokeStyle = HOLE;
  pen.lineWidth = 2.4;
  pen.beginPath();
  pen.moveTo(6, 25);
  pen.quadraticCurveTo(24, 34, 42, 25);
  pen.stroke();
};

/** Cuts a dark edge around a picture, so whoever passes behind it doesn't run into its outline. */
const clearAround = (pen: Pen, name: PictureName, width: number): void => {
  pen.strokeStyle = HOLE;
  pen.lineJoin = 'round';
  for (const shape of shapesOf(name)) {
    if (shape.kind !== 'on' && shape.kind !== 'line') continue;
    pen.lineWidth = shape.width + width * 2;
    pen.stroke(shape.path);
  }
};

/** Draws one creature mid-flight. `pointer` is where the person is pointing, in band pixels. */
export const drawFlyer = (
  pen: Pen,
  { name, index, x, y, scale, unfolded }: Flyer,
  time: number,
  small: boolean,
  pointer: readonly [number, number] | null,
): void =>
  aside(pen, () => {
    const flight = flights[name] ?? 'wings';
    const moment: Moment = { time, index, small };
    const sway = Math.sin(time * 1.7 + index * 2) * (flight === 'balloon' ? 0.2 : 0.1);

    pen.translate(x, y);
    pen.scale(scale, scale);
    pen.translate(24, 24);
    pen.rotate((flight === 'spin' ? time * (index % 2 ? 1.3 : -1.3) : sway) * unfolded);
    pen.translate(-24, -24);
    if (name === 'ghost') pen.translate(Math.sin(time * 2.3 + index) * 5 * unfolded, 0);
    if (unfolded < 1) clearAround(pen, name, 9 * (1 - unfolded ** 3));
    useInk(pen);
    aside(pen, () => {
      pen.translate(24, 24);
      pen.scale(unfolded, unfolded);
      pen.translate(-24, -24);
      flightDrawings[flight]?.(pen, moment);
    });
    useInk(pen);

    if (name === 'jelly') {
      drawTentacles(pen, moment);
      const pulse = Math.sin(time * 5 + index) * 0.05;
      pen.translate(24, 24);
      pen.scale(1 + pulse, 1 - pulse);
      pen.translate(-24, -24);
    }
    if (name === 'octopus') drawArms(pen, moment);
    if (name === 'squid') drawSquidArms(pen, moment);
    if (name === 'ufo') drawAbduction(pen, moment);
    for (const shape of shapesOf(name)) {
      // The lines of the raven's folded wing go away as its real wings come out.
      const folded = name === 'raven' && shape.kind === 'cut' ? 1 - unfolded : 1;
      if (folded > 0) drawShape(pen, { ...shape, width: shape.width * folded });
    }
    if (name === 'eye') drawPupil(pen, moment, pointer);
  });
