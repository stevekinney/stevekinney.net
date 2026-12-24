import type { PictureName } from '@stevekinney/utilities/pictures';

/** Where everything in the band sits, in CSS pixels from its top left corner. */
export type BandLayout = {
  width: number;
  height: number;
  /** A phone's layout: the words sit at the bottom and everything flies above them. */
  small: boolean;
  /** The home page's band, which holds the large name instead of a page's title. */
  home: boolean;
  /** The right edge of the words. Nothing flies to the left of it on a wide screen. */
  edge: number;
  /** The top of the words. */
  top: number;
  /** The square the single, still picture is drawn in. */
  picture: { x: number; y: number; size: number };
  /** The dot on the i. */
  dot: { x: number; y: number; size: number };
};

export type Flyer = {
  index: number;
  name: PictureName;
  x: number;
  y: number;
  scale: number;
};

/** The order creatures come out in. */
export const deck: readonly PictureName[] = [
  'ufo',
  'writing',
  'eye',
  'cactus',
  'courses',
  'duck',
  'ghost',
  'projects',
  'tooth',
  'banana',
  'mail',
  'dino',
  'jelly',
  'experiments',
  'snail',
  'skull',
  'toast',
  'mushroom',
  'raven',
  'pizza',
  'floppy',
  'sock',
];

const fromDeck = (position: number): PictureName =>
  deck[((position % deck.length) + deck.length) % deck.length];

/**
 * Places the crowd after `seconds` of flying. The home page's crowd falls in lanes to the right of
 * the name; a page's crowd rises beside its title. On a phone both cross above the words.
 */
export const arrangeCrowd = (layout: BandLayout, seconds: number, start = 0): Flyer[] => {
  const { width, height, small, home, edge, top } = layout;
  const left = home ? edge + 40 : edge + 34;
  const room = home ? width - left : width - left - 20;
  const gap = home ? (small ? 135 : 152) : small ? 128 : 150;

  let lanes: number;
  if (small) lanes = home ? 2 : 1;
  else lanes = home ? Math.max(2, Math.round(room / 152)) : Math.max(1, Math.round(room / 165));

  const perLane = Math.ceil(((small ? width : height) + (small && home ? 120 : 150)) / gap);
  const span = perLane * gap;
  const total = lanes * perLane;

  return Array.from({ length: total }, (_, index) => {
    const lane = index % lanes;
    const place = Math.floor(index / lanes);
    const stagger = home ? (lane % 2) / 2 + (lane % 3) * 0.12 : (lane % 2) / 2;
    const distance = seconds * (home ? 48 : 46) + (place + stagger) * gap;
    const travelled = distance % span;
    // Each trip across brings out the next creatures in the deck.
    const name = fromDeck(lane * perLane + place + Math.floor(distance / span) * total + start);

    if (home) {
      const scale = small ? 0.95 : 1.35 + (lane % 2) * 0.2;
      return small
        ? { index, name, scale, x: width + 40 - travelled, y: lane ? top - 22 - 48 * scale : 18 }
        : {
            index,
            name,
            scale,
            x: edge + 62 + (span - travelled) * 0.28 + (lane * room) / lanes,
            y: travelled - 110,
          };
    }

    if (small) return { index, name, scale: 0.85, x: width + 40 - travelled, y: 18 };
    const alone = Math.max(0, room - 100) / 2 + Math.sin(distance / 90) * Math.min(26, room * 0.1);
    return {
      index,
      name,
      scale: 1.3,
      x: left + 18 + (lanes > 1 ? (lane * (room - 110)) / (lanes - 1) : alone),
      y: height + 40 - travelled,
    };
  });
};
