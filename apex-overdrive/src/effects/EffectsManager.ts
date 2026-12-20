import * as THREE from 'three';
import { TrackSpline } from '../track/TrackSpline';
import { VehicleState } from '../types/game';

interface Particle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  size: number;
  color: THREE.Color;
}

const MAX_PARTICLES = 560;
const TRAIL_SEGMENTS = 38;

export class EffectsManager {
  readonly group = new THREE.Group();

  private readonly particles: Particle[] = [];
  private readonly particleMesh: THREE.InstancedMesh;
  private readonly dummyMat = new THREE.Matrix4();
  private readonly dummyQuat = new THREE.Quaternion();
  private readonly dummyScale = new THREE.Vector3();
  private readonly hiddenMat = new THREE.Matrix4().makeScale(0, 0, 0);
  private cursor = 0;

  // Player dual neon ribbon trails
  private readonly trailLeftPts: THREE.Vector3[] = [];
  private readonly trailRightPts: THREE.Vector3[] = [];
  private readonly trailLeftGeo: THREE.BufferGeometry;
  private readonly trailRightGeo: THREE.BufferGeometry;
  private readonly trailMat: THREE.MeshBasicMaterial;
  private trailCursor = 0;
  private trailWarm = 0;

  private readonly disposables: Array<{ dispose: () => void }> = [];

  constructor() {
    const pGeo = new THREE.BoxGeometry(0.16, 0.16, 0.72);
    const pMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.disposables.push(pGeo, pMat);

    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, MAX_PARTICLES);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 1,
        size: 1,
        color: new THREE.Color('#00f0ff'),
      });
      this.particleMesh.setMatrixAt(i, this.hiddenMat);
      this.particleMesh.setColorAt(i, new THREE.Color('#00f0ff'));
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    this.particleMesh.instanceColor!.needsUpdate = true;
    this.group.add(this.particleMesh);

    // Initialize player ribbon trail geometries
    this.trailMat = new THREE.MeshBasicMaterial({
      color: '#00f0ff',
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.trailLeftGeo = this.createTrailGeometry();
    this.trailRightGeo = this.createTrailGeometry();
    this.disposables.push(this.trailMat, this.trailLeftGeo, this.trailRightGeo);

    const trailLeftMesh = new THREE.Mesh(this.trailLeftGeo, this.trailMat);
    const trailRightMesh = new THREE.Mesh(this.trailRightGeo, this.trailMat);
    trailLeftMesh.frustumCulled = false;
    trailRightMesh.frustumCulled = false;
    this.group.add(trailLeftMesh, trailRightMesh);

    for (let i = 0; i < TRAIL_SEGMENTS; i++) {
      this.trailLeftPts.push(new THREE.Vector3());
      this.trailRightPts.push(new THREE.Vector3());
    }
  }

  private createTrailGeometry(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array((TRAIL_SEGMENTS - 1) * 6 * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return geo;
  }

  resetTrails(): void {
    this.trailWarm = 0;
    this.trailCursor = 0;
    for (const p of this.particles) {
      p.active = false;
    }
    this.clearRibbon(this.trailLeftGeo);
    this.clearRibbon(this.trailRightGeo);
  }

  private clearRibbon(geo: THREE.BufferGeometry): void {
    const attr = geo.getAttribute('position') as THREE.BufferAttribute;
    (attr.array as Float32Array).fill(0);
    attr.needsUpdate = true;
  }

  private spawn(
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    colorHex: string,
    maxLife: number,
    size: number
  ): void {
    const p = this.particles[this.cursor];
    this.cursor = (this.cursor + 1) % MAX_PARTICLES;
    p.active = true;
    p.pos.copy(pos);
    p.vel.copy(vel);
    p.life = 0;
    p.maxLife = maxLife;
    p.size = size;
    p.color.set(colorHex);
  }

  update(player: VehicleState, track: TrackSpline, dt: number): void {
    const frame = track.sampleAt(player.s);
    const cosH = Math.cos(player.heading);
    const sinH = Math.sin(player.heading);
    const fwd = frame.tangent.clone().multiplyScalar(cosH).addScaledVector(frame.right, sinH).normalize();
    const rgt = frame.right.clone().multiplyScalar(cosH).addScaledVector(frame.tangent, -sinH).normalize();
    const carPos = frame.position
      .clone()
      .addScaledVector(frame.right, player.d)
      .addScaledVector(frame.up, player.h);

    // 1) Tiered drift sparks
    if (player.isDrifting) {
      const sparkColors = ['#3bf7ff', '#00f0ff', '#ffaa00', '#ff2a9d'];
      const col = sparkColors[player.driftTier];
      const count = 2 + player.driftTier;
      for (let i = 0; i < count; i++) {
        const side = i % 2 === 0 ? -0.98 : 0.98;
        const origin = carPos
          .clone()
          .addScaledVector(rgt, side)
          .addScaledVector(fwd, -1.55)
          .addScaledVector(frame.up, 0.2);
        const vel = fwd
          .clone()
          .multiplyScalar(-16 - Math.random() * 14)
          .addScaledVector(rgt, (Math.random() - 0.5) * 14 - player.driftDir * 6)
          .addScaledVector(frame.up, 4 + Math.random() * 9);
        this.spawn(origin, vel, col, 0.24 + Math.random() * 0.22, 0.8 + player.driftTier * 0.25);
      }
    }

    // 2) Wall-scrape sparks
    if (player.wallScrapeTimer > 0 && player.wallScrapeSide !== 0) {
      for (let i = 0; i < 4; i++) {
        const origin = carPos
          .clone()
          .addScaledVector(rgt, player.wallScrapeSide * 1.15)
          .addScaledVector(fwd, (Math.random() - 0.5) * 2.2)
          .addScaledVector(frame.up, 0.65);
        const vel = fwd
          .clone()
          .multiplyScalar(-22 - Math.random() * 16)
          .addScaledVector(rgt, -player.wallScrapeSide * (6 + Math.random() * 12))
          .addScaledVector(frame.up, 5 + Math.random() * 11);
        this.spawn(origin, vel, i % 2 === 0 ? '#ffcc33' : '#ff4d6d', 0.22 + Math.random() * 0.2, 1.0);
      }
    }

    // 2.5) Obstacle impact / smash amber-crimson burst
    if (player.obstacleHitTimer > 0.24) {
      for (let i = 0; i < 6; i++) {
        const origin = carPos
          .clone()
          .addScaledVector(fwd, 1.4)
          .addScaledVector(rgt, (Math.random() - 0.5) * 1.8)
          .addScaledVector(frame.up, 0.7);
        const vel = fwd
          .clone()
          .multiplyScalar(-18 + Math.random() * 14)
          .addScaledVector(rgt, (Math.random() - 0.5) * 26)
          .addScaledVector(frame.up, 6 + Math.random() * 14);
        this.spawn(
          origin,
          vel,
          player.isOverdrive || player.isBoosting ? '#ff3d8d' : '#f59e0b',
          0.32 + Math.random() * 0.2,
          1.35
        );
      }
    }

    // 3) Boost / Overdrive plasma embers
    if (player.isBoosting || player.miniTurboTimer > 0 || player.boostPadTimer > 0) {
      const col = player.isOverdrive ? '#ff2a9d' : '#00ffcc';
      for (let i = 0; i < 2; i++) {
        const origin = carPos
          .clone()
          .addScaledVector(rgt, (i === 0 ? -0.46 : 0.46) + (Math.random() - 0.5) * 0.16)
          .addScaledVector(fwd, -2.5)
          .addScaledVector(frame.up, 0.55);
        const vel = fwd
          .clone()
          .multiplyScalar(-26 - Math.random() * 18)
          .addScaledVector(frame.up, (Math.random() - 0.5) * 4);
        this.spawn(origin, vel, col, 0.2 + Math.random() * 0.18, 1.25);
      }
    }

    // 4) Landing burst
    if (player.justLanded) {
      for (let i = 0; i < 18; i++) {
        const ang = (i / 18) * Math.PI * 2;
        const vel = rgt
          .clone()
          .multiplyScalar(Math.cos(ang) * 14)
          .addScaledVector(fwd, Math.sin(ang) * 14 - 6)
          .addScaledVector(frame.up, 4 + Math.random() * 5);
        this.spawn(carPos.clone().addScaledVector(frame.up, 0.2), vel, '#3bf7ff', 0.35, 1.15);
      }
    }

    // Update all particles
    const upDir = new THREE.Vector3(0, 1, 0);
    const lookTarget = new THREE.Vector3();
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        this.particleMesh.setMatrixAt(i, this.hiddenMat);
        continue;
      }
      p.vel.y -= 18 * dt;
      p.pos.addScaledVector(p.vel, dt);
      const t = 1 - p.life / p.maxLife;
      const sc = p.size * t;
      lookTarget.copy(p.pos).add(p.vel);
      this.dummyMat.lookAt(p.pos, lookTarget, upDir);
      this.dummyQuat.setFromRotationMatrix(this.dummyMat);
      this.dummyScale.set(sc, sc, sc * 2.1);
      this.dummyMat.compose(p.pos, this.dummyQuat, this.dummyScale);
      this.particleMesh.setMatrixAt(i, this.dummyMat);
      this.particleMesh.setColorAt(i, p.color);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    this.particleMesh.instanceColor!.needsUpdate = true;

    // 5) Update player dual ribbon trails (skids in Street / wingtip plasma in Maglev & Boost!)
    const showTrail =
      player.isDrifting ||
      player.isBoosting ||
      player.miniTurboTimer > 0 ||
      player.boostPadTimer > 0 ||
      player.morphFactor > 0.35;

    const rearLeft = carPos
      .clone()
      .addScaledVector(rgt, -0.96)
      .addScaledVector(fwd, -1.95)
      .addScaledVector(frame.up, player.morphFactor > 0.4 ? 0.55 : 0.14);
    const rearRight = carPos
      .clone()
      .addScaledVector(rgt, 0.96)
      .addScaledVector(fwd, -1.95)
      .addScaledVector(frame.up, player.morphFactor > 0.4 ? 0.55 : 0.14);

    if (this.trailWarm === 0) {
      for (let i = 0; i < TRAIL_SEGMENTS; i++) {
        this.trailLeftPts[i].copy(rearLeft);
        this.trailRightPts[i].copy(rearRight);
      }
      this.trailWarm = 1;
    } else {
      // Shift ring buffer
      for (let i = TRAIL_SEGMENTS - 1; i > 0; i--) {
        this.trailLeftPts[i].copy(this.trailLeftPts[i - 1]);
        this.trailRightPts[i].copy(this.trailRightPts[i - 1]);
      }
      this.trailLeftPts[0].copy(rearLeft);
      this.trailRightPts[0].copy(rearRight);
    }

    this.trailMat.opacity = showTrail
      ? player.isOverdrive
        ? 0.85
        : player.isBoosting
          ? 0.68
          : 0.45
      : 0.14;
    this.trailMat.color.set(
      player.isOverdrive
        ? '#ff2a9d'
        : player.isDrifting && player.driftTier >= 2
          ? player.driftTier === 3
            ? '#ff2a9d'
            : '#ffaa00'
          : player.morphFactor > 0.5
            ? '#c84cff'
            : player.carSpec.primaryColor
    );

    const ribbonWidth = player.isOverdrive ? 0.34 : player.isBoosting ? 0.24 : 0.15;
    this.writeRibbon(this.trailLeftGeo, this.trailLeftPts, frame.up, rgt, ribbonWidth);
    this.writeRibbon(this.trailRightGeo, this.trailRightPts, frame.up, rgt, ribbonWidth);
  }

  private writeRibbon(
    geo: THREE.BufferGeometry,
    pts: THREE.Vector3[],
    up: THREE.Vector3,
    right: THREE.Vector3,
    halfWidth: number
  ): void {
    const attr = geo.getAttribute('position') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const side = right.clone().multiplyScalar(halfWidth).addScaledVector(up, 0.04);

    let offset = 0;
    for (let i = 0; i < TRAIL_SEGMENTS - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      // Prevent ribbon stretching wildly if player resets position
      if (a.distanceToSquared(b) > 400) {
        for (let k = 0; k < 18; k++) arr[offset + k] = 0;
        offset += 18;
        continue;
      }
      const taper0 = 1 - i / TRAIL_SEGMENTS;
      const taper1 = 1 - (i + 1) / TRAIL_SEGMENTS;
      const s0x = side.x * taper0;
      const s0y = side.y * taper0;
      const s0z = side.z * taper0;
      const s1x = side.x * taper1;
      const s1y = side.y * taper1;
      const s1z = side.z * taper1;

      arr[offset++] = a.x - s0x; arr[offset++] = a.y - s0y; arr[offset++] = a.z - s0z;
      arr[offset++] = a.x + s0x; arr[offset++] = a.y + s0y; arr[offset++] = a.z + s0z;
      arr[offset++] = b.x - s1x; arr[offset++] = b.y - s1y; arr[offset++] = b.z - s1z;

      arr[offset++] = a.x + s0x; arr[offset++] = a.y + s0y; arr[offset++] = a.z + s0z;
      arr[offset++] = b.x + s1x; arr[offset++] = b.y + s1y; arr[offset++] = b.z + s1z;
      arr[offset++] = b.x - s1x; arr[offset++] = b.y - s1y; arr[offset++] = b.z - s1z;
    }
    attr.needsUpdate = true;
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}
