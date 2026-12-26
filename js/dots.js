// Every health center in the country as a point of light, for the start page.
// The graphics card moves the points, so 17,000 of them cost about as much as a photo.
import { loadPoints } from './national.js';

const rad = (degrees) => (degrees * Math.PI) / 180;

/** The Albers map, the usual shape for drawing the United States. Answers in Earth radii, y pointing down. */
function albers(south, north, middle, base) {
  const n = (Math.sin(rad(south)) + Math.sin(rad(north))) / 2;
  const c = Math.cos(rad(south)) ** 2 + 2 * n * Math.sin(rad(south));
  const reach = (lat) => Math.sqrt(c - 2 * n * Math.sin(rad(lat))) / n;
  const zero = reach(base);
  return (lat, lng) => {
    const turn = n * rad(lng - middle);
    return [reach(lat) * Math.sin(turn), reach(lat) * Math.cos(turn) - zero];
  };
}
const lower48 = albers(29.5, 45.5, -96, 38.2);
const alaska = albers(55, 65, -154, 62);
const hawaii = albers(8, 18, -157, 20.6);
const caribbean = albers(8, 18, -66, 18.2);
const PACIFIC = new Set(['GU', 'MP', 'AS', 'FM', 'MH', 'PW']);

/** Alaska, Hawaii, and the islands sit below the other states, as they do on most maps of the country. */
export function project(code, lat, lng) {
  if (code === 'AK') { const [x, y] = alaska(lat, lng > 0 ? lng - 360 : lng); return [x * 0.35 - 0.315, y * 0.35 + 0.215]; }
  if (code === 'HI') { const [x, y] = hawaii(lat, lng); return [x - 0.19, y + 0.235]; }
  if (code === 'PR' || code === 'VI') { const [x, y] = caribbean(lat, lng); return [x + 0.33, y + 0.235]; }
  if (PACIFIC.has(code)) return [-0.44 + (((lng + 360) % 360) - 134) / 700, 0.285 - lat / 700];
  return lower48(lat, lng);
}

const VERTEX = `
attribute vec2 home; attribute vec3 seed;
uniform vec2 view, middle, cam; uniform float gather, time, zoom, scale, size;
varying float light;
void main() {
  float late = clamp((home.x + .46) * .62 + seed.z * .14, 0., .72);
  float p = clamp((gather - late) / .28, 0., 1.);
  p = 1. - pow(1. - p, 3.);
  float a = seed.x * 6.2832 + time * .06 + (1. - p) * 2.4;
  float r = .1 + .62 * sqrt(seed.y);
  vec2 at = (mix(vec2(cos(a) * r * 1.25, sin(a) * r * .6), home, p) - cam) * zoom;
  vec2 spot = (middle + at * scale) / view * 2. - 1.;
  gl_Position = vec4(spot.x, -spot.y, 0., 1.);
  float landing = p * (1. - p) * 4.;
  gl_PointSize = size * (1. + landing * 1.3 + .35 * seed.z);
  light = mix(.35, .8, p) + landing * .5 + .25 * sin(time * (1. + seed.y * 2.) + seed.x * 40.);
}`;
const FRAGMENT = `
precision mediump float; varying float light;
void main() {
  float d = length(gl_PointCoord - .5) * 2.;
  float glow = smoothstep(1., .15, d);
  gl_FragColor = vec4(mix(vec3(.36, .72, 1.), vec3(1.), glow * glow) * glow * light, glow * light);
}`;

/** Resolves to { draw, resize, find }, or null if the points or the graphics card are missing. */
export async function createDots(canvas) {
  const points = await loadPoints();
  const homes = new Float32Array(points.length * 2);
  points.forEach((p, i) => homes.set(project(p.code, p.lat, p.lng), i * 2));

  /** The place closest to a spot, as the way there on this map: [across, down]. */
  const find = (lat, lng) => {
    const [x, y] = project('', lat, lng);
    let best = [0, 0];
    let least = Infinity;
    for (let i = 0; i < homes.length; i += 2) {
      const far = Math.hypot(homes[i] - x, homes[i + 1] - y);
      if (far < least) { least = far; best = [homes[i] - x, homes[i + 1] - y]; }
    }
    return { at: [x, y], way: best, far: least };
  };

  let W = 0;
  let H = 0;
  let ratio = 1;
  const resize = () => {
    ratio = Math.min(2, devicePixelRatio || 1);
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    canvas.width = Math.round(W * ratio);
    canvas.height = Math.round(H * ratio);
  };
  /** How many pixels one Earth radius takes, so that the country fills the space it has. */
  const scale = () => Math.min(W / 0.96, (H * 0.68) / 0.62);
  const middle = () => (W < 760 || W < H ? [W / 2, H * 0.56] : [W * 0.6, H * 0.61]);

  const gl = canvas.getContext('webgl', { alpha: true, antialias: false, powerPreference: 'low-power' });
  if (!gl) {
    const flat = canvas.getContext('2d');
    if (!flat) return null;
    return {
      find, resize, scale, middle, still: true,
      draw() {
        flat.setTransform(ratio, 0, 0, ratio, 0, 0);
        flat.clearRect(0, 0, W, H);
        flat.fillStyle = 'rgb(142 205 255 / .6)';
        const [mx, my] = middle();
        for (let i = 0; i < homes.length; i += 2) flat.fillRect(mx + homes[i] * scale(), my + homes[i + 1] * scale(), 1.4, 1.4);
      },
    };
  }

  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  const feed = (name, data, width) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const spot = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(spot);
    gl.vertexAttribPointer(spot, width, gl.FLOAT, false, 0, 0);
  };
  feed('home', homes, 2);
  feed('seed', Float32Array.from({ length: points.length * 3 }, () => Math.random()), 3);
  const at = Object.fromEntries(['view', 'middle', 'cam', 'gather', 'time', 'zoom', 'scale', 'size'].map((n) => [n, gl.getUniformLocation(program, n)]));
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  return {
    find, resize, scale, middle,
    /** gather: 0 is a cloud, 1 is the country. zoom: 1 shows all of it. cam: what the middle of the view looks at. */
    draw({ gather = 1, zoom = 1, cam = [0, 0], time = 0 } = {}) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(at.view, W, H);
      gl.uniform2f(at.middle, ...middle());
      gl.uniform2f(at.cam, ...cam);
      gl.uniform1f(at.gather, gather);
      gl.uniform1f(at.time, time);
      gl.uniform1f(at.zoom, zoom);
      gl.uniform1f(at.scale, scale());
      gl.uniform1f(at.size, (W < 760 ? 1.9 : 2.6) * ratio * (1 + Math.log2(zoom) * 0.42));
      gl.drawArrays(gl.POINTS, 0, points.length);
    },
  };
}
