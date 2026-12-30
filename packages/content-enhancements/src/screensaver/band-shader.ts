/**
 * The light in the band: a fragment shader that prints the picture as horizontal scan lines and
 * bends it like an old lens, so white splits into color toward the edges. The picture arrives as a
 * texture whose red channel is printed in lines and whose green channel is solid; the words arrive
 * as a second texture and are never broken into lines.
 */

/** How strongly a page's band bends light. The home page bends more than the pages you read. */
export type Look = {
  /** The lens, for one large picture and for a crowd of small ones. */
  spread: { picture: number; crowd: number };
  /** How bright a line is away from the light, and how much the light adds. */
  light: { base: number; lamp: number };
  /** The even split in color across the whole picture. */
  fringe: number;
  /** How thick a line is: `value * gain + offset`. */
  ink: { gain: number; offset: number };
  /** The lens and the even split for the words. */
  words: { spread: number; fringe: number };
};

export const homeLook: Look = {
  spread: { picture: 0.1, crowd: 0.035 },
  light: { base: 0.5, lamp: 0.42 },
  fringe: 0.0026,
  ink: { gain: 0.8, offset: 0.03 },
  words: { spread: 0.036, fringe: 0.0011 },
};

export const pageLook: Look = {
  spread: { picture: 0.022, crowd: 0.022 },
  light: { base: 0.72, lamp: 0.26 },
  fringe: 0.0009,
  ink: { gain: 0.86, offset: 0.06 },
  words: { spread: 0.019, fringe: 0.001 },
};

const number = (value: number): string => value.toFixed(5);

const vertexSource = `
attribute vec2 corner;
void main() { gl_Position = vec4(corner, 0., 1.); }
`;

const fragmentSource = (look: Look): string => `
precision highp float;
uniform sampler2D picture, words;
uniform vec2 size;
uniform float rows, trouble, time, crowded;
uniform vec3 hand, lamp;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

vec3 pictureAt(vec2 p) {
  return p.x < 0. || p.x > 1. || p.y < 0. || p.y > 1. ? vec3(0.) : texture2D(picture, p).rgb;
}

void main() {
  vec2 uv = gl_FragCoord.xy / size;
  uv.y = 1. - uv.y;
  vec2 center = uv - .5;
  float beat = floor(time * 14.), row = floor(uv.y * rows), slab = floor(uv.y * rows / 6.);
  float wide = size.x / size.y;

  // Bad tracking: rows slip sideways near the pointer, and whole slabs jump when the picture changes.
  float near = hand.z * exp(-pow((uv.y - hand.y) * 7., 2.)) * exp(-pow((uv.x - hand.x) * 2.2, 2.));
  float torn = clamp(trouble + near * .3, 0., 1.);
  float slip = (hash(vec2(row, beat)) - .5) * step(1. - torn * .75, hash(vec2(row * 1.7, beat + 3.))) * torn * .06
    + (hash(vec2(slab, beat + 9.)) - .5) * step(1. - trouble * .8, hash(vec2(slab, beat))) * trouble * .14;
  vec2 q = uv + vec2(slip + near * .010 * sin(uv.y * 34. + time * 8.), 0.);

  float spread = mix(${number(look.spread.picture)}, ${number(look.spread.crowd)}, crowded) + torn * .05;
  float bend = dot(center, center);
  vec2 toward = (uv - lamp.xy) * vec2(wide, 1.);
  float lit = ${number(look.light.base)} + ${number(look.light.lamp)} * exp(-dot(toward, toward) * lamp.z * .55);

  // Walk across the spectrum, bending each color by a different amount.
  vec3 sum = vec3(0.), total = vec3(0.), name = vec3(0.);
  float core = 0.;
  for (int i = 0; i < 21; i++) {
    float t = float(i) / 10. - 1.;
    vec3 weight = vec3(smoothstep(-.35, .75, t), 1. - smoothstep(0., .95, abs(t)), smoothstep(-.35, .75, -t));
    vec2 p = .5 + (q - .5) * (1. - t * spread * dot(q - .5, q - .5) * 2.4);
    p.x += t * (torn * .010 + ${number(look.fringe)});
    vec3 found = pictureAt(p);
    float value = found.r * lit;
    float phase = abs(fract(uv.y * rows) - .5) * 2., soft = rows * 1.5 / size.y;
    float ink = value < .03 ? 0. : smoothstep(phase - soft, phase + soft, value * ${number(look.ink.gain)} + ${number(look.ink.offset)}) * (.5 + .55 * value);
    sum += weight * max(ink, found.g);
    total += weight;
    if (i == 10) core = max(ink * .75, found.g);
    vec2 n = .5 + center * (1. - t * ${number(look.words.spread)} * bend * 2.4);
    n.x += t * (${number(look.words.fringe)} + trouble * .006);
    name += weight * texture2D(words, n).r;
  }

  vec3 color = max(sum / total * 1.2, vec3(core * .94));
  color = max(color, max(name / total, vec3(texture2D(words, uv).r)));
  float grain = hash(floor(gl_FragCoord.xy / 2.) + floor(time * 14.) * 7.);
  color += pow(grain, 7.) * (.07 + trouble * .35);
  gl_FragColor = vec4(mix(vec3(.027), vec3(1.), clamp(color, 0., 1.)), 1.);
}
`;

export type Frame = {
  rows: number;
  trouble: number;
  /** In seconds. Hold it still for someone who asked for less motion. */
  time: number;
  /** 0 for one large picture, 1 for a crowd, and in between while one becomes the other. */
  crowded: number;
  /** The pointer's position from 0 to 1, and how strongly the picture answers it. */
  hand: readonly [number, number, number];
  /** The light's position from 0 to 1, and how tightly it falls off. */
  lamp: readonly [number, number, number];
};

export type BandRenderer = {
  /** True when the browser has no graphics card to draw with and does every pixel on the processor. */
  software: boolean;
  setPicture: (source: HTMLCanvasElement) => void;
  setWords: (source: HTMLCanvasElement) => void;
  draw: (frame: Frame) => void;
  destroy: () => void;
};

const compile = (gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null => {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  // A lost context fails every call too, and that is not a mistake in the shader.
  if (!gl.isContextLost()) console.error(gl.getShaderInfoLog(shader));
  return null;
};

/** Whether a WebGL renderer's name is one of the browsers' fallbacks for a missing graphics card. */
export const isSoftwareRenderer = (name: string): boolean =>
  /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);

const rendererName = (gl: WebGLRenderingContext): string => {
  const details = gl.getExtension('WEBGL_debug_renderer_info');
  return String(gl.getParameter(details ? details.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
};

/** Returns null where WebGL is missing or refuses the shader, and the page keeps its plain title. */
export const createBandRenderer = (canvas: HTMLCanvasElement, look: Look): BandRenderer | null => {
  const gl = canvas.getContext('webgl', { antialias: false });
  if (!gl) return null;

  const vertex = compile(gl, gl.VERTEX_SHADER, vertexSource);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentSource(look));
  const program = gl.createProgram();
  if (!vertex || !fragment || !program) return null;
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);

  // One triangle large enough to cover the canvas.
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, 'corner');
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);

  const at = (name: string): WebGLUniformLocation | null => gl.getUniformLocation(program, name);
  const uniforms = {
    size: at('size'),
    rows: at('rows'),
    trouble: at('trouble'),
    time: at('time'),
    crowded: at('crowded'),
    hand: at('hand'),
    lamp: at('lamp'),
  };

  for (const [unit, name] of ['picture', 'words'].entries()) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(at(name), unit);
  }

  const upload = (unit: number, source: HTMLCanvasElement): void => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source);
  };

  return {
    software: isSoftwareRenderer(rendererName(gl)),
    setPicture: (source) => upload(0, source),
    setWords: (source) => upload(1, source),
    draw(frame) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uniforms.size, canvas.width, canvas.height);
      gl.uniform1f(uniforms.rows, frame.rows);
      gl.uniform1f(uniforms.trouble, frame.trouble);
      gl.uniform1f(uniforms.time, frame.time);
      gl.uniform1f(uniforms.crowded, frame.crowded);
      gl.uniform3f(uniforms.hand, ...frame.hand);
      gl.uniform3f(uniforms.lamp, ...frame.lamp);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    // Browsers keep only a handful of contexts, and each page visited makes a new one.
    destroy: () => gl.getExtension('WEBGL_lose_context')?.loseContext(),
  };
};
