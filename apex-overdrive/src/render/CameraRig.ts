import * as THREE from 'three';
import { TrackSpline } from '../track/TrackSpline';
import { CameraMode, GarageCameraPreset, LobbyTab, VehicleState } from '../types/game';

interface CamOffset {
  distBack: number;
  heightUp: number;
  lookAhead: number;
  lookUp: number;
  baseFov: number;
}

const CAMERA_MODES: Record<CameraMode, CamOffset> = {
  chase: { distBack: 7.4, heightUp: 2.95, lookAhead: 14, lookUp: 1.4, baseFov: 63 },
  low: { distBack: 5.5, heightUp: 1.85, lookAhead: 16, lookUp: 1.0, baseFov: 68 },
  wide: { distBack: 10.6, heightUp: 4.5, lookAhead: 15, lookUp: 1.6, baseFov: 62 },
};

export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  mode: CameraMode = 'chase';

  private readonly currentPos = new THREE.Vector3(0, 4, 10);
  private readonly currentLook = new THREE.Vector3(0, 1, -10);
  private readonly currentUp = new THREE.Vector3(0, 1, 0);
  private shakeIntensity = 0;
  private initialized = false;

  // Interactive Hangar / Garage Orbit State
  private hangarTab: LobbyTab = 'lobby';
  private orbitYaw = 0.68;
  private orbitPitch = 0.24;
  private orbitDist = 8.0;
  private targetYaw = 0.68;
  private targetPitch = 0.24;
  private targetDist = 8.0;
  private targetLookOffset = new THREE.Vector3(0, 0.72, 0);
  private currentLookOffset = new THREE.Vector3(0, 0.72, 0);
  private garageUserDragging = false;

  private readonly desiredPos = new THREE.Vector3();
  private readonly desiredLook = new THREE.Vector3();
  private readonly carPos = new THREE.Vector3();
  private readonly carFwd = new THREE.Vector3();
  private readonly carRight = new THREE.Vector3();
  private readonly velDir = new THREE.Vector3();

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(63, aspect, 0.25, 2800);
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  cycleMode(): CameraMode {
    const order: CameraMode[] = ['chase', 'low', 'wide'];
    const next = (order.indexOf(this.mode) + 1) % order.length;
    this.mode = order[next];
    return this.mode;
  }

  addShake(amount: number): void {
    this.shakeIntensity = Math.min(0.65, Math.max(this.shakeIntensity, amount));
  }

  snapBehind(player: VehicleState, track: TrackSpline): void {
    this.initialized = false;
    this.updateRace(player, track, 0.016);
  }

  setHangarTab(tab: LobbyTab): void {
    this.hangarTab = tab;
    this.garageUserDragging = false;
    if (tab === 'lobby') {
      this.targetYaw = 0.64;
      this.targetPitch = 0.22;
      this.targetDist = 7.7;
      this.targetLookOffset.set(0.0, 0.78, 0.0);
    } else if (tab === 'garage') {
      this.setGaragePreset('hero');
    } else {
      this.targetYaw = 1.15;
      this.targetPitch = 0.34;
      this.targetDist = 9.4;
      this.targetLookOffset.set(0.0, 0.6, 0.0);
    }
  }

  setGaragePreset(preset: GarageCameraPreset): void {
    this.garageUserDragging = false;
    if (preset === 'hero') {
      this.targetYaw = 0.72;
      this.targetPitch = 0.22;
      this.targetDist = 7.6;
      this.targetLookOffset.set(0.35, 0.72, 0.0);
    } else if (preset === 'rear') {
      this.targetYaw = 0.28;
      this.targetPitch = 0.16;
      this.targetDist = 6.2;
      this.targetLookOffset.set(0.0, 0.68, 0.9);
    } else if (preset === 'pods') {
      this.targetYaw = 1.48;
      this.targetPitch = 0.09;
      this.targetDist = 5.4;
      this.targetLookOffset.set(0.0, 0.48, 0.0);
    } else {
      this.targetYaw = 0.4;
      this.targetPitch = 1.08;
      this.targetDist = 8.4;
      this.targetLookOffset.set(0.0, 0.5, 0.0);
    }
  }

  dragHangarOrbit(dx: number, dy: number): void {
    this.garageUserDragging = true;
    this.targetYaw -= dx * 0.008;
    this.targetPitch = THREE.MathUtils.clamp(this.targetPitch + dy * 0.006, 0.06, 1.18);
  }

  zoomHangar(delta: number): void {
    this.targetDist = THREE.MathUtils.clamp(this.targetDist + delta * 0.004, 4.4, 11.2);
  }

  updateHangar(elapsedSec: number, dt = 0.016): void {
    let goalYaw = this.targetYaw;
    if (this.hangarTab === 'lobby' && !this.garageUserDragging) {
      goalYaw = this.targetYaw + Math.sin(elapsedSec * 0.22) * 0.34;
    } else if (this.hangarTab === 'circuits') {
      goalYaw = this.targetYaw + Math.sin(elapsedSec * 0.16) * 0.45;
    }

    const k = 1 - Math.exp(-6.5 * dt);
    this.orbitYaw += (goalYaw - this.orbitYaw) * k;
    this.orbitPitch += (this.targetPitch - this.orbitPitch) * k;
    this.orbitDist += (this.targetDist - this.orbitDist) * k;
    this.currentLookOffset.lerp(this.targetLookOffset, k);

    const cosP = Math.cos(this.orbitPitch);
    const sinP = Math.sin(this.orbitPitch);
    this.camera.position.set(
      Math.sin(this.orbitYaw) * cosP * this.orbitDist,
      sinP * this.orbitDist + 0.55,
      Math.cos(this.orbitYaw) * cosP * this.orbitDist
    );
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.currentLookOffset);
    if (Math.abs(this.camera.fov - 45) > 0.1) {
      this.camera.fov = 45;
      this.camera.updateProjectionMatrix();
    }
  }

  updateFinishOrbit(player: VehicleState, track: TrackSpline, elapsedSec: number, dt: number): void {
    const frame = track.sampleAt(player.s);
    this.carPos
      .copy(frame.position)
      .addScaledVector(frame.right, player.d)
      .addScaledVector(frame.up, player.h);

    const ang = elapsedSec * 0.7;
    this.desiredPos
      .copy(this.carPos)
      .addScaledVector(frame.right, Math.sin(ang) * 9.5)
      .addScaledVector(frame.tangent, Math.cos(ang) * 9.5)
      .addScaledVector(frame.up, 3.6);
    this.desiredLook.copy(this.carPos).addScaledVector(frame.up, 1.0);

    const k = 1 - Math.exp(-4.5 * dt);
    this.currentPos.lerp(this.desiredPos, k);
    this.currentLook.lerp(this.desiredLook, k);
    this.currentUp.lerp(new THREE.Vector3(0, 1, 0), k).normalize();

    this.camera.position.copy(this.currentPos);
    this.camera.up.copy(this.currentUp);
    this.camera.lookAt(this.currentLook);
  }

  updateRace(player: VehicleState, track: TrackSpline, dt: number): void {
    const cfg = CAMERA_MODES[this.mode];
    const frame = track.sampleAt(player.s);
    const cosH = Math.cos(player.heading);
    const sinH = Math.sin(player.heading);

    this.carPos
      .copy(frame.position)
      .addScaledVector(frame.right, player.d)
      .addScaledVector(frame.up, player.h);

    this.carFwd
      .copy(frame.tangent)
      .multiplyScalar(cosH)
      .addScaledVector(frame.right, sinH)
      .normalize();
    this.carRight
      .copy(frame.right)
      .multiplyScalar(cosH)
      .addScaledVector(frame.tangent, -sinH)
      .normalize();

    // Blend chase camera slightly toward track tangent during drifts so exit apex is always visible!
    const driftBlend = player.isDrifting ? 0.55 : 0.25;
    this.velDir.copy(this.carFwd).lerp(frame.tangent, driftBlend).normalize();

    const boostPullback = player.isOverdrive ? 1.4 : player.isBoosting ? 0.75 : 0;
    const speedRatio = Math.min(Math.max(player.speed / 110, 0), 1.3);

    this.desiredPos
      .copy(this.carPos)
      .addScaledVector(this.velDir, -(cfg.distBack + boostPullback + speedRatio * 0.65))
      .addScaledVector(frame.up, cfg.heightUp + player.morphFactor * 0.28)
      .addScaledVector(this.carRight, player.isDrifting ? -player.driftDir * 1.15 : 0);

    this.desiredLook
      .copy(this.carPos)
      .addScaledVector(this.velDir, cfg.lookAhead)
      .addScaledVector(frame.up, cfg.lookUp);

    // Subtle banking roll blend (never too nauseating!)
    const targetUp = new THREE.Vector3(0, 1, 0).lerp(frame.up, 0.42).normalize();

    if (!this.initialized) {
      this.currentPos.copy(this.desiredPos);
      this.currentLook.copy(this.desiredLook);
      this.currentUp.copy(targetUp);
      this.initialized = true;
    } else {
      const posStiff = 1 - Math.exp(-10.5 * dt);
      const lookStiff = 1 - Math.exp(-14.0 * dt);
      const upStiff = 1 - Math.exp(-6.0 * dt);
      this.currentPos.lerp(this.desiredPos, posStiff);
      this.currentLook.lerp(this.desiredLook, lookStiff);
      this.currentUp.lerp(targetUp, upStiff).normalize();
    }

    // Impact / Boost micro-shake
    if (player.justWallHit) this.addShake(0.32);
    if (player.justLanded) this.addShake(0.24);
    const boostShake = player.isOverdrive ? 0.09 : player.isBoosting ? 0.04 : 0;
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 1.8);
    const totalShake = this.shakeIntensity + boostShake;

    this.camera.position.copy(this.currentPos);
    if (totalShake > 0.005) {
      this.camera.position.x += (Math.random() - 0.5) * totalShake;
      this.camera.position.y += (Math.random() - 0.5) * totalShake * 0.8;
    }
    this.camera.up.copy(this.currentUp);
    this.camera.lookAt(this.currentLook);

    // Dynamic FOV punch for exhilarating sense of speed
    const targetFov =
      cfg.baseFov +
      speedRatio * 14 +
      (player.isBoosting ? 5.5 : 0) +
      (player.isOverdrive ? 5.0 : 0) +
      (player.boostPadTimer > 0 ? 4.0 : 0);
    const nextFov = this.camera.fov + (targetFov - this.camera.fov) * (1 - Math.exp(-7.5 * dt));
    if (Math.abs(nextFov - this.camera.fov) > 0.02) {
      this.camera.fov = Math.min(89, nextFov);
      this.camera.updateProjectionMatrix();
    }
  }
}
