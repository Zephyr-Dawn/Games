import { describe, expect, it } from 'vitest';
import { CAR_SPECS } from '../src/config/cars';
import { FIXED_DT } from '../src/config/physics';
import {
  createVehicleState,
  resolveVehicleCollisionsAndNearMiss,
  stepVehiclePhysics,
} from '../src/physics/VehiclePhysics';
import { TRACK_PRESETS } from '../src/track/TrackPresets';
import { TrackSpline } from '../src/track/TrackSpline';
import { HudEvent, InputState } from '../src/types/game';

const neutral: InputState = {
  throttle: 0,
  brake: 0,
  steer: 0,
  drift: false,
  nitro: false,
  airBrakeLeft: false,
  airBrakeRight: false,
};

describe('RaceProgression', () => {
  const track = new TrackSpline(TRACK_PRESETS[0]);
  const spec = CAR_SPECS[0];
  const L = track.totalLength;

  it('increments lap exactly once when crossing s=0 forward after valid progress', () => {
    const v = createVehicleState('p', 'Player', true, spec, L - 5, 0);
    v.maxLapProgress = L * 0.85;
    v.vs = 60;
    for (let i = 0; i < 30; i++) {
      stepVehiclePhysics(v, { ...neutral, throttle: 1 }, track, FIXED_DT, true);
    }
    expect(v.lap).toBe(2);
    expect(v.bestLapMs).not.toBeNull();
  });

  it('does NOT increment lap when reversing across s=0 and flags wrongWay', () => {
    const v = createVehicleState('p', 'Player', true, spec, 4, 0);
    v.vs = -18;
    stepVehiclePhysics(v, { ...neutral, brake: 1 }, track, FIXED_DT, true);
    expect(v.lap).toBe(1);
    expect(v.wrongWay).toBe(true);
  });

  it('ranks vehicles correctly by totalProgress', () => {
    const a = createVehicleState('a', 'A', true, spec, 50, 0);
    a.lap = 1;
    a.totalProgress = 50;

    const b = createVehicleState('b', 'B', false, spec, 200, 0);
    b.lap = 1;
    b.totalProgress = 200;

    const c = createVehicleState('c', 'C', false, spec, 10, 0);
    c.lap = 2;
    c.totalProgress = L + 10;

    resolveVehicleCollisionsAndNearMiss([a, b, c], track);
    expect(c.rank).toBe(1);
    expect(b.rank).toBe(2);
    expect(a.rank).toBe(3);
  });

  it('awards near-miss nitro once per overtake without double-triggering', () => {
    const player = createVehicleState('p', 'Player', true, spec, 100, 0);
    player.speed = 80;
    player.nitro = 30;
    const rival = createVehicleState('r', 'Rival', false, spec, 100.5, 2.9);

    const events: HudEvent[] = [];
    resolveVehicleCollisionsAndNearMiss([player, rival], track, events);
    resolveVehicleCollisionsAndNearMiss([player, rival], track, events);

    expect(player.nearMissCount).toBe(1);
    expect(player.nitro).toBeCloseTo(42, 4);
    expect(events.filter((e) => e.type === 'near-miss')).toHaveLength(1);
  });
});
