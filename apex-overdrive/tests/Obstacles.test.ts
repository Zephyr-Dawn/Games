import { describe, expect, it } from 'vitest';
import { CAR_SPECS } from '../src/config/cars';
import { createVehicleState, resolveObstacleCollisions } from '../src/physics/VehiclePhysics';
import { ObstacleSystem } from '../src/track/ObstacleSystem';
import { TRACK_PRESETS } from '../src/track/TrackPresets';
import { TrackSpline } from '../src/track/TrackSpline';
import { HudEvent } from '../src/types/game';

describe('ObstacleSystem & Collisions', () => {
  for (const def of TRACK_PRESETS) {
    it(`${def.id} defines well-spaced obstacles clear of start grid and leaving open lanes`, () => {
      const spline = new TrackSpline(def);
      expect(def.obstacles.length).toBeGreaterThanOrEqual(8);
      for (const obs of def.obstacles) {
        expect(obs.sRatio).toBeGreaterThan(0.05);
        expect(obs.sRatio).toBeLessThan(0.99);
        const f = spline.sampleAt(obs.sRatio * spline.totalLength);
        const maxExtent = Math.abs(obs.d) + obs.width * 0.5;
        expect(maxExtent).toBeLessThan(f.halfWidth - 1.0);
        // Never block >= 50% of road width with a single obstacle
        expect(obs.width).toBeLessThan(f.halfWidth);

        // Must not spawn directly inside a jump ramp
        for (const r of spline.jumpRampsResolved) {
          const ds = spline.signedDeltaS(r.sStart, obs.sRatio * spline.totalLength);
          expect(ds < -1 || ds > r.length + 1).toBe(true);
        }
      }
    });
  }

  const track = new TrackSpline(TRACK_PRESETS[0]);
  const spec = CAR_SPECS[0];

  it('oscillates patrolling drones smoothly within road bounds', () => {
    const sys = new ObstacleSystem(track);
    const drone = sys.states.find((s) => s.def.type === 'drone')!;
    const frame = track.sampleAt(drone.s);
    const ds: number[] = [];
    for (let t = 0; t < 4; t += 0.5) {
      sys.update(0.5, t);
      ds.push(drone.currentD);
      expect(Math.abs(drone.currentD)).toBeLessThan(frame.halfWidth - drone.def.width * 0.5);
    }
    expect(Math.max(...ds) - Math.min(...ds)).toBeGreaterThan(2.0);
  });

  it('slows vehicle on normal barricade impact and disables obstacle temporarily', () => {
    const sys = new ObstacleSystem(track);
    const bar = sys.states.find((s) => s.def.type === 'barricade')!;
    const v = createVehicleState('p', 'Player', true, spec, bar.s, bar.currentD);
    v.vs = 70;
    const events: HudEvent[] = [];

    resolveObstacleCollisions([v], sys.states, track, events);
    expect(v.vs).toBeLessThan(60);
    expect(bar.brokenTimer).toBeGreaterThan(2.0);
    expect(events.some((e) => e.type === 'obstacle-hit')).toBe(true);

    // Calling again immediately does NOT double-hit while broken
    const afterSpeed = v.vs;
    resolveObstacleCollisions([v], sys.states, track, events);
    expect(v.vs).toBe(afterSpeed);
  });

  it('smashes barricade during Nitro/Overdrive retaining >90% speed and refunding nitro', () => {
    const sys = new ObstacleSystem(track);
    const bar = sys.states.find((s) => s.def.type === 'barricade')!;
    const v = createVehicleState('p', 'Player', true, spec, bar.s, bar.currentD);
    v.vs = 95;
    v.nitro = 50;
    v.isBoosting = true;
    const events: HudEvent[] = [];

    resolveObstacleCollisions([v], sys.states, track, events);
    expect(v.vs).toBeGreaterThan(88);
    expect(v.nitro).toBeCloseTo(56, 4);
    expect(v.obstacleSmashCount).toBe(1);
    expect(events.some((e) => e.type === 'obstacle-smash')).toBe(true);
  });

  it('skips collision when jumping high above barricade', () => {
    const sys = new ObstacleSystem(track);
    const bar = sys.states.find((s) => s.def.type === 'barricade')!;
    const v = createVehicleState('p', 'Player', true, spec, bar.s, bar.currentD);
    v.vs = 85;
    v.h = bar.def.height + 0.8;

    resolveObstacleCollisions([v], sys.states, track);
    expect(v.vs).toBe(85);
    expect(bar.brokenTimer).toBe(0);
  });

  it('awards drone evade nitro once per pass at high speed', () => {
    const sys = new ObstacleSystem(track);
    const drone = sys.states.find((s) => s.def.type === 'drone')!;
    const passD = drone.currentD + drone.def.width * 0.5 + 1.8;
    const v = createVehicleState('p', 'Player', true, spec, drone.s, passD);
    v.speed = 70;
    v.nitro = 25;
    const events: HudEvent[] = [];

    resolveObstacleCollisions([v], sys.states, track, events);
    resolveObstacleCollisions([v], sys.states, track, events);

    expect(v.nitro).toBeCloseTo(35, 4);
    expect(events.filter((e) => e.type === 'drone-evade')).toHaveLength(1);
  });
});
