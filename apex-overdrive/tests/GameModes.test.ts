import { describe, expect, it } from 'vitest';
import { computeAIInput } from '../src/ai/AIController';
import { applyLiveryToSpec, CAR_SPECS } from '../src/config/cars';
import {
  awardRaceXp,
  computeMedal,
  createDefaultProfile,
} from '../src/config/profile';
import {
  EliminationController,
  GP_POINTS,
  GrandPrixController,
} from '../src/game/ModeManager';
import { createVehicleState } from '../src/physics/VehiclePhysics';
import { TRACK_PRESETS } from '../src/track/TrackPresets';
import { TrackSpline } from '../src/track/TrackSpline';

describe('GameModes & Progression', () => {
  const spec = CAR_SPECS[0];

  it('EliminationController eliminates strictly lowest active racer and crowns last survivor', () => {
    const elim = new EliminationController();
    const v1 = createVehicleState('a', 'A', true, spec, 300, 0);
    v1.totalProgress = 300;
    const v2 = createVehicleState('b', 'B', false, spec, 200, 0);
    v2.totalProgress = 200;
    const v3 = createVehicleState('c', 'C', false, spec, 100, 0);
    v3.totalProgress = 100;

    // First knockout -> c (100)
    const r1 = elim.step(25.1, [v1, v2, v3]);
    expect(r1.eliminatedId).toBe('c');
    expect(v3.eliminated).toBe(true);
    expect(r1.winnerId).toBeNull();

    // Second knockout ignores already eliminated c -> eliminates b (200), crowns a
    const r2 = elim.step(22.1, [v1, v2, v3]);
    expect(r2.eliminatedId).toBe('b');
    expect(v2.eliminated).toBe(true);
    expect(r2.winnerId).toBe('a');
    expect(v1.finished).toBe(true);
  });

  it('GrandPrixController accumulates championship points across 3 stages', () => {
    const gp = new GrandPrixController(['neo-tokyo-skyway', 'solaris-canyon', 'aether-orbital']);
    const p = createVehicleState('p', 'Player', true, spec, 10, 0);
    const a = createVehicleState('a', 'AI-A', false, spec, 10, 0);
    p.rank = 1;
    a.rank = 2;
    gp.recordStageResults([p, a]);
    expect(gp.standings[0].id).toBe('p');
    expect(gp.standings[0].points).toBe(GP_POINTS[0]);
    expect(gp.standings[1].points).toBe(GP_POINTS[1]);

    expect(gp.advanceStage()).toBe(true);
    p.rank = 2;
    a.rank = 1;
    gp.recordStageResults([p, a]);
    expect(gp.standings[0].points).toBe(GP_POINTS[0] + GP_POINTS[1]);

    expect(gp.advanceStage()).toBe(true);
    expect(gp.isFinalStage).toBe(true);
    expect(gp.advanceStage()).toBe(false);
  });

  it('computes Time Attack medals and awards XP/level-ups accurately', () => {
    const targets = { gold: 32000, silver: 38000, bronze: 46000 };
    expect(computeMedal(31000, targets)).toBe('gold');
    expect(computeMedal(35000, targets)).toBe('silver');
    expect(computeMedal(42000, targets)).toBe('bronze');
    expect(computeMedal(50000, targets)).toBeNull();

    const profile = createDefaultProfile();
    const res = awardRaceXp(profile, 1, 'grand-prix', 1500, true);
    expect(res.xpEarned).toBeGreaterThan(400);
    expect(res.leveledUp).toBe(true);
    expect(profile.level).toBeGreaterThan(1);
    expect(profile.grandPrixTitles).toBe(1);
  });

  it('applies custom paint livery without mutating factory spec', () => {
    const repainted = applyLiveryToSpec(spec, 'solaris');
    expect(repainted.primaryColor).toBe('#f59e0b');
    expect(spec.primaryColor).not.toBe('#f59e0b');
  });

  it('AI apex difficulty delivers stronger pace than rookie difficulty', () => {
    const track = new TrackSpline(TRACK_PRESETS[2]); // Solaris Canyon
    const ai = createVehicleState('ai', 'Rival', false, spec, 50, 0, 'steady');
    ai.vs = 70;
    const rookie = computeAIInput(ai, null, [ai], track, undefined, 'rookie');
    const apex = computeAIInput(ai, null, [ai], track, undefined, 'apex');
    expect(apex.throttle).toBeGreaterThan(rookie.throttle);
  });
});
