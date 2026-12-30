import type { PictureName } from '@stevekinney/utilities/pictures';

import { createBallGame, moveBat, stepBallGame } from './ball-game';
import type { BallGame } from './ball-game';
import { createBandRenderer, homeLook, pageLook } from './band-shader';
import type { BandRenderer } from './band-shader';
import {
  arrangeCrowd,
  chooseLeader,
  deck,
  isPictureName,
  pictureFor,
  TAKEOFF_SECONDS,
  takeOff,
} from './crowd';
import type { BandLayout, Flyer } from './crowd';
import { drawFlyer, drawPerformance, drawPicture, performances, performers } from './drawing';
import type { Performer } from './drawing';

/** The wordmark's drawing covers x from 2 to 335 and y from 26 to 120. */
const WORDMARK = { left: 2, top: 26, width: 333 };
/** The dot on the i, measured from the wordmark's top left corner. */
const DOT = { x: 200, y: 1, size: 10 };
const PHONE = 900;
/**
 * How many milliseconds of slow frames, less the fast ones since, the band puts up with before it
 * stops moving. A page that stutters for a moment while it loads keeps its crowd.
 */
const TOO_SLOW = 2000;

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

const isPerformer = (name: PictureName): name is Performer =>
  performers.some((performer) => performer === name);

/** Pages open on different creatures, and the same page always opens on the same ones. */
const startFor = (path: string): number =>
  [...path].reduce((sum, character) => sum + character.charCodeAt(0), 0) % deck.length;

type Performance = { name: Performer; startedAt: number; progress: number; next: PictureName };
type Held = { x: number; y: number; at: number; moved: boolean };

/**
 * The band across the top of a page. It opens on a crowd of creatures flying by. Pointing at a menu
 * item, or clicking the band, swaps the crowd for one large picture, and a moment later that picture
 * takes off and joins the crowd. On the home page the dot on the i is a ball.
 *
 * The page's own title and wordmark stay in the document; this only draws behind them.
 */
export class Band {
  private readonly home: boolean;
  /** What the pictures are painted on before the shader prints them. */
  private readonly sheet: HTMLCanvasElement;
  private readonly hit = document.createElement('button');
  private readonly dot = document.createElement('button');
  private readonly ball = document.createElement('i');
  private readonly listeners = new AbortController();
  /** The picture the page shows on its own, whatever was pointed at last. */
  private readonly ownPicture: PictureName;

  private layout: BandLayout | null = null;
  private frame: number | null = null;
  private nap: number | undefined;

  private picture: PictureName;
  private performance: Performance | null = null;
  private game: BallGame | null = null;
  /** When the crowd took off, or null while a single picture is up. */
  private flyingSince: number | null = null;
  /** Where in the deck the crowd starts. */
  private start: number;
  /** The member of the crowd that the single picture is turning into, or null when none is. */
  private leader: number | null = null;
  /** Escape sends the crowd away until the next page. */
  private quiet = false;
  private hovering = false;
  private visible = true;
  private slowness = 0;

  /** How badly the picture is tracking, from 0 to 1. It fades on its own. */
  private trouble = 0;
  private hand: [number, number, number] = [0, 0, 0];
  private lamp: [number, number] = [0.5, 0.5];
  private pointer: [number, number] | null = null;
  private near: [number, number] | null = null;
  private held: Held | null = null;
  private dragged = false;
  private offset = { x: 0, y: 0, velocityX: 0, velocityY: 0 };

  /** Returns null when the browser can't draw the band, which leaves the page's plain title. */
  static start(element: HTMLElement, screen: HTMLElement): Band | null {
    const canvas = document.createElement('canvas');
    const look = element.dataset.band === 'home' ? homeLook : pageLook;
    const renderer = createBandRenderer(canvas, look);
    const pen = document.createElement('canvas').getContext('2d');
    return renderer && pen ? new Band(element, screen, canvas, renderer, pen) : null;
  }

  private constructor(
    private readonly element: HTMLElement,
    private readonly screen: HTMLElement,
    private readonly canvas: HTMLCanvasElement,
    private readonly renderer: BandRenderer,
    private readonly pen: CanvasRenderingContext2D,
  ) {
    this.sheet = pen.canvas;
    this.home = element.dataset.band === 'home';

    const current = document.querySelector<HTMLElement>('[data-picture][aria-current]');
    this.ownPicture = pictureFor(this.home, current?.dataset.picture);
    this.picture = this.ownPicture;
    this.start = this.home ? 0 : startFor(window.location.pathname);

    this.build();
    this.measure();
    if (!this.still) {
      this.flyingSince = performance.now();
      this.trouble = 1;
    }
    this.element.dataset.live = '';
    this.paint();
    this.wake();
    this.listen();
  }

  destroy(): void {
    this.listeners.abort();
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    window.clearTimeout(this.nap);
    this.renderer.destroy();
    this.screen.replaceChildren();
    delete this.element.dataset.live;
    delete this.element.dataset.playing;
  }

  /** Lays the band out again, such as when its title or its fonts change. */
  readonly refresh = (): void => {
    this.measure();
    this.paint();
    this.draw();
  };

  /** True when the band should hold still: the person asked for that, or the machine can't keep up. */
  private get still(): boolean {
    return reducedMotion.matches || this.renderer.software || this.slowness > TOO_SLOW;
  }

  private build(): void {
    this.canvas.setAttribute('aria-hidden', 'true');
    this.hit.type = 'button';
    this.hit.dataset.bandHit = '';
    this.hit.setAttribute('aria-label', 'Play with the picture');
    this.screen.append(this.canvas, this.hit);
    if (!this.home) return;

    this.dot.type = 'button';
    this.dot.dataset.bandDot = '';
    this.dot.setAttribute(
      'aria-label',
      'The dot on the i, which is a ball game: arrow keys to move, Escape to stop',
    );
    this.ball.dataset.bandBall = '';
    this.screen.append(this.dot, this.ball);
  }

  private measure(): void {
    const box = this.element.getBoundingClientRect();
    const { clientWidth: width, clientHeight: height } = this.element;
    const wordmark = document.querySelector<SVGElement>('[data-wordmark]');
    if (!width || !wordmark) return;
    if (this.game) this.stopGame();
    // A new size makes a new crowd, so a takeoff in progress no longer leads to the same place.
    this.leader = null;
    this.slowness = 0;

    const mark = wordmark.getBoundingClientRect();
    const unit = mark.width / WORDMARK.width;
    const left = mark.left - box.left;
    const top = mark.top - box.top;
    const small = width < PHONE;
    const heading = this.element.querySelector<HTMLElement>('[data-band-heading]');

    let edge = left + mark.width;
    if (!this.home && heading) {
      const text = document.createRange();
      text.selectNodeContents(heading);
      edge = text.getBoundingClientRect().right - box.left;
    }

    this.layout = {
      width,
      height,
      small,
      home: this.home,
      edge,
      top,
      picture: this.placePicture({ width, height, small, left, top, edge }),
      dot: { x: left + DOT.x * unit, y: top + DOT.y * unit, size: DOT.size * unit },
    };
    this.lamp = [...this.lampRest];
    this.placeControls();

    const density = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(width * density);
    this.canvas.height = Math.round(height * density);
    this.sheet.width = width;
    this.sheet.height = height;
    this.renderer.setWords(this.printWords(wordmark, heading, { left, top, unit, density }));
  }

  private placePicture(space: {
    width: number;
    height: number;
    small: boolean;
    left: number;
    top: number;
    edge: number;
  }): BandLayout['picture'] {
    const { width, height, small, left, top, edge } = space;
    if (this.home) {
      const size = small ? top - 26 : height * 0.84;
      return small
        ? { size, x: (left + edge - size) / 2, y: 16 }
        : { size, x: Math.max(edge + 40, width - left - size), y: (height - size) / 2 };
    }
    const size = small ? 62 : Math.max(1, Math.min(height * 0.62, width - left - edge - 40));
    return { size, x: width - left - size, y: small ? 12 : (height - size) / 2 };
  }

  /** Where the light waits: over the picture's shoulder. */
  private get lampRest(): [number, number] {
    if (!this.layout) return [0.5, 0.5];
    const { width, height, picture } = this.layout;
    return [(picture.x + picture.size * 0.3) / width, (picture.y + picture.size * 0.22) / height];
  }

  private placeControls(): void {
    if (!this.layout) return;
    const { picture, dot } = this.layout;
    const place = (control: HTMLElement, x: number, y: number, size: number): void => {
      Object.assign(control.style, {
        left: `${x}px`,
        top: `${y}px`,
        width: `${size}px`,
        height: `${size}px`,
      });
    };
    place(this.hit, picture.x, picture.y, picture.size);
    const target = Math.max(28, dot.size + 10);
    const middle = (dot.size - target) / 2;
    place(this.dot, dot.x + middle, dot.y + middle, target);
  }

  /** Prints the wordmark and the title where the document has them, so the light can bend them. */
  private printWords(
    wordmark: SVGElement,
    heading: HTMLElement | null,
    at: { left: number; top: number; unit: number; density: number },
  ): HTMLCanvasElement {
    const words = document.createElement('canvas');
    words.width = this.canvas.width;
    words.height = this.canvas.height;
    const pen = words.getContext('2d');
    if (!pen) return words;
    pen.fillRect(0, 0, words.width, words.height);
    pen.fillStyle = '#fff';

    const scale = at.unit * at.density;
    pen.setTransform(
      scale,
      0,
      0,
      scale,
      (at.left - WORDMARK.left * at.unit) * at.density,
      (at.top - WORDMARK.top * at.unit) * at.density,
    );
    const outline = wordmark.querySelector('path')?.getAttribute('d');
    if (outline) pen.fill(new Path2D(outline));
    if (heading) this.printHeading(pen, heading, at.density);
    return words;
  }

  private printHeading(pen: CanvasRenderingContext2D, heading: HTMLElement, density: number): void {
    const style = getComputedStyle(heading);
    const box = this.element.getBoundingClientRect();
    pen.setTransform(density, 0, 0, density, 0, 0);
    pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    pen.textBaseline = 'alphabetic';
    const { fontBoundingBoxAscent: ascent, fontBoundingBoxDescent: descent } = pen.measureText('H');

    // Letter by letter, because the browser has already decided where each one goes.
    const letter = document.createRange();
    const texts = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const text = texts.currentNode as Text;
      for (let index = 0; index < text.length; index += 1) {
        const character = text.data[index];
        if (character.trim() === '') continue;
        letter.setStart(text, index);
        letter.setEnd(text, index + 1);
        const rectangle = letter.getClientRects()[0];
        if (!rectangle) continue;
        const baseline =
          rectangle.top - box.top + (rectangle.height - ascent - descent) / 2 + ascent;
        pen.fillText(character, rectangle.left - box.left, baseline);
      }
    }
  }

  private listen(): void {
    const { signal } = this.listeners;

    const resized = new ResizeObserver(this.refresh);
    resized.observe(this.element);
    signal.addEventListener('abort', () => resized.disconnect());

    const scrolled = new IntersectionObserver(([entry]) => {
      this.visible = entry.isIntersecting;
      if (this.visible) this.rest(400);
      else if (!this.game) {
        this.land();
        this.picture = this.ownPicture;
        this.wake();
      }
    });
    scrolled.observe(this.element);
    signal.addEventListener('abort', () => scrolled.disconnect());

    document.fonts.addEventListener('loadingdone', this.refresh, { signal });
    void document.fonts.ready.then(() => {
      if (!signal.aborted) this.refresh();
    });

    // A browser may take the context back. The plain title takes over.
    this.canvas.addEventListener('webglcontextlost', () => this.destroy(), { signal });

    window.addEventListener('pointermove', (event) => this.onPointerMove(event), { signal });
    window.addEventListener('pointerup', () => this.onDrop(), { signal });
    window.addEventListener('pointercancel', () => this.onDrop(), { signal });
    window.addEventListener('keydown', (event) => this.onKey(event), { signal });
    window.addEventListener('keyup', (event) => this.onKey(event), { signal });
    document.addEventListener('visibilitychange', () => this.rest(400), { signal });
    reducedMotion.addEventListener('change', () => this.rest(400), { signal });
    document.documentElement.addEventListener('pointerleave', () => this.onLeaveMenu(), { signal });

    this.hit.addEventListener('pointerdown', (event) => this.onGrab(event), { signal });
    this.hit.addEventListener(
      'click',
      () => {
        if (!this.dragged) this.poke();
      },
      { signal },
    );
    this.dot.addEventListener('click', () => this.playGame(), { signal });

    for (const link of document.querySelectorAll<HTMLElement>('[data-picture]')) {
      const { picture } = link.dataset;
      if (!isPictureName(picture)) continue;
      const enter = (): void => {
        this.hovering = true;
        this.show(picture);
      };
      const leave = (): void => this.onLeaveMenu();
      link.addEventListener(
        'pointerenter',
        (event) => {
          if (event.pointerType === 'mouse') enter();
        },
        { signal },
      );
      link.addEventListener('pointerleave', leave, { signal });
      link.addEventListener(
        'focus',
        () => {
          if (link.matches(':focus-visible')) enter();
        },
        { signal },
      );
      link.addEventListener('blur', leave, { signal });
    }
  }

  private onPointerMove(event: PointerEvent): void {
    if (!this.visible) return;
    const box = this.element.getBoundingClientRect();
    const x = event.clientX - box.left;
    const y = event.clientY - box.top;
    this.pointer = [x, y];

    if (this.game) {
      moveBat(this.game, x, box.width);
      return;
    }
    if (this.held) {
      this.drag(this.held, x, y);
      return;
    }
    if (this.still) return;
    if (y < 0 || y > box.height) {
      if (this.near) {
        this.near = null;
        this.wake();
      }
      return;
    }
    this.near = [x / box.width, y / box.height];
    this.hand = [...this.near, 1];
    this.wake();
  }

  private drag(held: Held, x: number, y: number): void {
    const now = performance.now();
    const seconds = Math.max(8, now - held.at) / 1000;
    const nextX = x - held.x;
    const nextY = y - held.y;
    if (Math.hypot(nextX, nextY) > 6) held.moved = true;
    if (held.moved) {
      this.offset = {
        x: nextX,
        y: nextY,
        velocityX: ((nextX - this.offset.x) / seconds) * 0.6,
        velocityY: ((nextY - this.offset.y) / seconds) * 0.6,
      };
      const speed = Math.hypot(this.offset.velocityX, this.offset.velocityY);
      this.trouble = Math.max(this.trouble, Math.min(0.35, speed / 6000));
    }
    held.at = now;
    this.wake();
  }

  private onGrab(event: PointerEvent): void {
    if (this.still || this.performance) return;
    this.land();
    const box = this.element.getBoundingClientRect();
    this.held = {
      x: event.clientX - box.left - this.offset.x,
      y: event.clientY - box.top - this.offset.y,
      at: performance.now(),
      moved: false,
    };
  }

  private onDrop(): void {
    if (!this.held) return;
    // The click that ends a drag arrives after this, and it isn't a poke.
    this.dragged = this.held.moved;
    this.held = null;
    window.setTimeout(() => {
      this.dragged = false;
    }, 60);
    this.rest();
    this.wake();
  }

  private onLeaveMenu(): void {
    if (!this.hovering) return;
    this.hovering = false;
    this.rest(350);
  }

  private onKey(event: KeyboardEvent): void {
    const pressed = event.type === 'keydown';
    if (event.key === 'Escape' && pressed) {
      if (this.game) this.stopGame();
      else {
        this.quiet = true;
        this.land();
      }
      return;
    }
    if (!this.game) return;
    const direction = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
    if (direction === 0) return;
    event.preventDefault();
    this.game.bat.direction = pressed ? direction : 0;
  }

  /** Clicking the picture sets it off, then moves on to the next one. */
  private poke(): void {
    if (this.performance || this.game) return;
    this.land();
    const name = isPerformer(this.picture) ? this.picture : performers[0];
    const next = performers[(performers.indexOf(name) + 1) % performers.length];
    if (this.still) {
      this.show(next);
      return;
    }
    this.performance = { name, startedAt: performance.now(), progress: 0, next };
    this.wake();
  }

  private show(name: PictureName): void {
    if (this.game) return;
    this.land();
    if (name === this.picture) return;
    this.performance = null;
    this.picture = name;
    if (!this.still) this.trouble = 0.7;
    this.paint();
    this.draw();
    this.wake();
  }

  /** Swaps the crowd for a single picture. */
  private land(): void {
    if (this.flyingSince === null) return;
    this.flyingSince = null;
    this.leader = null;
    if (!this.still) this.trouble = 0.6;
    this.rest();
    this.wake();
  }

  /** Brings the crowd back once nothing else is going on. */
  private rest(milliseconds = 1200): void {
    window.clearTimeout(this.nap);
    this.nap = window.setTimeout(() => {
      if (this.still || this.quiet || this.flyingSince !== null) return;
      // Coming back into view calls this again, so there is nothing to wait for off screen.
      if (!this.visible || document.hidden) return;
      if (this.game || this.performance || this.held || this.hovering) {
        this.rest(400);
        return;
      }
      this.takeOff();
    }, milliseconds);
  }

  /** Sends the single picture up to join the crowd. */
  private takeOff(): void {
    if (!this.layout) return;
    const { index, start } = chooseLeader(this.layout, this.picture);
    this.leader = index;
    this.start = start;
    this.flyingSince = performance.now();
    this.wake();
  }

  private playGame(): void {
    if (this.game || !this.layout) return;
    this.performance = null;
    this.leader = null;
    this.offset = { x: 0, y: 0, velocityX: 0, velocityY: 0 };
    if (this.flyingSince === null) {
      this.flyingSince = performance.now();
      if (!this.still) this.trouble = 0.4;
    }
    this.game = createBallGame(this.layout);
    this.element.dataset.playing = '';
    this.wake();
  }

  private stopGame(won = false): void {
    this.game = null;
    delete this.element.dataset.playing;
    this.dot.focus({ preventScroll: true });
    if (this.still || this.quiet) this.flyingSince = null;
    else {
      this.trouble = won ? 1 : 0.5;
      if (won) this.flyingSince = performance.now();
    }
    this.rest();
    this.wake();
  }

  private get crowd(): Flyer[] {
    if (!this.layout || this.flyingSince === null) return [];
    const seconds = (performance.now() - this.flyingSince) / 1000;
    const crowd = arrangeCrowd(this.layout, seconds, this.start);
    return this.leader === null ? crowd : takeOff(crowd, this.layout, this.leader, seconds);
  }

  /** 0 while a single picture is up, 1 while a crowd is, and in between during a takeoff. */
  private get crowded(): number {
    if (this.flyingSince === null) return 0;
    if (this.leader === null) return 1;
    return Math.min(1, (performance.now() - this.flyingSince) / 1000 / TAKEOFF_SECONDS);
  }

  private paint(): void {
    if (!this.layout) return;
    const { pen, layout } = this;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.fillStyle = '#000';
    pen.fillRect(0, 0, layout.width, layout.height);
    if (this.flyingSince === null) this.paintPicture(layout);
    else this.paintCrowd(layout, (performance.now() - this.flyingSince) / 1000);
    if (this.game) this.paintGame(this.game);
    this.renderer.setPicture(this.sheet);
  }

  private paintPicture({ picture }: BandLayout): void {
    const { pen } = this;
    pen.save();
    pen.translate(picture.x + this.offset.x, picture.y + this.offset.y);
    pen.scale(picture.size / 48, picture.size / 48);
    if (this.performance) drawPerformance(pen, this.performance.name, this.performance.progress);
    else drawPicture(pen, this.picture);
    pen.restore();
  }

  private paintCrowd({ small }: BandLayout, seconds: number): void {
    for (const flyer of this.crowd) {
      if (this.game?.gone.has(flyer.index)) continue;
      drawFlyer(this.pen, flyer, seconds, small, this.pointer);
    }
  }

  private paintGame({ falling, ball, bat }: BallGame): void {
    const { pen } = this;
    for (const { name, x, y, scale, turn } of falling) {
      pen.save();
      pen.translate(x, y);
      pen.rotate(turn);
      pen.scale(scale, scale);
      pen.translate(-24, -24);
      drawPicture(pen, name);
      pen.restore();
    }
    const size = `${ball.radius * 2}px`;
    Object.assign(this.ball.style, {
      width: size,
      height: size,
      translate: `${ball.x - ball.radius}px ${ball.y - ball.radius}px`,
    });
    // Green is the channel the shader prints solid.
    pen.fillStyle = '#0f0';
    pen.beginPath();
    pen.roundRect(bat.x - bat.width / 2, bat.y, bat.width, 8, 4);
    pen.fill();
  }

  private draw(): void {
    if (!this.layout) return;
    const { crowded } = this;
    const falloff = this.layout.width < PHONE ? 1.5 : 5;
    // The light spreads out from the picture until it covers the whole crowd.
    const spread = (from: number, to: number): number => from + (to - from) * crowded;
    this.renderer.draw({
      rows: Math.round(this.layout.height / 5),
      trouble: this.trouble,
      time: reducedMotion.matches ? 1 : (performance.now() / 1000) % 600,
      crowded,
      hand: this.game ? [0, 0, 0] : this.hand,
      lamp: [spread(this.lamp[0], 0.5), spread(this.lamp[1], 0.5), spread(falloff, 0.1)],
    });
  }

  /** Starts the loop. It stops by itself once everything has settled. */
  private wake(): void {
    if (this.frame !== null) return;
    let last = performance.now();
    const loop = (now: number): void => {
      this.frame = null;
      const elapsed = now - last;
      // Thirty frames a second suits the look, and following a hand or a ball needs them all.
      if (elapsed > (this.game || this.held ? 0 : 30)) {
        last = now;
        if (!this.advance(now, elapsed)) return;
      }
      if (!this.listeners.signal.aborted) this.frame = requestAnimationFrame(loop);
    };
    this.frame = requestAnimationFrame(loop);
  }

  /** Moves everything on by one frame, and says whether there is more to do. */
  private advance(now: number, elapsed: number): boolean {
    // A gap of a second or more is a page that was asleep, which says nothing about the machine.
    if (elapsed > 90 && elapsed < 1000) this.slowness += elapsed;
    else if (elapsed <= 90 && this.slowness <= TOO_SLOW) {
      this.slowness = Math.max(0, this.slowness - elapsed);
    }
    const seconds = Math.min(0.05, Math.max(0, elapsed) / 1000);

    // The answer can change while the page is open, so whatever is moving by itself stops here.
    const { still } = this;
    if (still && !this.game) this.flyingSince = this.leader = null;
    if (still && this.performance) {
      this.picture = this.performance.next;
      this.performance = null;
    }
    this.trouble *= Math.exp(-seconds * 4.6);
    if (this.trouble < 0.015 || still) this.trouble = 0;
    this.hand[2] *= Math.exp(-seconds * 2.2);
    if (this.hand[2] < 0.02 || still) this.hand[2] = 0;

    this.advancePerformance(now);
    if (!this.held) this.springBack(seconds);
    const lampMoving = this.followPointer(seconds);
    if (this.game && this.layout) this.advanceGame(this.game, this.layout, seconds);
    this.paint();
    this.draw();

    return Boolean(
      lampMoving ||
      this.trouble ||
      this.hand[2] ||
      this.performance ||
      this.game ||
      this.flyingSince !== null ||
      this.held ||
      this.offset.x ||
      this.offset.y,
    );
  }

  private advancePerformance(now: number): void {
    if (!this.performance) return;
    const { name, startedAt, next } = this.performance;
    this.performance.progress = (now - startedAt) / performances[name];
    if (this.performance.progress < 1) return;
    this.performance = null;
    this.picture = next;
    this.trouble = 0.7;
    this.rest(900);
  }

  private advanceGame(game: BallGame, layout: BandLayout, seconds: number): void {
    const { outcome, struck } = stepBallGame(game, layout, this.crowd, seconds);
    if (struck && !this.still) this.trouble = Math.max(this.trouble, 0.16);
    if (outcome !== 'playing') this.stopGame(outcome === 'won');
  }

  /** Lets go of the picture and it wobbles home. */
  private springBack(seconds: number): void {
    const { offset } = this;
    offset.velocityX += (-offset.x * 130 - offset.velocityX * 11) * seconds;
    offset.velocityY += (-offset.y * 130 - offset.velocityY * 11) * seconds;
    offset.x += offset.velocityX * seconds;
    offset.y += offset.velocityY * seconds;
    const settled =
      Math.abs(offset.x) + Math.abs(offset.y) < 0.4 &&
      Math.abs(offset.velocityX) + Math.abs(offset.velocityY) < 4;
    if (settled) this.offset = { x: 0, y: 0, velocityX: 0, velocityY: 0 };
  }

  private followPointer(seconds: number): boolean {
    const [x, y] = this.near ?? this.lampRest;
    const far = Math.abs(x - this.lamp[0]) + Math.abs(y - this.lamp[1]);
    if (far < 0.002) {
      this.lamp = [x, y];
      return false;
    }
    const pull = 1 - Math.exp(-seconds * 7);
    this.lamp = [
      this.lamp[0] + (x - this.lamp[0]) * pull,
      this.lamp[1] + (y - this.lamp[1]) * pull,
    ];
    return true;
  }
}
