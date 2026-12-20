import { ObstacleRuntimeState } from '../track/ObstacleSystem';
import { TrackSpline } from '../track/TrackSpline';
import { AIDifficulty, AIPersonality, InputState, VehicleState } from '../types/game';

interface AIProfile {
  baseThrottle: number;
  apexFactor: number;
  laneBias: number;
  nitroThreshold: number;
  driftThreshold: number;
  maglevBoostMult: number;
}

const PROFILES: Record<AIPersonality, AIProfile> = {
  aggressive: { baseThrottle: 0.96, apexFactor: 0.52, laneBias: -1.5, nitroThreshold: 45, driftThreshold: 0.0082, maglevBoostMult: 1.0 },
  apex: { baseThrottle: 0.94, apexFactor: 0.68, laneBias: 0.0, nitroThreshold: 60, driftThreshold: 0.0074, maglevBoostMult: 1.0 },
  sprinter: { baseThrottle: 0.98, apexFactor: 0.35, laneBias: 2.0, nitroThreshold: 38, driftThreshold: 0.009, maglevBoostMult: 1.0 },
  steady: { baseThrottle: 0.90, apexFactor: 0.45, laneBias: -3.2, nitroThreshold: 65, driftThreshold: 0.0095, maglevBoostMult: 0.96 },
  'maglev-ace': { baseThrottle: 0.93, apexFactor: 0.58, laneBias: 3.0, nitroThreshold: 55, driftThreshold: 0.008, maglevBoostMult: 1.05 },
};

const DIFFICULTY_TUNING: Record<AIDifficulty, { paceMult: number; nitroOffset: number; cornerSpeed: number }> = {
  rookie: { paceMult: 0.85, nitroOffset: 24, cornerSpeed: 0.86 },
  pro: { paceMult: 0.97, nitroOffset: 0, cornerSpeed: 0.94 },
  apex: { paceMult: 1.04, nitroOffset: -14, cornerSpeed: 0.99 },
};

export function computeAIInput(
  ai: VehicleState,
  player: VehicleState | null,
  allVehicles: VehicleState[],
  track: TrackSpline,
  obstacles?: ObstacleRuntimeState[],
  difficulty: AIDifficulty = 'pro'
): InputState {
  // Eliminated racers pull gently toward the barrier and coast down
  if (ai.eliminated) {
    const frame = track.sampleAt(ai.s);
    const pullD = Math.min(frame.halfWidth - 2.4, Math.abs(ai.d) + 3.0) * (ai.d >= 0 ? 1 : -1);
    const steer = Math.max(-0.5, Math.min(0.5, (pullD - ai.d) * 0.08 - ai.heading));
    return {
      throttle: 0.12,
      brake: ai.vs > 20 ? 0.55 : 0,
      steer,
      drift: false,
      nitro: false,
      airBrakeLeft: false,
      airBrakeRight: false,
    };
  }

  const personality = ai.aiPersonality ?? 'steady';
  const profile = PROFILES[personality];
  const diff = DIFFICULTY_TUNING[difficulty];
  const frame = track.sampleAt(ai.s);
  const corner = track.getUpcomingCorner(ai.s, 18, 95);

  let targetD = profile.laneBias;
  if (corner.direction !== 0) {
    const insideLimit = frame.halfWidth * profile.apexFactor;
    targetD = corner.direction * insideLimit;
  } else {
    for (const bp of track.boostPadsResolved) {
      const ds = track.signedDeltaS(ai.s, bp.s);
      if (ds > 10 && ds < 68 && Math.abs(bp.d - ai.d) < (difficulty === 'apex' ? 8.2 : 6.5)) {
        targetD = bp.d;
        break;
      }
    }
  }

  for (const other of allVehicles) {
    if (other.id === ai.id || other.eliminated) continue;
    const ds = track.signedDeltaS(ai.s, other.s);
    const dd = other.d - ai.d;
    if (ds > 4 && ds < 22 && Math.abs(dd) < 2.8) {
      targetD =
        other.d > 0
          ? Math.max(-frame.halfWidth + 3.5, other.d - 4.2)
          : Math.min(frame.halfWidth - 3.5, other.d + 4.2);
    }
  }

  if (obstacles) {
    for (const obs of obstacles) {
      if (obs.brokenTimer > 0) continue;
      const ds = track.signedDeltaS(ai.s, obs.s);
      if (ds > 6 && ds < 82) {
        const clearance = obs.def.width * 0.5 + 3.0;
        if (Math.abs(targetD - obs.currentD) < clearance) {
          const leftRoom = obs.currentD + frame.halfWidth - 2.6;
          const rightRoom = frame.halfWidth - 2.6 - obs.currentD;
          targetD = rightRoom >= leftRoom ? obs.currentD + clearance + 1.2 : obs.currentD - clearance - 1.2;
          break;
        }
      }
    }
  }

  targetD = Math.max(-frame.halfWidth + 2.8, Math.min(frame.halfWidth - 2.8, targetD));

  const dErr = targetD - ai.d;
  const desiredHeading = Math.max(-0.52, Math.min(0.52, dErr * 0.052 + corner.signedPeak * 12));
  const headingErr = desiredHeading - ai.heading;
  const steer = Math.max(-1, Math.min(1, headingErr * 2.2));

  let paceMod = diff.paceMult;
  if (player && !player.finished && !player.eliminated) {
    const gap = ai.totalProgress - player.totalProgress;
    if (gap > 150) paceMod *= 0.9;
    else if (gap < -170 && difficulty !== 'rookie') paceMod *= 1.05;
  }

  if (ai.mode === 'maglev') {
    paceMod *= profile.maglevBoostMult;
  }

  const sharpCorner = Math.abs(frame.curvature) > profile.driftThreshold;
  const throttle = Math.min(1, profile.baseThrottle * paceMod * (sharpCorner ? diff.cornerSpeed : 1.0));
  const drift = ai.mode === 'street' && sharpCorner && Math.abs(steer) > 0.35 && ai.vs > 52;
  const nitroReq = Math.max(20, profile.nitroThreshold + diff.nitroOffset);
  const nitro = corner.severity < 0.25 && ai.nitro >= nitroReq && ai.vs > 55 && !drift;

  return {
    throttle,
    brake: corner.severity > 0.82 && ai.vs > 85 ? 0.28 : 0,
    steer,
    drift,
    nitro,
    airBrakeLeft: false,
    airBrakeRight: false,
  };
}
