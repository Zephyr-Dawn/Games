import { ObstacleRuntimeState } from '../track/ObstacleSystem';
import { TrackSpline } from '../track/TrackSpline';
import { VehicleState } from '../types/game';

export class MinimapRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private minX = 0;
  private maxX = 1;
  private minZ = 0;
  private maxZ = 1;
  private scale = 1;
  private offsetX = 0;
  private offsetZ = 0;
  private spline: TrackSpline | null = null;

  constructor(size = 168) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = size;
    this.canvas.height = size;
    this.canvas.className = 'minimap-canvas';
    this.ctx = this.canvas.getContext('2d')!;
  }

  get element(): HTMLCanvasElement {
    return this.canvas;
  }

  setTrack(spline: TrackSpline): void {
    this.spline = spline;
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
    this.minX = minX;
    this.maxX = maxX;
    this.minZ = minZ;
    this.maxZ = maxZ;

    const pad = 18;
    const w = Math.max(1, maxX - minX);
    const h = Math.max(1, maxZ - minZ);
    this.scale = Math.min((this.canvas.width - pad * 2) / w, (this.canvas.height - pad * 2) / h);
    this.offsetX = (this.canvas.width - w * this.scale) * 0.5;
    this.offsetZ = (this.canvas.height - h * this.scale) * 0.5;
  }

  private toCanvas(x: number, z: number): [number, number] {
    return [
      this.offsetX + (x - this.minX) * this.scale,
      this.offsetZ + (z - this.minZ) * this.scale,
    ];
  }

  render(vehicles: VehicleState[], obstacles?: ObstacleRuntimeState[]): void {
    const spline = this.spline;
    if (!spline) return;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    // Draw track segments colored by zone
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    const step = 4;
    for (let i = 0; i < spline.lutSize; i += step) {
      const a = spline.samples[i];
      const b = spline.samples[(i + step) % spline.lutSize];
      const [x0, y0] = this.toCanvas(a.position.x, a.position.z);
      const [x1, y1] = this.toCanvas(b.position.x, b.position.z);
      ctx.strokeStyle =
        a.zone === 'maglev'
          ? '#d042ff'
          : a.zone === 'tunnel'
            ? '#3bf7ff'
            : 'rgba(130, 185, 220, 0.72)';
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }

    // Start/finish line marker
    const s0 = spline.samples[0];
    const [sx, sy] = this.toCanvas(s0.position.x, s0.position.z);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(sx, sy, 3.2, 0, Math.PI * 2);
    ctx.fill();

    // Active obstacle hazard dots (amber diamonds)
    if (obstacles) {
      ctx.fillStyle = '#f59e0b';
      for (const obs of obstacles) {
        if (obs.brokenTimer > 0) continue;
        const f = spline.sampleAt(obs.s);
        const wx = f.position.x + f.right.x * obs.currentD;
        const wz = f.position.z + f.right.z * obs.currentD;
        const [ox, oy] = this.toCanvas(wx, wz);
        ctx.save();
        ctx.translate(ox, oy);
        ctx.rotate(Math.PI / 4);
        ctx.fillRect(-2.1, -2.1, 4.2, 4.2);
        ctx.restore();
      }
    }

    // Rival dots
    for (const v of vehicles) {
      if (v.isPlayer) continue;
      const f = spline.sampleAt(v.s);
      const wx = f.position.x + f.right.x * v.d;
      const wz = f.position.z + f.right.z * v.d;
      const [px, py] = this.toCanvas(wx, wz);
      ctx.fillStyle = v.carSpec.primaryColor;
      ctx.beginPath();
      ctx.arc(px, py, 3.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player glowing directional chevron
    const player = vehicles.find((v) => v.isPlayer);
    if (player) {
      const f = spline.sampleAt(player.s);
      const wx = f.position.x + f.right.x * player.d;
      const wz = f.position.z + f.right.z * player.d;
      const [px, py] = this.toCanvas(wx, wz);
      const ang = Math.atan2(f.tangent.z, f.tangent.x);

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(ang);
      ctx.fillStyle = player.isOverdrive ? '#ff2a9d' : '#00ffea';
      ctx.shadowColor = ctx.fillStyle;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(7, 0);
      ctx.lineTo(-5, -4.5);
      ctx.lineTo(-2.5, 0);
      ctx.lineTo(-5, 4.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }
}
