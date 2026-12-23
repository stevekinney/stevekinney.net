import type { BandLayout, Flyer } from './crowd';

/** A creature knocked out of the air, tumbling off the bottom. */
export type Faller = {
  name: Flyer['name'];
  scale: number;
  x: number;
  y: number;
  velocityX: number;
  velocityY: number;
  turn: number;
  spin: number;
};

/** The dot on the i is a ball. It drops, you bounce it, and it knocks the creatures down. */
export type BallGame = {
  gone: Set<number>;
  falling: Faller[];
  ball: { x: number; y: number; radius: number; velocityX: number; velocityY: number };
  bat: { x: number; y: number; width: number; direction: -1 | 0 | 1 };
  speed: number;
  bounces: number;
};

export type GameResult = { outcome: 'playing' | 'won' | 'lost'; struck: boolean };

const clamp = (value: number, low: number, high: number): number =>
  Math.max(low, Math.min(high, value));

/** The share of the crowd to knock down to win. */
const ENOUGH = 0.8;

export const createBallGame = ({ width, height, dot }: BandLayout): BallGame => {
  const x = dot.x + dot.size / 2;
  return {
    gone: new Set(),
    falling: [],
    ball: {
      x,
      y: dot.y + dot.size / 2,
      radius: clamp(dot.size / 2, 6, 9),
      velocityX: 0,
      velocityY: height * 0.45,
    },
    bat: { x, y: height - 18, width: Math.max(96, width * 0.1), direction: 0 },
    speed: Math.max(320, height * 1.15),
    bounces: 0,
  };
};

export const moveBat = (game: BallGame, x: number, width: number): void => {
  game.bat.x = clamp(x, game.bat.width / 2, width - game.bat.width / 2);
};

const bounceOffWalls = ({ ball }: BallGame, width: number): void => {
  if (ball.x < ball.radius) {
    ball.x = ball.radius;
    ball.velocityX = Math.abs(ball.velocityX);
  }
  if (ball.x > width - ball.radius) {
    ball.x = width - ball.radius;
    ball.velocityX = -Math.abs(ball.velocityX);
  }
  if (ball.y < ball.radius) {
    ball.y = ball.radius;
    ball.velocityY = Math.abs(ball.velocityY);
  }
};

const bounceOffBat = (game: BallGame, previousY: number, wide: boolean): void => {
  const { ball, bat } = game;
  const falling = ball.velocityY > 0;
  const crossed = ball.y + ball.radius >= bat.y && previousY + ball.radius <= bat.y + 9;
  if (!falling || !crossed || Math.abs(ball.x - bat.x) >= bat.width / 2 + ball.radius) return;

  game.bounces += 1;
  // On a wide screen the creatures are off to the right, so the first bounce heads that way.
  const lean = game.bounces === 1 && wide ? 0.75 : 0;
  const angle = clamp(((ball.x - bat.x) / bat.width) * 1.7 + lean, -1, 1) * 1.05;
  const speed = game.speed * Math.min(1.35, 1 + game.bounces * 0.02);
  ball.velocityX = Math.sin(angle) * speed;
  ball.velocityY = -Math.cos(angle) * speed;
  ball.y = bat.y - ball.radius;
};

const strikeOne = (game: BallGame, crowd: readonly Flyer[]): boolean => {
  const { ball } = game;
  for (const flyer of crowd) {
    if (game.gone.has(flyer.index)) continue;
    const x = flyer.x + 24 * flyer.scale;
    const y = flyer.y + 24 * flyer.scale;
    const distance = Math.hypot(ball.x - x, ball.y - y) || 1;
    if (distance > 23 * flyer.scale + ball.radius) continue;

    game.gone.add(flyer.index);
    game.falling.push({
      name: flyer.name,
      scale: flyer.scale,
      x,
      y,
      velocityX: ball.velocityX * 0.35,
      velocityY: Math.min(-120, ball.velocityY * 0.4),
      turn: 0,
      spin: ball.velocityX > 0 ? 6 : -6,
    });

    const normalX = (ball.x - x) / distance;
    const normalY = (ball.y - y) / distance;
    const into = ball.velocityX * normalX + ball.velocityY * normalY;
    if (into < 0) {
      ball.velocityX -= 2 * into * normalX;
      ball.velocityY -= 2 * into * normalY;
    }
    // A ball travelling almost sideways would never come back to the bat.
    if (Math.abs(ball.velocityY) < 90) ball.velocityY = ball.velocityY < 0 ? -90 : 90;
    return true;
  }
  return false;
};

/** Advances the game by `seconds`, in four parts so a fast ball can't pass through the bat. */
export const stepBallGame = (
  game: BallGame,
  { width, height }: BandLayout,
  crowd: readonly Flyer[],
  seconds: number,
): GameResult => {
  const { ball, bat } = game;
  moveBat(game, bat.x + bat.direction * width * 0.9 * seconds, width);

  game.falling = game.falling.filter((faller) => {
    faller.velocityY += 900 * seconds;
    faller.x += faller.velocityX * seconds;
    faller.y += faller.velocityY * seconds;
    faller.turn += faller.spin * seconds;
    return faller.y < height + 90;
  });

  let struck = false;
  for (let part = 0; part < 4; part += 1) {
    const previousY = ball.y;
    ball.x += (ball.velocityX * seconds) / 4;
    ball.y += (ball.velocityY * seconds) / 4;
    bounceOffWalls(game, width);
    bounceOffBat(game, previousY, width >= 900);
    // The dot drops past the crowd first, and only a ball you have hit counts.
    if (game.bounces > 0 && strikeOne(game, crowd)) struck = true;

    if (game.gone.size >= crowd.length * ENOUGH && game.falling.length === 0) {
      return { outcome: 'won', struck };
    }
    if (ball.y > height + 20) return { outcome: 'lost', struck };
  }
  return { outcome: 'playing', struck };
};
