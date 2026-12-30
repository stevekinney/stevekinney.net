import { pictureNames } from '@stevekinney/utilities/pictures';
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
  /** How far its wings, legs or balloon have come out, from 0 to 1. */
  unfolded: number;
};

export const isPictureName = (value: string | undefined): value is PictureName =>
  pictureNames.some((name) => name === value);

/** The picture a page shows on its own: its section's, or the ghost on the home page. */
export const pictureFor = (home: boolean, section: string | undefined): PictureName => {
  if (isPictureName(section)) return section;
  return home ? 'ghost' : 'writing';
};

/** The order creatures come out in. */
export const deck: readonly PictureName[] = [
  'ufo',
  'writing',
  'guitar',
  'eye',
  'subway',
  'cactus',
  'courses',
  'triceratops',
  'sun',
  'duck',
  'ghost',
  'resistor',
  'projects',
  'octopus',
  'tooth',
  'amplifier',
  'banana',
  'mail',
  'dino',
  'led',
  'jelly',
  'experiments',
  'pedal',
  'moon',
  'snail',
  'brachiosaurus',
  'skull',
  'circuit',
  'toast',
  'mushroom',
  'squid',
  'raven',
  'capacitor',
  'pizza',
  'stegosaurus',
  'floppy',
  'transistor',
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

  return Array.from({ length: total }, (_, index): Flyer => {
    const unfolded = 1;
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
        ? {
            index,
            name,
            scale,
            unfolded,
            x: width + 40 - travelled,
            y: lane ? top - 22 - 48 * scale : 18,
          }
        : {
            index,
            name,
            scale,
            unfolded,
            x: edge + 62 + (span - travelled) * 0.28 + (lane * room) / lanes,
            y: travelled - 110,
          };
    }

    if (small) return { index, name, scale: 0.85, unfolded, x: width + 40 - travelled, y: 18 };
    const alone = Math.max(0, room - 100) / 2 + Math.sin(distance / 90) * Math.min(26, room * 0.1);
    return {
      index,
      name,
      scale: 1.3,
      unfolded,
      x: left + 18 + (lanes > 1 ? (lane * (room - 110)) / (lanes - 1) : alone),
      y: height + 40 - travelled,
    };
  });
};

/** How many seconds the single picture takes to join the crowd. */
export const TAKEOFF_SECONDS = 1.3;

/** Added to the band's own size, this carries every member of a crowd past its edge. */
const OUT_OF_VIEW = 300;

const between = (value: number): number => Math.max(0, Math.min(1, value));
const easeInOut = (value: number): number => value * value * (3 - 2 * value);
const easeOut = (value: number): number => 1 - (1 - value) ** 3;

/**
 * Chooses who the single picture becomes: the member of the crowd flying nearest to where the
 * picture stands, and wholly in view if anyone is. `start` deals the deck so that this member is that very picture.
 */
export const chooseLeader = (
  layout: BandLayout,
  picture: PictureName,
): { index: number; start: number } => {
  const { x, y, size } = layout.picture;
  const before = arrangeCrowd(layout, 0);
  const distanceTo = (flyer: Flyer): number =>
    Math.hypot(
      flyer.x + 24 * flyer.scale - x - size / 2,
      flyer.y + 24 * flyer.scale - y - size / 2,
    );
  const isCutOff = ({ x: left, y: top, scale }: Flyer): boolean =>
    left < 0 || top < 0 || left + 48 * scale > layout.width || top + 48 * scale > layout.height;
  const [leader] = arrangeCrowd(layout, TAKEOFF_SECONDS)
    // One that leaves the band during the takeoff comes back as somebody else.
    .filter(({ index, name }) => before[index].name === name)
    .sort(
      (left, right) =>
        Number(isCutOff(left)) - Number(isCutOff(right)) || distanceTo(left) - distanceTo(right),
    );
  return { index: leader.index, start: deck.indexOf(picture) - deck.indexOf(leader.name) };
};

/**
 * Moves a crowd back to where it is `seconds` into a takeoff. The leader shrinks from the single
 * picture into its place, and everyone else flies in behind it from the side the crowd comes from.
 */
export const takeOff = (
  crowd: readonly Flyer[],
  layout: BandLayout,
  leader: number,
  seconds: number,
): Flyer[] => {
  if (seconds >= TAKEOFF_SECONDS) return [...crowd];
  const { width, height, small, home, picture } = layout;
  const progress = between(seconds / TAKEOFF_SECONDS);
  const joined = easeInOut(progress);

  const arriving = crowd.map((flyer): Flyer => {
    if (flyer.index === leader) {
      const mix = (from: number, to: number): number => from + (to - from) * joined;
      return {
        ...flyer,
        x: mix(picture.x, flyer.x),
        y: mix(picture.y, flyer.y),
        scale: mix(picture.size / 48, flyer.scale),
        unfolded: joined,
      };
    }
    // They set off one after another, once the leader has started to make room.
    const wait = 0.15 + (((flyer.index * 5) % crowd.length) / crowd.length) * 0.25;
    const behind = 1 - easeOut(between((progress - wait) / (1 - wait)));
    if (small) return { ...flyer, x: flyer.x + behind * (width + OUT_OF_VIEW) };
    const drop = behind * (height + OUT_OF_VIEW);
    return home
      ? { ...flyer, x: flyer.x + drop * 0.28, y: flyer.y - drop }
      : { ...flyer, y: flyer.y + drop };
  });
  // The leader is drawn last, so nobody crosses in front of it while it is still large.
  return arriving.sort(
    (left, right) => Number(left.index === leader) - Number(right.index === leader),
  );
};
