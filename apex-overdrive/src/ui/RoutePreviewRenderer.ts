import { TrackSpline } from '../track/TrackSpline';
import { TrackDef } from '../types/game';

export interface TrackMetrics {
  lengthKm: string;
  maglevPct: number;
  cornerCount: number;
}

const splineCache = new Map<string, TrackSpline>();

export function getCachedTrackSpline(def: TrackDef): TrackSpline {
  let s = splineCache.get(def.id);
  if (!s) {
    s = new TrackSpline(def);
    splineCache.set(def.id, s);
  }
  return s;
}

export function getTrackMetrics(spline: TrackSpline): TrackMetrics {
  let magCount = 0;
  let cornerCount = 0;
  let inCorner = false;
  for (const f of spline.samples) {
    if (f.zone === 'maglev') magCount += 1;
    if (Math.abs(f.curvature) > 0.0068) {
      if (!inCorner) {
        cornerCount += 1;
        inCorner = true;
      }
    } else if (Math.abs(f.curvature) < 0.0042) {
      inCorner = false;
    }
  }
  return {
    lengthKm: (spline.totalLength / 1000).toFixed(2),
    maglevPct: Math.round((magCount / spline.lutSize) * 100),
    cornerCount,
  };
}

export function renderRoutePreview(
  canvas: HTMLCanvasElement,
  def: TrackDef,
  options?: { accent?: string; compact?: boolean }
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const spline = getCachedTrackSpline(def);
  const w = canvas.width;
  const h = canvas.height;
  const pad = options?.compact ? 12 : 18;

  ctx.clearRect(0, 0, w, h);

  // Subtle blueprint / radar grid background
  ctx.fillStyle = 'rgba(7, 13, 26, 0.78)';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(100, 150, 210, 0.09)';
  ctx.lineWidth = 1;
  const gridStep = options?.compact ? 18 : 24;
  for (let x = gridStep; x < w; x += gridStep) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = gridStep; y < h; y += gridStep) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const f of spline.samples) {
    if (f.position.x < minX) minX = f.position.x;
    if (f.position.x > maxX) maxX = f.position.x;
    if (f.position.z < minZ) minZ = f.position.z;
    if (f.position.z > maxZ) maxZ = f.position.z;
  }
  const spanX = Math.max(1, maxX - minX);
  const spanZ = Math.max(1, maxZ - minZ);
  const scale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanZ);
  const ox = (w - spanX * scale) * 0.5;
  const oz = (h - spanZ * scale) * 0.5;
  const map = (x: number, z: number): [number, number] => [ox + (x - minX) * scale, oz + (z - minZ) * scale];

  // Outer soft track halo
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = options?.compact ? 7 : 10;
  ctx.strokeStyle = 'rgba(56, 217, 245, 0.14)';
  ctx.beginPath();
  for (let i = 0; i <= spline.lutSize; i += 4) {
    const f = spline.samples[i % spline.lutSize];
    const [px, py] = map(f.position.x, f.position.z);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.stroke();

  // Zone-colored crisp centerline ribbon
  ctx.lineWidth = options?.compact ? 3.2 : 4.6;
  const step = 4;
  for (let i = 0; i < spline.lutSize; i += step) {
    const a = spline.samples[i];
    const b = spline.samples[(i + step) % spline.lutSize];
    const [x0, y0] = map(a.position.x, a.position.z);
    const [x1, y1] = map(b.position.x, b.position.z);
    ctx.strokeStyle =
      a.zone === 'maglev'
        ? '#a78bfa'
        : a.zone === 'tunnel'
          ? '#56f0d8'
          : def.biome === 'canyon'
            ? '#f59e0b'
            : '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }

  if (!options?.compact) {
    // Boost pad emerald dots
    ctx.fillStyle = '#10b981';
    for (const bp of spline.boostPadsResolved) {
      const f = spline.sampleAt(bp.s);
      const [bx, by] = map(f.position.x, f.position.z);
      ctx.beginPath();
      ctx.arc(bx, by, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Jump ramp cyan triangles
    ctx.fillStyle = '#38d9f5';
    for (const r of spline.jumpRampsResolved) {
      const f = spline.sampleAt(r.sStart);
      const [rx, ry] = map(f.position.x, f.position.z);
      ctx.beginPath();
      ctx.moveTo(rx, ry - 4);
      ctx.lineTo(rx - 3.5, ry + 3);
      ctx.lineTo(rx + 3.5, ry + 3);
      ctx.closePath();
      ctx.fill();
    }

    // Obstacle amber diamonds
    ctx.fillStyle = '#f59e0b';
    for (const obs of def.obstacles) {
      const f = spline.sampleAt(obs.sRatio * spline.totalLength);
      const [qx, qy] = map(f.position.x + f.right.x * obs.d * 0.6, f.position.z + f.right.z * obs.d * 0.6);
      ctx.save();
      ctx.translate(qx, qy);
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-1.8, -1.8, 3.6, 3.6);
      ctx.restore();
    }
  }

  // Start / Finish marker with directional arrow
  const s0 = spline.samples[0];
  const [sx, sy] = map(s0.position.x, s0.position.z);
  const ang = Math.atan2(s0.tangent.z, s0.tangent.x);
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(ang);
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = options?.accent ?? '#38d9f5';
  ctx.shadowBlur = 6;
  ctx.beginPath();
  ctx.moveTo(6, 0);
  ctx.lineTo(-4, -4);
  ctx.lineTo(-2, 0);
  ctx.lineTo(-4, 4);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}
