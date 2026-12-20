import * as THREE from 'three';
import { BoostPadDef, JumpRampDef, TrackDef, TrackZoneType } from '../types/game';

export interface TrackFrame {
  s: number;
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
  bank: number;
  halfWidth: number;
  curvature: number;
  zone: TrackZoneType;
}

export interface RampQueryResult {
  height: number;
  slope: number;
  onRamp: boolean;
}

const WORLD_UP = new THREE.Vector3(0, 1, 0);
const LUT_SIZE = 800;

export class TrackSpline {
  readonly def: TrackDef;
  readonly curve: THREE.CatmullRomCurve3;
  readonly totalLength: number;
  readonly samples: TrackFrame[] = [];
  readonly lutSize = LUT_SIZE;
  readonly boostPadsResolved: Array<BoostPadDef & { s: number }> = [];
  readonly jumpRampsResolved: Array<JumpRampDef & { sStart: number }> = [];

  private readonly cpTValues: number[] = [];
  private readonly cpArcLengths: number[] = [];

  constructor(def: TrackDef) {
    this.def = def;
    const pts = def.controlPoints.map((cp) => new THREE.Vector3(cp.x, cp.y, cp.z));
    this.curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5);
    this.totalLength = this.curve.getLength();

    const cpCount = def.controlPoints.length;
    for (let i = 0; i < cpCount; i++) {
      const t = i / cpCount;
      this.cpTValues.push(t);
      // Approximate exact arc-length at control point u via curve's internal lookup
      this.cpArcLengths.push(this.getArcLengthAtU(t));
    }

    // Build uniform arc-length sample LUT
    for (let i = 0; i < LUT_SIZE; i++) {
      const s = (i / LUT_SIZE) * this.totalLength;
      const u = s / this.totalLength;
      const position = this.curve.getPointAt(u);
      const tangent = this.curve.getTangentAt(u).normalize();

      const { bankDeg, halfWidth, zone } = this.interpolateControlProps(s);
      const bank = THREE.MathUtils.degToRad(bankDeg);

      // Right-handed track basis: tangent × worldUp = flatRight
      const flatRight = new THREE.Vector3().crossVectors(tangent, WORLD_UP);
      if (flatRight.lengthSq() < 1e-6) {
        flatRight.set(1, 0, 0);
      } else {
        flatRight.normalize();
      }
      const flatUp = new THREE.Vector3().crossVectors(flatRight, tangent).normalize();

      const cosB = Math.cos(bank);
      const sinB = Math.sin(bank);
      const right = flatRight.clone().multiplyScalar(cosB).addScaledVector(flatUp, sinB).normalize();
      const up = flatUp.clone().multiplyScalar(cosB).addScaledVector(flatRight, -sinB).normalize();

      this.samples.push({
        s,
        position,
        tangent,
        right,
        up,
        bank,
        halfWidth,
        curvature: 0,
        zone,
      });
    }

    // Compute signed horizontal curvature (positive = turning right toward +right)
    const ds = this.totalLength / LUT_SIZE;
    const span = 2; // smooth slightly over ±2 samples
    const tempDelta = new THREE.Vector3();
    for (let i = 0; i < LUT_SIZE; i++) {
      const prev = this.samples[(i - span + LUT_SIZE) % LUT_SIZE];
      const next = this.samples[(i + span) % LUT_SIZE];
      const curr = this.samples[i];
      tempDelta.subVectors(next.tangent, prev.tangent);
      // Project change in tangent onto horizontal right vector
      const proj = tempDelta.dot(curr.right);
      curr.curvature = proj / (2 * span * ds);
    }

    // Smooth curvature slightly with a 3-tap pass for buttery visual warnings & AI
    const rawCurv = this.samples.map((f) => f.curvature);
    for (let i = 0; i < LUT_SIZE; i++) {
      const c0 = rawCurv[(i - 2 + LUT_SIZE) % LUT_SIZE];
      const c1 = rawCurv[(i - 1 + LUT_SIZE) % LUT_SIZE];
      const c2 = rawCurv[i];
      const c3 = rawCurv[(i + 1) % LUT_SIZE];
      const c4 = rawCurv[(i + 2) % LUT_SIZE];
      this.samples[i].curvature = (c0 + 2 * c1 + 3 * c2 + 2 * c3 + c4) / 9;
    }

    for (const bp of def.boostPads) {
      this.boostPadsResolved.push({ ...bp, s: this.wrapS(bp.sRatio * this.totalLength) });
    }
    for (const jr of def.jumpRamps) {
      this.jumpRampsResolved.push({ ...jr, sStart: this.wrapS(jr.sStartRatio * this.totalLength) });
    }
  }

  wrapS(s: number): number {
    const L = this.totalLength;
    const m = s % L;
    return m < 0 ? m + L : m;
  }

  signedDeltaS(fromS: number, toS: number): number {
    const L = this.totalLength;
    let delta = this.wrapS(toS) - this.wrapS(fromS);
    if (delta > L * 0.5) delta -= L;
    if (delta < -L * 0.5) delta += L;
    return delta;
  }

  sampleAt(s: number, out?: TrackFrame): TrackFrame {
    const ws = this.wrapS(s);
    const fIdx = (ws / this.totalLength) * LUT_SIZE;
    const i0 = Math.floor(fIdx) % LUT_SIZE;
    const i1 = (i0 + 1) % LUT_SIZE;
    const t = fIdx - Math.floor(fIdx);

    const a = this.samples[i0];
    const b = this.samples[i1];

    const res: TrackFrame = out ?? {
      s: ws,
      position: new THREE.Vector3(),
      tangent: new THREE.Vector3(),
      right: new THREE.Vector3(),
      up: new THREE.Vector3(),
      bank: 0,
      halfWidth: 10,
      curvature: 0,
      zone: a.zone,
    };

    res.s = ws;
    res.position.lerpVectors(a.position, b.position, t);
    res.tangent.lerpVectors(a.tangent, b.tangent, t).normalize();
    res.bank = a.bank + (b.bank - a.bank) * t;
    res.halfWidth = a.halfWidth + (b.halfWidth - a.halfWidth) * t;
    res.curvature = a.curvature + (b.curvature - a.curvature) * t;
    res.zone = t < 0.5 ? a.zone : b.zone;

    // Re-orthonormalize strictly right-handed
    const flatRight = _tmpFlatRight.crossVectors(res.tangent, WORLD_UP);
    if (flatRight.lengthSq() < 1e-6) {
      flatRight.set(1, 0, 0);
    } else {
      flatRight.normalize();
    }
    const flatUp = _tmpFlatUp.crossVectors(flatRight, res.tangent).normalize();
    const cosB = Math.cos(res.bank);
    const sinB = Math.sin(res.bank);
    res.right.copy(flatRight).multiplyScalar(cosB).addScaledVector(flatUp, sinB).normalize();
    res.up.copy(flatUp).multiplyScalar(cosB).addScaledVector(flatRight, -sinB).normalize();

    return res;
  }

  worldPositionAt(s: number, d: number, h: number, out = new THREE.Vector3()): THREE.Vector3 {
    const frame = this.sampleAt(s, _tmpFrame);
    return out
      .copy(frame.position)
      .addScaledVector(frame.right, d)
      .addScaledVector(frame.up, h);
  }

  getRampHeightAt(s: number, d: number): RampQueryResult {
    const ws = this.wrapS(s);
    for (const ramp of this.jumpRampsResolved) {
      const ds = this.signedDeltaS(ramp.sStart, ws);
      if (ds >= 0 && ds <= ramp.length) {
        const dMin = ramp.dMin ?? -999;
        const dMax = ramp.dMax ?? 999;
        if (d >= dMin && d <= dMax) {
          const u = ds / ramp.length;
          // Smooth upward ski-jump curve with steep launch lip near u=1
          const height = ramp.height * Math.pow(u, 1.45);
          const slope = (ramp.height * 1.45 * Math.pow(Math.max(u, 0.02), 0.45)) / ramp.length;
          return { height, slope, onRamp: true };
        }
      }
    }
    return { height: 0, slope: 0, onRamp: false };
  }

  getBoostPadIndexAt(s: number, d: number): number {
    const ws = this.wrapS(s);
    for (let i = 0; i < this.boostPadsResolved.length; i++) {
      const bp = this.boostPadsResolved[i];
      const ds = this.signedDeltaS(bp.s, ws);
      if (Math.abs(ds) <= bp.length * 0.5 && Math.abs(d - bp.d) <= bp.width * 0.5 + 0.9) {
        return i;
      }
    }
    return -1;
  }

  isOnBoostPad(s: number, d: number): BoostPadDef | null {
    const idx = this.getBoostPadIndexAt(s, d);
    return idx >= 0 ? this.boostPadsResolved[idx] : null;
  }

  getUpcomingCorner(
    s: number,
    lookAheadStart = 28,
    lookAheadEnd = 135
  ): { direction: -1 | 0 | 1; severity: number; signedPeak: number } {
    let peakAbs = 0;
    let signedPeak = 0;
    const step = 10;
    for (let dist = lookAheadStart; dist <= lookAheadEnd; dist += step) {
      const f = this.sampleAt(s + dist, _tmpFrame);
      const absC = Math.abs(f.curvature);
      if (absC > peakAbs) {
        peakAbs = absC;
        signedPeak = f.curvature;
      }
    }
    // Curvature threshold ~0.0065 => radius ~150m
    if (peakAbs < 0.0062) {
      return { direction: 0, severity: 0, signedPeak: 0 };
    }
    const severity = THREE.MathUtils.clamp((peakAbs - 0.0062) / 0.011, 0, 1);
    return {
      direction: signedPeak >= 0 ? 1 : -1,
      severity,
      signedPeak,
    };
  }

  getMinDistanceXZToTrack(x: number, z: number): { dist: number; halfWidth: number } {
    let minDistSq = Infinity;
    let bestHalfWidth = 10;
    // Step by 4 for fast city placement rejection (~10m resolution)
    for (let i = 0; i < LUT_SIZE; i += 4) {
      const f = this.samples[i];
      const dx = x - f.position.x;
      const dz = z - f.position.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < minDistSq) {
        minDistSq = dSq;
        bestHalfWidth = f.halfWidth;
      }
    }
    return { dist: Math.sqrt(minDistSq), halfWidth: bestHalfWidth };
  }

  private getArcLengthAtU(targetT: number): number {
    // Convert CatmullRom parameter t (uniform knot ratio) into arc length by fine integration
    const steps = 600;
    let len = 0;
    let prev = this.curve.getPoint(0);
    const limit = Math.max(1, Math.round(targetT * steps));
    for (let i = 1; i <= limit; i++) {
      const t = (i / steps);
      const curr = this.curve.getPoint(t);
      len += curr.distanceTo(prev);
      prev = curr;
    }
    // Scale by exact total length ratio to stay tightly aligned with getPointAt()
    let fullLen = len;
    for (let i = limit + 1; i <= steps; i++) {
      const curr = this.curve.getPoint(i / steps);
      fullLen += curr.distanceTo(prev);
      prev = curr;
    }
    return fullLen > 0 ? (len / fullLen) * this.totalLength : 0;
  }

  private interpolateControlProps(s: number): {
    bankDeg: number;
    halfWidth: number;
    zone: TrackZoneType;
  } {
    const cps = this.def.controlPoints;
    const n = cps.length;
    const ws = this.wrapS(s);

    let segIdx = n - 1;
    for (let i = 0; i < n; i++) {
      const s0 = this.cpArcLengths[i];
      const s1 = i + 1 < n ? this.cpArcLengths[i + 1] : this.totalLength;
      if (ws >= s0 && ws < s1) {
        segIdx = i;
        break;
      }
    }

    const nextIdx = (segIdx + 1) % n;
    const s0 = this.cpArcLengths[segIdx];
    const s1 = nextIdx === 0 ? this.totalLength : this.cpArcLengths[nextIdx];
    const span = Math.max(1e-3, s1 - s0);
    const localT = THREE.MathUtils.clamp((ws - s0) / span, 0, 1);
    // Smoothstep easing for banking & width transitions
    const smoothT = localT * localT * (3 - 2 * localT);

    const a = cps[segIdx];
    const b = cps[nextIdx];

    return {
      bankDeg: a.bankDeg + (b.bankDeg - a.bankDeg) * smoothT,
      halfWidth: a.halfWidth + (b.halfWidth - a.halfWidth) * smoothT,
      zone: a.zone,
    };
  }

  getZoneTransitions(): Array<{ s: number; from: TrackZoneType; to: TrackZoneType }> {
    const transitions: Array<{ s: number; from: TrackZoneType; to: TrackZoneType }> = [];
    for (let i = 0; i < LUT_SIZE; i++) {
      const prev = this.samples[(i - 1 + LUT_SIZE) % LUT_SIZE];
      const curr = this.samples[i];
      if (prev.zone !== curr.zone) {
        transitions.push({ s: curr.s, from: prev.zone, to: curr.zone });
      }
    }
    return transitions;
  }
}

const _tmpFlatRight = new THREE.Vector3();
const _tmpFlatUp = new THREE.Vector3();
const _tmpFrame: TrackFrame = {
  s: 0,
  position: new THREE.Vector3(),
  tangent: new THREE.Vector3(),
  right: new THREE.Vector3(),
  up: new THREE.Vector3(),
  bank: 0,
  halfWidth: 10,
  curvature: 0,
  zone: 'street',
};
