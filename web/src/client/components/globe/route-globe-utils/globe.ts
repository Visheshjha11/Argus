import { LAND_MASK_B64 } from "./landMask";

export type Vec3 = [number, number, number];

const RAD = Math.PI / 180;
const MW = 360;
const MH = 180;

let mask: Uint8Array | null = null;

function getMask(): Uint8Array {
  if (!mask) {
    const bin = atob(LAND_MASK_B64);
    mask = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) mask[i] = bin.charCodeAt(i);
  }
  return mask;
}

function isLand(lonDeg: number, latDeg: number): boolean {
  const m = getMask();
  const x = Math.min(MW - 1, Math.max(0, Math.floor(lonDeg + 180)));
  const y = Math.min(MH - 1, Math.max(0, Math.floor(90 - latDeg)));
  const i = y * MW + x;
  return ((m[i >> 3] >> (i & 7)) & 1) === 1;
}

/** Longitude/latitude in degrees to a unit vector (z points at lon 0, lat 0). */
export function toVec(lon: number, lat: number): Vec3 {
  const lo = lon * RAD;
  const la = lat * RAD;
  return [Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo)];
}

/** Spin the sphere so longitude `yaw` faces the viewer, then tip it by `tilt`. z > 0 is the near side. */
export function rotate(v: Vec3, yaw: number, tilt: number): Vec3 {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const ct = Math.cos(tilt);
  const st = Math.sin(tilt);
  const x1 = v[0] * cy - v[2] * sy;
  const z1 = v[0] * sy + v[2] * cy;
  return [x1, v[1] * ct - z1 * st, v[1] * st + z1 * ct];
}

/** Great-circle interpolation between two unit vectors. */
export function slerp(a: Vec3, b: Vec3, t: number): Vec3 {
  const d = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  const w = Math.acos(d);
  if (w < 1e-6) return a;
  const s = Math.sin(w);
  const k1 = Math.sin((1 - t) * w) / s;
  const k2 = Math.sin(t * w) / s;
  return [a[0] * k1 + b[0] * k2, a[1] * k1 + b[1] * k2, a[2] * k1 + b[2] * k2];
}

/** Evenly spread points on the sphere (Fibonacci lattice), keeping only those that fall on land. Flat xyz array. */
export function landDots(count: number): Float32Array {
  const keep: number[] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * (i + 0.5)) / count;
    const rad = Math.sqrt(1 - y * y);
    const th = i * golden;
    const x = Math.sin(th) * rad;
    const z = Math.cos(th) * rad;
    const lat = Math.asin(y) / RAD;
    const lon = Math.atan2(x, z) / RAD;
    if (isLand(lon, lat)) keep.push(x, y, z);
  }
  return Float32Array.from(keep);
}

export interface GlobeView {
  cx: number;
  cy: number;
  r: number;
  yaw: number;
  tilt: number;
}

const ALPHAS = [0.1, 0.3, 0.52, 0.76, 1];
const cache = new WeakMap<Float32Array, Float32Array[]>();

/** Fully transparent version of any CSS color, so gradients fade without a grey fringe. */
function clearOf(ctx: CanvasRenderingContext2D, color: string): string {
  ctx.fillStyle = color;
  const s = String(ctx.fillStyle);
  if (s.startsWith("#") && s.length === 7) {
    const n = parseInt(s.slice(1), 16);
    return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, 0)`;
  }
  return s.replace(/,\s*[\d.]+\)$/, ", 0)");
}

export function drawGlobe(
  ctx: CanvasRenderingContext2D,
  dots: Float32Array,
  view: GlobeView,
  color: string,
  size: number,
  glow: string,
): void {
  const { cx, cy, r, yaw, tilt } = view;

  const halo = ctx.createRadialGradient(cx, cy, r * 0.9, cx, cy, r * 1.5);
  halo.addColorStop(0, glow);
  halo.addColorStop(1, clearOf(ctx, glow));
  ctx.globalAlpha = 1;
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.5, 0, Math.PI * 2);
  ctx.fill();

  const body = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
  body.addColorStop(0, "rgba(120, 170, 235, 0.10)");
  body.addColorStop(1, "rgba(6, 12, 26, 0.55)");
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  const n = dots.length / 3;
  let bufs = cache.get(dots);
  if (!bufs) {
    bufs = ALPHAS.map(() => new Float32Array(n * 2));
    cache.set(dots, bufs);
  }
  const counts = [0, 0, 0, 0, 0];
  const cyaw = Math.cos(yaw);
  const syaw = Math.sin(yaw);
  const ct = Math.cos(tilt);
  const st = Math.sin(tilt);
  for (let i = 0; i < n; i++) {
    const x0 = dots[i * 3];
    const y0 = dots[i * 3 + 1];
    const z0 = dots[i * 3 + 2];
    const x1 = x0 * cyaw - z0 * syaw;
    const z1 = x0 * syaw + z0 * cyaw;
    const y1 = y0 * ct - z1 * st;
    const z2 = y0 * st + z1 * ct;
    const b = z2 <= 0 ? 0 : 1 + Math.min(3, Math.floor(z2 * 4));
    const buf = bufs[b];
    buf[counts[b]++] = cx + x1 * r;
    buf[counts[b]++] = cy - y1 * r;
  }
  ctx.fillStyle = color;
  for (let b = 0; b < ALPHAS.length; b++) {
    const s = b === 0 ? size * 0.75 : size;
    const buf = bufs[b];
    ctx.globalAlpha = ALPHAS[b];
    for (let k = 0; k < counts[b]; k += 2) ctx.fillRect(buf[k] - s / 2, buf[k + 1] - s / 2, s, s);
  }

  ctx.globalAlpha = 0.22;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;
}
