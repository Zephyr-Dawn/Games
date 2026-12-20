import { describe, expect, it } from 'vitest';
import { CAR_SPECS } from '../src/config/cars';
import { FIXED_DT, PHYSICS_CONFIG } from '../src/config/physics';
import { createVehicleState, stepVehiclePhysics } from '../src/physics/VehiclePhysics';
import { TRACK_PRESETS } from '../src/track/TrackPresets';
import { TrackSpline } from '../src/track/TrackSpline';
import { InputState } from '../src/types/game';

const neutralInput: InputState = {
  throttle: 0,
  brake: 0,
  steer: 0,
  drift: false,
  nitro: false,
  airBrakeLeft: false,
  airBrakeRight: false,
};

describe('VehiclePhysics', () => {
  const track = new TrackSpline(TRACK_PRESETS[0]);
  const spec = CAR_SPECS[0];

  it('accelerates smoothly toward street top speed', () => {
    const v = createVehicleState('p', 'Player', true, spec, 10, 0);
    const input = { ...neutralInput, throttle: 1 };
    for (let i = 0; i < 120 * 5; i++) {
      stepVehiclePhysics(v, input, track, FIXED_DT, true);
    }
    expect(v.speed).toBeGreaterThan(75);
    expect(v.speed).toBeLessThanOrEqual(PHYSICS_CONFIG.streetTopSpeed * spec.topSpeed * 1.05);
  });

  it('transforms to maglev mode, raises hover height, and increases top speed in maglev zone', () => {
    const magSample = track.samples.find((s) => s.zone === 'maglev')!;
    const v = createVehicleState('p', 'Player', true, spec, magSample.s, 0);
    const input = { ...neutralInput, throttle: 1 };
    for (let i = 0; i < 120 * 2; i++) {
      stepVehiclePhysics(v, input, track, FIXED_DT, true);
    }
    expect(v.mode).toBe('maglev');
    expect(v.morphFactor).toBeGreaterThan(0.9);
    expect(v.h).toBeGreaterThan(0.3);

    // Keep accelerating inside maglev zone to surpass street top speed
    const streetCap = PHYSICS_CONFIG.streetTopSpeed * spec.topSpeed;
    for (let i = 0; i < 120 * 3; i++) {
      // Keep inside maglev sample if loop exits zone
      if (track.sampleAt(v.s).zone !== 'maglev') v.s = magSample.s;
      stepVehiclePhysics(v, input, track, FIXED_DT, true);
    }
    expect(v.speed).toBeGreaterThan(streetCap + 3);
  });

  it('builds drift tier, charges nitro, and grants mini-turbo on release', () => {
    const v = createVehicleState('p', 'Player', true, spec, 5, 0);
    v.vs = 65;
    v.nitro = 20;
    const startNitro = v.nitro;

    // Hold drift + steer right to initiate, then hold drift with gentle counter-steer arc
    const driftStart: InputState = { ...neutralInput, throttle: 1, steer: 0.9, drift: true };
    const driftHold: InputState = { ...neutralInput, throttle: 1, steer: -0.6, drift: true };
    for (let i = 0; i < 120 * 1.1; i++) {
      v.s = 20;
      v.d = Math.max(-4, Math.min(4, v.d));
      stepVehiclePhysics(v, i < 15 ? driftStart : driftHold, track, FIXED_DT, true);
    }
    expect(v.isDrifting).toBe(true);
    expect(v.driftTier).toBeGreaterThanOrEqual(1);
    expect(v.nitro).toBeGreaterThan(startNitro + 10);

    // Release drift -> triggers mini-turbo
    stepVehiclePhysics(v, { ...neutralInput, throttle: 1 }, track, FIXED_DT, true);
    expect(v.isDrifting).toBe(false);
    expect(v.miniTurboTimer).toBeGreaterThan(0.4);
  });

  it('drains nitro and exceeds base top speed when boosting', () => {
    const v = createVehicleState('p', 'Player', true, spec, 220, 0);
    v.vs = PHYSICS_CONFIG.streetTopSpeed * spec.topSpeed;
    v.nitro = 80;
    const startNitro = v.nitro;

    for (let i = 0; i < 120 * 1.2; i++) {
      stepVehiclePhysics(v, { ...neutralInput, throttle: 1, nitro: true }, track, FIXED_DT, true);
    }
    expect(v.nitro).toBeLessThan(startNitro - 15);
    expect(v.speed).toBeGreaterThan(PHYSICS_CONFIG.streetTopSpeed * spec.topSpeed + 8);
  });

  it('clamps lateral offset inside walls and retains forward momentum', () => {
    const v = createVehicleState('p', 'Player', true, spec, 20, 0);
    v.vs = 75;
    const steerRight: InputState = { ...neutralInput, throttle: 1, steer: 1 };
    for (let i = 0; i < 120 * 2.5; i++) {
      stepVehiclePhysics(v, steerRight, track, FIXED_DT, true);
    }
    const frame = track.sampleAt(v.s);
    expect(Math.abs(v.d)).toBeLessThanOrEqual(frame.halfWidth - PHYSICS_CONFIG.wallPadding + 1e-3);
    expect(v.vs).toBeGreaterThan(45);
  });

  it('launches airborne over jump ramp and lands cleanly', () => {
    const ramp = track.jumpRampsResolved[0];
    const startS = track.wrapS(ramp.sStart - 4);
    const v = createVehicleState('p', 'Player', true, spec, startS, 0);
    v.vs = 80;
    let sawAirborne = false;
    let maxH = 0;

    for (let i = 0; i < 120 * 2.8; i++) {
      stepVehiclePhysics(v, { ...neutralInput, throttle: 1 }, track, FIXED_DT, true);
      if (v.airborne) sawAirborne = true;
      if (v.h > maxH) maxH = v.h;
    }
    expect(sawAirborne).toBe(true);
    expect(maxH).toBeGreaterThan(2.5);
    expect(v.airborne).toBe(false);
    expect(v.h).toBeLessThan(1.0);
  });

  it('produces smooth bounded lateral displacement under gentle steering input', () => {
    const v = createVehicleState('p', 'Player', true, spec, 10, 0);
    v.vs = 85;
    for (let i = 0; i < 60; i++) {
      // 0.5s gentle tap at high speed should stay smoothly controllable
      stepVehiclePhysics(v, { ...neutralInput, throttle: 1, steer: 0.25 }, track, FIXED_DT, true);
    }
    expect(Math.abs(v.d)).toBeGreaterThan(0.5);
    expect(Math.abs(v.d)).toBeLessThan(7.5);
    expect(Math.abs(v.heading)).toBeLessThan(0.35);
  });
});
