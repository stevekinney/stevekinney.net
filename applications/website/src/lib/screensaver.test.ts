import {
  createBallGame,
  moveBat,
  stepBallGame,
} from '@stevekinney/content-enhancements/screensaver/ball-game';
import {
  arrangeCrowd,
  deck,
  type BandLayout,
} from '@stevekinney/content-enhancements/screensaver/crowd';
import { pictureNames } from '@stevekinney/utilities/pictures';
import { describe, expect, test } from 'vitest';

const wide: BandLayout = {
  width: 1440,
  height: 360,
  small: false,
  home: true,
  edge: 700,
  top: 100,
  picture: { x: 1000, y: 40, size: 280 },
  dot: { x: 450, y: 90, size: 20 },
};
const phone: BandLayout = { ...wide, width: 390, height: 290, small: true, edge: 370, top: 190 };

describe('arrangeCrowd', () => {
  test('never flies behind the name on a wide screen', () => {
    for (const home of [true, false]) {
      for (let seconds = 0; seconds < 120; seconds += 3) {
        for (const { x } of arrangeCrowd({ ...wide, home }, seconds)) {
          expect(x).toBeGreaterThan(wide.edge);
        }
      }
    }
  });

  test('never flies behind the name on a phone', () => {
    for (const home of [true, false]) {
      for (const { y, scale } of arrangeCrowd({ ...phone, home }, 12)) {
        expect(y + 48 * scale).toBeLessThan(phone.top);
      }
    }
  });

  test('brings out every creature in time', () => {
    const seen = new Set(
      Array.from({ length: 60 }, (_, index) => arrangeCrowd(wide, index * 5)).flatMap((crowd) =>
        crowd.map(({ name }) => name),
      ),
    );
    expect(seen).toEqual(new Set(pictureNames));
    expect(new Set(deck).size).toBe(deck.length);
  });
});

describe('stepBallGame', () => {
  const play = (seconds: number, follow: boolean) => {
    const game = createBallGame(wide);
    const crowd = arrangeCrowd(wide, 0);
    const outcomes: string[] = [];
    for (let elapsed = 0; elapsed < seconds; elapsed += 1 / 60) {
      if (follow) moveBat(game, game.ball.x, wide.width);
      else moveBat(game, 0, wide.width);
      const { outcome } = stepBallGame(game, wide, crowd, 1 / 60);
      outcomes.push(outcome);
      if (outcome !== 'playing') break;
    }
    return { game, outcome: outcomes.at(-1) };
  };

  test('is lost when the bat misses the ball', () => {
    const { game, outcome } = play(10, false);
    expect(outcome).toBe('lost');
    expect(game.gone.size).toBe(0);
  });

  test('bounces off the bat and knocks creatures down', () => {
    const { game } = play(5, true);
    expect(game.bounces).toBeGreaterThan(0);
    expect(game.gone.size).toBeGreaterThan(0);
  });

  test('keeps the bat inside the band', () => {
    const game = createBallGame(phone);
    moveBat(game, -100, phone.width);
    expect(game.bat.x - game.bat.width / 2).toBe(0);
    moveBat(game, 9999, phone.width);
    expect(game.bat.x + game.bat.width / 2).toBe(phone.width);
  });
});
