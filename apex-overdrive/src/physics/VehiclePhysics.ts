import { PHYSICS_CONFIG } from '../config/physics';
import { ObstacleRuntimeState } from '../track/ObstacleSystem';
import { TrackSpline } from '../track/TrackSpline';
import {
  AIPersonality,
  CarSpec,
  HudEvent,
  InputState,
  VehicleState,
} from '../types/game';

let nextEventId = 1;

function emitEvent(
  outEvents: HudEvent[] | undefined,
  state: VehicleState,
  event: Omit<HudEvent, 'id'>
): void {
  if (!outEvents || !state.isPlayer) return;
  outEvents.push({ id: nextEventId++, ...event });
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function damp(current: number, target: number, rate: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-rate * dt));
}

export function createVehicleState(
  id: string,
  name: string,
  isPlayer: boolean,
  carSpec: CarSpec,
  startS: number,
  startD: number,
  aiPersonality?: AIPersonality
): VehicleState {
  return {
    id,
    name,
    isPlayer,
    carSpec,
    aiPersonality,
    s: startS,
    d: startD,
    h: 0,
    vs: 0,
    vd: 0,
    vh: 0,
    speed: 0,
    heading: 0,
    visualYaw: 0,
    visualRoll: 0,
    visualPitch: 0,
    wheelSpin: 0,
    steerVisual: 0,
    brakingIntensity: 0,
    mode: 'street',
    morphFactor: 0,
    isDrifting: false,
    driftDir: 0,
    driftTime: 0,
    driftTier: 0,
    driftComboScore: 0,
    totalDriftScore: 0,
    nitro: PHYSICS_CONFIG.nitroStart,
    isBoosting: false,
    isOverdrive: false,
    miniTurboTimer: 0,
    miniTurboStrength: 0,
    boostPadTimer: 0,
    lastBoostPadIndex: -1,
    airborne: false,
    airtimeCurrent: 0,
    airtimeTotal: 0,
    wallScrapeTimer: 0,
    wallScrapeSide: 0,
    obstacleHitTimer: 0,
    obstacleSmashCount: 0,
    obstacleCooldowns: {},
    topSpeedReached: 0,
    nearMissCount: 0,
    nearMissCooldowns: {},
    lap: 1,
    maxLapProgress: 0,
    totalProgress: startS,
    lapStartTimeMs: 0,
    bestLapMs: null,
    lastLapMs: null,
    finished: false,
    finishTimeMs: null,
    eliminated: false,
    rank: 1,
    wrongWay: false,
    simTime: 0,
    raceTimeMs: 0,
    justLanded: false,
    justWallHit: false,
  };
}

export function stepVehiclePhysics(
  state: VehicleState,
  input: InputState,
  track: TrackSpline,
  dt: number,
  raceActive: boolean,
  outEvents?: HudEvent[],
  totalLaps = track.def.laps
): void {
  const C = PHYSICS_CONFIG;
  state.simTime += dt;
  state.justLanded = false;
  state.justWallHit = false;

  if (state.wallScrapeTimer > 0) {
    state.wallScrapeTimer = Math.max(0, state.wallScrapeTimer - dt);
    if (state.wallScrapeTimer === 0) state.wallScrapeSide = 0;
  }
  if (state.obstacleHitTimer > 0) {
    state.obstacleHitTimer = Math.max(0, state.obstacleHitTimer - dt);
  }

  // Decrement near-miss & obstacle cooldowns
  for (const key of Object.keys(state.nearMissCooldowns)) {
    const rem = state.nearMissCooldowns[key] - dt;
    if (rem <= 0) delete state.nearMissCooldowns[key];
    else state.nearMissCooldowns[key] = rem;
  }
  for (const key of Object.keys(state.obstacleCooldowns)) {
    const rem = state.obstacleCooldowns[key] - dt;
    if (rem <= 0) delete state.obstacleCooldowns[key];
    else state.obstacleCooldowns[key] = rem;
  }

  const prevFrame = track.sampleAt(state.s);
  const spec = state.carSpec;

  // Determine hybrid drive mode (street wheels vs maglev hover pods)
  const targetMode =
    prevFrame.zone === 'maglev' || state.airborne || state.isOverdrive ? 'maglev' : 'street';
  if (targetMode !== state.mode) {
    state.mode = targetMode;
    if (raceActive) {
      if (targetMode === 'maglev') {
        emitEvent(outEvents, state, {
          type: 'transform-maglev',
          label: 'MAGLEV ENGAGED',
          sublabel: '反重力形态切换',
          color: '#d042ff',
          ttl: 1.6,
        });
      } else {
        emitEvent(outEvents, state, {
          type: 'transform-street',
          label: 'STREET MODE',
          sublabel: '街头抓地形态',
          color: '#00f0ff',
          ttl: 1.3,
        });
      }
    }
  }

  const targetMorph = state.mode === 'maglev' ? 1 : 0;
  state.morphFactor = damp(state.morphFactor, targetMorph, C.morphSmoothRate, dt);

  if (!raceActive) {
    // Allow idle rev pitch & hover bob during countdown
    state.steerVisual = damp(state.steerVisual, input.steer, 10, dt);
    if (prevFrame.zone === 'maglev') {
      state.h = damp(
        state.h,
        C.maglevHoverHeight + Math.sin(state.simTime * C.hoverBobFreq) * C.hoverBobAmp,
        10,
        dt
      );
    }
    return;
  }

  state.raceTimeMs += dt * 1000;

  // --- Timers ---
  if (state.miniTurboTimer > 0) {
    state.miniTurboTimer = Math.max(0, state.miniTurboTimer - dt);
  }
  if (state.boostPadTimer > 0) {
    state.boostPadTimer = Math.max(0, state.boostPadTimer - dt);
  }

  // --- Nitro / Hyper Overdrive ---
  const wantsNitro = input.nitro && state.nitro > 1;
  if (wantsNitro) {
    if (!state.isBoosting && state.nitro >= C.nitroOverdriveThreshold && !state.isOverdrive) {
      state.isOverdrive = true;
      emitEvent(outEvents, state, {
        type: 'overdrive',
        label: 'HYPER OVERDRIVE!',
        sublabel: '超载爆发',
        color: '#ff2a9d',
        ttl: 1.9,
      });
    }
    state.isBoosting = true;
  } else {
    state.isBoosting = false;
    if (state.nitro <= 1) state.isOverdrive = false;
  }

  if (state.isOverdrive && state.nitro > 0.5) {
    state.isBoosting = true;
  } else if (state.nitro <= 0.5) {
    state.isOverdrive = false;
  }

  if (state.isBoosting) {
    const drain = state.isOverdrive ? C.nitroDrainPerSec * 1.15 : C.nitroDrainPerSec;
    state.nitro = Math.max(0, state.nitro - drain * dt);
    if (state.nitro <= 0.1) {
      state.isBoosting = false;
      state.isOverdrive = false;
    }
  }

  // --- Boost pad trigger ---
  const bpIdx = track.getBoostPadIndexAt(state.s, state.d);
  if (bpIdx >= 0 && state.h < 1.8) {
    if (bpIdx !== state.lastBoostPadIndex || state.boostPadTimer < 0.25) {
      state.lastBoostPadIndex = bpIdx;
      state.boostPadTimer = C.boostPadDuration;
      state.vs = Math.max(state.vs + C.boostPadImpulse * 0.55, state.vs * 1.12);
      state.nitro = Math.min(100, state.nitro + C.boostPadNitroGain);
      emitEvent(outEvents, state, {
        type: 'boost-pad',
        label: 'BOOST PAD +18%',
        sublabel: '电磁加速带',
        color: '#00ffaa',
        ttl: 1.25,
      });
    }
  } else if (bpIdx < 0) {
    state.lastBoostPadIndex = -1;
  }

  // --- Speed caps & forward thrust ---
  const maglevBonus = 1 + (spec.maglevBonus - 1) * state.morphFactor;
  const baseTopSpeed =
    (C.streetTopSpeed * (1 - state.morphFactor) + C.maglevTopSpeed * state.morphFactor) *
    spec.topSpeed *
    maglevBonus;
  const baseAccel =
    (C.streetAccel * (1 - state.morphFactor) + C.maglevAccel * state.morphFactor) *
    spec.accel;

  let activeTopSpeed = baseTopSpeed;
  let boostAccel = 0;

  if (state.isBoosting) {
    const mult = state.isOverdrive ? C.overdriveSpeedMult : C.nitroSpeedMult;
    activeTopSpeed = Math.max(activeTopSpeed, baseTopSpeed * mult);
    boostAccel += state.isOverdrive ? C.overdriveBoostAccel : C.nitroBoostAccel;
  }
  if (state.miniTurboTimer > 0) {
    activeTopSpeed = Math.max(activeTopSpeed, baseTopSpeed + state.miniTurboStrength * 0.9);
    boostAccel += state.miniTurboStrength;
  }
  if (state.boostPadTimer > 0) {
    activeTopSpeed = Math.max(activeTopSpeed, baseTopSpeed + C.boostPadSpeedBonus);
    boostAccel += C.boostPadImpulse;
  }

  const throttleForce = input.throttle * baseAccel + boostAccel;
  let brakeForce = 0;
  if (input.brake > 0.01) {
    if (state.vs > 2) {
      brakeForce = input.brake * C.brakeDecel;
    } else {
      brakeForce = input.brake * baseAccel * 0.55;
    }
  }

  const aeroDrag = C.aeroDrag * state.vs * Math.abs(state.vs);
  let netAccel = throttleForce - brakeForce - aeroDrag;

  if (input.throttle < 0.05 && input.brake < 0.05 && boostAccel === 0) {
    const coast = Math.min(Math.abs(state.vs), C.coastDrag * dt);
    state.vs -= Math.sign(state.vs) * coast;
  } else {
    state.vs += netAccel * dt;
  }

  // Smoothly cap velocity (allow gentle bleed-down after boost ends)
  if (state.vs > activeTopSpeed) {
    state.vs = damp(state.vs, activeTopSpeed, 3.8, dt);
  }
  if (state.vs < -C.reverseTopSpeed) {
    state.vs = -C.reverseTopSpeed;
  }

  // Passive nitro trickle when flying fast
  if (state.vs > baseTopSpeed * C.nitroPassiveSpeedRatio && !state.isBoosting) {
    state.nitro = Math.min(100, state.nitro + C.nitroPassiveGainPerSec * dt);
  }

  // --- Drift / Air-Brake Steering ---
  const inMaglevHandling = state.morphFactor > 0.5;
  const speedNorm = clamp(Math.abs(state.vs) / C.streetTopSpeed, 0, 1.35);
  const steerSensitivity = (1.0 - 0.42 * Math.min(speedNorm, 1.1)) * (state.isBoosting ? 0.78 : 1.0);
  const steerInput = input.steer;
  state.steerVisual = damp(state.steerVisual, steerInput, 12, dt);

  const canDrift =
    !inMaglevHandling &&
    !state.airborne &&
    input.drift &&
    state.vs > C.driftMinSpeed;

  if (canDrift) {
    if (!state.isDrifting) {
      if (Math.abs(steerInput) > 0.14 || Math.abs(state.heading) > 0.08) {
        state.isDrifting = true;
        state.driftDir = Math.abs(steerInput) > 0.14 ? Math.sign(steerInput) : Math.sign(state.heading) || 1;
        state.driftTime = 0;
        state.driftTier = 0;
        state.driftComboScore = 0;
      }
    }
  } else if (state.isDrifting) {
    // Release drift -> award Mini-Turbo if charged!
    const tier = state.driftTier;
    if (tier >= 1) {
      state.miniTurboTimer = C.miniTurboDurations[tier];
      state.miniTurboStrength = C.miniTurboStrengths[tier];
      state.vs += C.miniTurboStrengths[tier] * 0.42;
      state.totalDriftScore += Math.round(state.driftComboScore);
      const colors = ['#00f0ff', '#00f0ff', '#ffaa00', '#ff2a9d'];
      emitEvent(outEvents, state, {
        type: 'drift-boost',
        label: `DRIFT BOOST x${tier}`,
        sublabel: `+${Math.round(state.driftComboScore)} PTS`,
        color: colors[tier],
        ttl: 1.4,
      });
    }
    state.isDrifting = false;
    state.driftDir = 0;
    state.driftTime = 0;
    state.driftTier = 0;
    state.driftComboScore = 0;
  }

  let latAccel = 0;
  if (state.isDrifting) {
    // Counter-steering modulation: steering into drift tightens arc, opposite widens
    const align = steerInput * state.driftDir; // -1..+1
    const turnMult = 0.45 + (align + 1) * 0.58; // 0.45..1.61
    const turnRate = state.driftDir * C.driftSteerTurnRate * turnMult * spec.handling;
    state.heading += turnRate * dt;
    // Clamp heading slip so drifting feels heroic and never spins out
    state.heading = clamp(state.heading, -C.driftMaxSlipRad, C.driftMaxSlipRad);

    // Charge nitro & drift tier
    state.driftTime += dt;
    state.nitro = Math.min(100, state.nitro + C.driftNitroGainPerSec * spec.driftChargeRate * dt);
    state.driftComboScore += C.driftScorePerSec * (1 + state.driftTier * 0.5) * (0.6 + speedNorm * 0.7) * dt;

    const [t1, t2, t3] = C.driftTierThresholds;
    if (state.driftTime >= t3) state.driftTier = 3;
    else if (state.driftTime >= t2) state.driftTier = 2;
    else if (state.driftTime >= t1) state.driftTier = 1;
    else state.driftTier = 0;

    // Slight controlled cornering drift push
    latAccel += state.driftDir * 14 * (0.6 + align * 0.45);
  } else {
    const baseSteerRate = inMaglevHandling ? C.maglevSteerRate : C.streetSteerRate;
    const airBrakeActive = (inMaglevHandling && input.drift) || input.airBrakeLeft || input.airBrakeRight;
    const abSteerBonus = airBrakeActive ? C.airBrakeTurnBonus : 0;

    const turnSign = state.vs >= -1 ? 1 : -1;
    state.heading +=
      steerInput * (baseSteerRate + abSteerBonus) * steerSensitivity * spec.handling * turnSign * dt;

    // Gently self-align heading back toward track tangent when not steering
    if (Math.abs(steerInput) < 0.08) {
      state.heading = damp(state.heading, 0, C.headingRestoreRate * (1 + speedNorm * 0.5), dt);
    }
    state.heading = clamp(state.heading, -C.maxHeadingRad, C.maxHeadingRad);

    // Dedicated lateral air-brake shift (Q/E or Space in Maglev)
    if (input.airBrakeLeft) latAccel -= C.airBrakeLateralForce;
    if (input.airBrakeRight) latAccel += C.airBrakeLateralForce;
    if (inMaglevHandling && input.drift && Math.abs(steerInput) > 0.1) {
      latAccel += Math.sign(steerInput) * C.airBrakeLateralForce * 0.75;
    }
  }

  // Lateral grip damping (relative to car-facing lateral velocity)
  const lateralGrip = state.isDrifting
    ? C.driftLateralGrip
    : C.streetLateralGrip * (1 - state.morphFactor) + C.maglevLateralGrip * state.morphFactor;
  state.vd += latAccel * dt;
  state.vd *= Math.exp(-lateralGrip * dt);

  // Centripetal outward force from track curvature (encourages drifting / banking)
  const centFactor =
    C.centripetalFactorStreet * (1 - state.morphFactor) +
    C.centripetalFactorMaglev * state.morphFactor;
  // Turning right (+curvature) pushes car gently left (-right)
  const outwardAccel = -prevFrame.curvature * state.vs * Math.abs(state.vs) * centFactor;

  // --- Transform velocities into track-space (s, d) ---
  const cosH = Math.cos(state.heading);
  const sinH = Math.sin(state.heading);
  const vsTrack = state.vs * cosH - state.vd * sinH;
  let vdTrack = state.vs * sinH + state.vd * cosH;
  vdTrack += outwardAccel * dt * (state.airborne ? 0.35 : 1.0);

  // Account for inner vs outer arc length around curves
  const laneScale = Math.max(0.42, 1 - state.d * prevFrame.curvature);
  const prevS = state.s;
  const rawNextS = prevS + (vsTrack * dt) / laneScale;
  const nextS = track.wrapS(rawNextS);
  let nextD = state.d + vdTrack * dt;

  // --- Wall Collision / Scrape Forgiveness ---
  const nextFrame = track.sampleAt(nextS);
  const limitD = Math.max(2.0, nextFrame.halfWidth - C.wallPadding);
  if (Math.abs(nextD) > limitD) {
    const side: -1 | 1 = nextD > 0 ? 1 : -1;
    nextD = side * limitD;

    const hitIntensity = Math.abs(vdTrack);
    const isFreshImpact = state.wallScrapeTimer <= 0.02;

    if (isFreshImpact) {
      // One-shot impact deflection (never stack 0.85x every frame while scraping!)
      const retention = state.isBoosting ? C.wallBoostRetention : C.wallSpeedRetention;
      if (hitIntensity > 10) {
        state.vs *= retention;
        state.justWallHit = true;
      }
      state.vd = -side * Math.max(2.0, Math.abs(state.vd) * C.wallRestitution);
      state.wallScrapeTimer = C.wallScrapeDuration;
      state.wallScrapeSide = side;
    } else {
      // Continuous smooth guardrail scrape with gentle friction
      const scrapeDrag = state.isBoosting ? 0.08 : 0.24;
      state.vs *= Math.exp(-scrapeDrag * dt);
      state.vd = -side * Math.max(0.8, Math.abs(state.vd) * 0.25);
      if (hitIntensity > 4) {
        state.wallScrapeTimer = Math.max(state.wallScrapeTimer, 0.14);
        state.wallScrapeSide = side;
      }
    }

    // Align heading back along the wall when pushing outward so cars slide cleanly
    if (state.heading * side > 0) {
      state.heading = damp(state.heading, 0, 14.0, dt);
    }

    if (state.isDrifting && isFreshImpact && hitIntensity > 28) {
      state.isDrifting = false;
      state.driftDir = 0;
      state.driftTier = 0;
      state.driftTime = 0;
      state.driftComboScore = 0;
    }
  }

  state.s = nextS;
  state.d = nextD;

  // --- Vertical, Hover Spring & Jump Ramps ---
  const ramp = track.getRampHeightAt(state.s, state.d);
  const hoverOffset =
    state.morphFactor > 0.05
      ? state.morphFactor *
        (C.maglevHoverHeight + Math.sin(state.simTime * C.hoverBobFreq) * C.hoverBobAmp)
      : 0;
  const groundTarget = ramp.height + hoverOffset;

  if (ramp.onRamp && state.h <= ramp.height + hoverOffset + 0.55 && vsTrack > 8) {
    state.h = Math.max(state.h, groundTarget);
    const launchVy = vsTrack * ramp.slope;
    state.vh = Math.max(state.vh, launchVy);
    state.airborne = false;
  } else if (state.h > groundTarget + 0.14 || state.vh > 2.2) {
    // Airborne!
    state.airborne = true;
    state.airtimeCurrent += dt;
    state.airtimeTotal += dt;
    state.vh -= C.gravity * dt;
    state.h += state.vh * dt;
    state.nitro = Math.min(100, state.nitro + C.airtimeNitroPerSec * dt);

    if (state.h <= groundTarget) {
      state.h = groundTarget;
      if (state.airtimeCurrent >= C.airtimeEventMinSec) {
        state.justLanded = true;
        emitEvent(outEvents, state, {
          type: 'airtime',
          label: 'AIRTIME!',
          sublabel: `${state.airtimeCurrent.toFixed(1)}s · NITRO+`,
          color: '#3bf7ff',
          ttl: 1.4,
        });
      }
      state.airborne = false;
      state.airtimeCurrent = 0;
      state.vh = 0;
    }
  } else {
    state.airborne = false;
    state.airtimeCurrent = 0;
    if (state.morphFactor > 0.1) {
      // Smooth spring-damper anti-gravity hover
      const springForce = C.hoverSpringK * (groundTarget - state.h) - C.hoverDamperC * state.vh;
      state.vh += springForce * dt;
      state.h = Math.max(0, state.h + state.vh * dt);
    } else {
      state.h = damp(state.h, groundTarget, 18, dt);
      state.vh = 0;
    }
  }

  // --- Speed & Visual Attitude ---
  state.speed = Math.hypot(state.vs, state.vd);
  if (state.speed > state.topSpeedReached) state.topSpeedReached = state.speed;
  state.wheelSpin += state.vs * dt * 2.2;
  state.brakingIntensity = damp(
    state.brakingIntensity,
    input.brake > 0.1 && state.vs > 8 ? 1 : 0,
    10,
    dt
  );

  const targetVisualYaw = state.isDrifting ? state.driftDir * 0.24 : 0;
  const targetVisualRoll = clamp(
    -steerInput * 0.12 -
      (state.isDrifting ? state.driftDir * 0.18 : 0) -
      (inMaglevHandling ? steerInput * 0.28 : 0),
    -0.46,
    0.46
  );
  const targetVisualPitch = clamp(
    (input.throttle * 0.03 + (state.isBoosting ? 0.055 : 0)) -
      input.brake * 0.07 +
      (state.airborne ? state.vh * 0.012 : ramp.onRamp ? Math.atan(ramp.slope) * 0.75 : 0),
    -0.28,
    0.32
  );

  state.visualYaw = damp(state.visualYaw, targetVisualYaw, 9, dt);
  state.visualRoll = damp(state.visualRoll, targetVisualRoll, 9.5, dt);
  state.visualPitch = damp(state.visualPitch, targetVisualPitch, 10, dt);

  // --- Wrong Way & Lap Counting ---
  state.wrongWay = vsTrack < -4 || Math.cos(state.heading) < -0.35;

  const L = track.totalLength;
  // Track max valid forward progress inside current lap to block reverse-seam exploits
  if (state.s > L * 0.2 && state.s < L * 0.9) {
    state.maxLapProgress = Math.max(state.maxLapProgress, state.s);
  }

  if (prevS > L * 0.75 && state.s < L * 0.25 && vsTrack > 0 && state.maxLapProgress > L * 0.45) {
    const lapTime = state.raceTimeMs - state.lapStartTimeMs;
    state.lastLapMs = lapTime;
    if (state.bestLapMs === null || lapTime < state.bestLapMs) {
      state.bestLapMs = lapTime;
    }
    state.lapStartTimeMs = state.raceTimeMs;
    state.maxLapProgress = state.s;
    state.lap += 1;

    if (!state.finished && state.lap > totalLaps) {
      state.finished = true;
      state.finishTimeMs = state.raceTimeMs;
      state.lap = totalLaps;
      emitEvent(outEvents, state, {
        type: 'finish',
        label: 'FINISH!',
        sublabel: '冲线完赛',
        color: '#ffd166',
        ttl: 3.0,
      });
    } else if (!state.finished) {
      if (state.lap === totalLaps) {
        emitEvent(outEvents, state, {
          type: 'final-lap',
          label: 'FINAL LAP',
          sublabel: '最后一圈!',
          color: '#ff2a6d',
          ttl: 2.3,
        });
      } else {
        emitEvent(outEvents, state, {
          type: 'lap',
          label: `LAP ${state.lap} / ${totalLaps}`,
          sublabel: `圈速 ${(lapTime / 1000).toFixed(2)}s`,
          color: '#00f0ff',
          ttl: 1.9,
        });
      }
    }
  }

  const effectiveLap = state.finished ? totalLaps : state.lap - 1;
  // Prevent start-grid cars starting just behind s=0 (e.g. s = L - 25) from jumping ahead of s = 5!
  const adjustedS =
    state.lap === 1 && state.maxLapProgress < L * 0.25 && state.s > L * 0.75
      ? state.s - L
      : state.s;
  state.totalProgress = state.finished
    ? totalLaps * L + Math.max(0, 100000 - (state.finishTimeMs ?? 0) * 0.001)
    : effectiveLap * L + adjustedS;
}

export function resolveVehicleCollisionsAndNearMiss(
  vehicles: VehicleState[],
  track: TrackSpline,
  outEvents?: HudEvent[]
): void {
  const C = PHYSICS_CONFIG;
  const minDistS = C.vehicleRadiusS * 2;
  const minDistD = C.vehicleRadiusD * 2;

  for (let i = 0; i < vehicles.length; i++) {
    for (let j = i + 1; j < vehicles.length; j++) {
      const a = vehicles[i];
      const b = vehicles[j];
      if (a.eliminated || b.eliminated) continue;
      const ds = track.signedDeltaS(a.s, b.s);
      const dd = b.d - a.d;
      const dh = Math.abs(b.h - a.h);

      if (dh > 2.2) continue;

      // Physical bumper separation
      if (Math.abs(ds) < minDistS && Math.abs(dd) < minDistD) {
        const pushD = (minDistD - Math.abs(dd)) * 0.52;
        const signD = dd >= 0 ? 1 : -1;
        a.d -= signD * pushD;
        b.d += signD * pushD;
        a.vd -= signD * 4.5;
        b.vd += signD * 4.5;

        // Slight longitudinal nudge without dead-stopping either car
        if (Math.abs(ds) > 0.2) {
          const avgVs = (a.vs + b.vs) * 0.5;
          a.vs = a.vs * 0.78 + avgVs * 0.22;
          b.vs = b.vs * 0.78 + avgVs * 0.22;
        }
        continue;
      }

      // Near-miss reward check for player passing rivals at high speed
      const player = a.isPlayer ? a : b.isPlayer ? b : null;
      const rival = a.isPlayer ? b : b.isPlayer ? a : null;
      if (
        player &&
        rival &&
        player.speed > C.nearMissMinSpeed &&
        Math.abs(ds) < C.nearMissMaxS &&
        Math.abs(dd) >= C.nearMissMinD &&
        Math.abs(dd) <= C.nearMissMaxD &&
        !player.nearMissCooldowns[rival.id]
      ) {
        player.nearMissCooldowns[rival.id] = C.nearMissCooldownSec;
        player.nearMissCount += 1;
        player.nitro = Math.min(100, player.nitro + C.nearMissNitroGain);
        emitEvent(outEvents, player, {
          type: 'near-miss',
          label: 'NEAR MISS +12%',
          sublabel: '极限擦身超车',
          color: '#ffd166',
          ttl: 1.3,
        });
      }
    }
  }

  // Update race rankings (active racers always ahead of eliminated ones)
  const sorted = [...vehicles].sort((a, b) => {
    if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
    return b.totalProgress - a.totalProgress;
  });
  for (let i = 0; i < sorted.length; i++) {
    sorted[i].rank = i + 1;
  }
}

export function resolveObstacleCollisions(
  vehicles: VehicleState[],
  obstacles: ObstacleRuntimeState[],
  track: TrackSpline,
  outEvents?: HudEvent[]
): void {
  for (const obs of obstacles) {
    if (obs.brokenTimer > 0) continue;

    const halfHitD = obs.def.width * 0.5 + 0.95;

    for (const v of vehicles) {
      if (v.eliminated) continue;
      const ds = track.signedDeltaS(v.s, obs.s);
      const dd = v.d - obs.currentD;
      const absDs = Math.abs(ds);
      const absDd = Math.abs(dd);

      // Jumping cleanly above obstacle avoids collision!
      if (v.h > obs.def.height + 0.35) continue;

      if (absDs < 2.2 && absDd < halfHitD) {
        if (obs.def.type === 'barricade') {
          if (v.isOverdrive || v.isBoosting) {
            v.vs *= 0.95;
            v.nitro = Math.min(100, v.nitro + 6);
            v.obstacleSmashCount += 1;
            v.totalDriftScore += 150;
            v.obstacleHitTimer = 0.26;
            obs.brokenTimer = 3.5;
            obs.hitFlash = 0.4;
            emitEvent(outEvents, v, {
              type: 'obstacle-smash',
              label: 'OVERDRIVE SMASH! +150',
              sublabel: '氮气破障 · NITRO+6%',
              color: '#ff3d8d',
              ttl: 1.45,
            });
          } else {
            v.vs *= 0.74;
            v.vd += (dd >= 0 ? 1 : -1) * 8;
            v.obstacleHitTimer = 0.35;
            v.justWallHit = true;
            obs.brokenTimer = 3.5;
            obs.hitFlash = 0.4;
            emitEvent(outEvents, v, {
              type: 'obstacle-hit',
              label: 'BARRICADE IMPACT',
              sublabel: '撞击路障减速',
              color: '#f59e0b',
              ttl: 1.25,
            });
          }
          break;
        } else if (obs.def.type === 'drone') {
          v.vs *= v.isOverdrive ? 0.92 : 0.78;
          v.vd += (dd >= 0 ? 1 : -1) * 11;
          v.obstacleHitTimer = 0.35;
          v.justWallHit = true;
          obs.brokenTimer = 3.5;
          obs.hitFlash = 0.4;
          emitEvent(outEvents, v, {
            type: 'obstacle-hit',
            label: 'EMP DRONE HIT',
            sublabel: '无人机干扰',
            color: '#ff4d4d',
            ttl: 1.35,
          });
          break;
        } else {
          // Pylon deflect
          const sign = dd >= 0 ? 1 : -1;
          const push = halfHitD - absDd + 0.6;
          v.d += sign * push;
          v.vs *= 0.8;
          v.vd += sign * 7.5;
          v.obstacleHitTimer = 0.3;
          v.justWallHit = true;
          obs.brokenTimer = 2.0;
          obs.hitFlash = 0.3;
          emitEvent(outEvents, v, {
            type: 'obstacle-hit',
            label: 'PYLON CLIP',
            sublabel: '擦碰隔离柱',
            color: '#fbbf24',
            ttl: 1.1,
          });
          break;
        }
      } else if (
        v.isPlayer &&
        obs.def.type === 'drone' &&
        v.speed > 45 &&
        absDs < 3.0 &&
        absDd > halfHitD &&
        absDd <= obs.def.width * 0.5 + 3.2 &&
        !v.obstacleCooldowns[obs.def.id]
      ) {
        v.obstacleCooldowns[obs.def.id] = 3.0;
        v.nitro = Math.min(100, v.nitro + 10);
        emitEvent(outEvents, v, {
          type: 'drone-evade',
          label: 'DRONE EVADE +10%',
          sublabel: '极限闪避无人机',
          color: '#38d9f5',
          ttl: 1.25,
        });
      }
    }
  }
}
