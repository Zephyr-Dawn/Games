import { ObstacleRuntimeState } from '../track/ObstacleSystem';
import { TrackSpline } from '../track/TrackSpline';
import { AIPersonality, InputState, VehicleState } from '../types/game';

interface AIProfile {
  baseThrottle: number;
  apexFactor: number;
  laneBias: number;
  nitroThreshold: number;
  driftThreshold: number;
  maglevBoostMult: number;
}

const PROFILES: Record<AIPersonality, AIProfile> = {
  aggressive: {
    baseThrottle: 0.96,
    apexFactor: 0.52,
    laneBias: -1.5,
    nitroThreshold: 45,
    driftThreshold: 0.0082,
    maglevBoostMult: 1.0,
  },
  apex: {
    baseThrottle: 0.94,
    apexFactor: 0.68,
    laneBias: 0.0,
    nitroThreshold: 60,
    driftThreshold: 0.0074,
    maglevBoostMult: 1.0,
  },
  sprinter: {
    baseThrottle: 0.98,
    apexFactor: 0.35,
    laneBias: 2.0,
    nitroThreshold: 38,
    driftThreshold: 0.009,
    maglevBoostMult: 1.0,
  },
  steady: {
    baseThrottle: 0.90,
    apexFactor: 0.45,
    laneBias: -3.2,
    nitroThreshold: 65,
    driftThreshold: 0.0095,
    maglevBoostMult: 0.96,
  },
  'maglev-ace': {
    baseThrottle: 0.93,
    apexFactor: 0.58,
    laneBias: 3.0,
    nitroThreshold: 55,
    driftThreshold: 0.008,
    maglevBoostMult: 1.05,
  },
};

export function computeAIInput(
  ai: VehicleState,
  player: VehicleState | null,
  allVehicles: VehicleState[],
  track: TrackSpline,
  obstacles?: ObstacleRuntimeState[]
): InputState {
  const personality = ai.aiPersonality ?? 'steady';
  const profile = PROFILES[personality];
  const frame = track.sampleAt(ai.s);
  const corner = track.getUpcomingCorner(ai.s, 18, 95);

  // Target lane: hug inside apex of upcoming turn, gently weave toward boost pads
  let targetD = profile.laneBias;
  if (corner.direction !== 0) {
    const insideLimit = frame.halfWidth * profile.apexFactor;
    targetD = corner.direction * insideLimit;
  } else {
    // Check for nearby boost pad ahead
    for (const bp of track.boostPadsResolved) {
      const ds = track.signedDeltaS(ai.s, bp.s);
      if (ds > 10 && ds < 65 && Math.abs(bp.d - ai.d) < 6.5) {
        targetD = bp.d;
        break;
      }
    }
  }

  // Dodge cars directly ahead
  for (const other of allVehicles) {
    if (other.id === ai.id) continue;
    const ds = track.signedDeltaS(ai.s, other.s);
    const dd = other.d - ai.d;
    if (ds > 4 && ds < 22 && Math.abs(dd) < 2.8) {
      targetD = other.d > 0 ? Math.max(-frame.halfWidth + 3.5, other.d - 4.2) : Math.min(frame.halfWidth - 3.5, other.d + 4.2);
    }
  }

  // Steer around upcoming active obstacles
  if (obstacles) {
    for (const obs of obstacles) {
      if (obs.brokenTimer > 0) continue;
      const ds = track.signedDeltaS(ai.s, obs.s);
      if (ds > 6 && ds < 82) {
        const clearance = obs.def.width * 0.5 + 3.0;
        if (Math.abs(targetD - obs.currentD) < clearance) {
          const leftRoom = obs.currentD + frame.halfWidth - 2.6;
          const rightRoom = frame.halfWidth - 2.6 - obs.currentD;
          targetD =
            rightRoom >= leftRoom
              ? obs.currentD + clearance + 1.2
              : obs.currentD - clearance - 1.2;
          break;
        }
      }
    }
  }

  targetD = Math.max(-frame.halfWidth + 2.8, Math.min(frame.halfWidth - 2.8, targetD));

  // Pure pursuit steering toward (targetD, lookahead)
  const dErr = targetD - ai.d;
  const desiredHeading = Math.max(-0.55, Math.min(0.55, dErr * 0.052 + corner.signedPeak * 12));
  const headingErr = desiredHeading - ai.heading;
  const steer = Math.max(-1, Math.min(1, headingErr * 2.4));

  // Gentle, natural pace modulation (adjusts throttle slightly, never cheats/teleports)
  let paceMod = 1.0;
  if (player && !player.finished) {
    const gap = ai.totalProgress - player.totalProgress;
    if (gap > 140) {
      // Slightly relax ahead of player so races stay exciting
      paceMod = 0.88;
    } else if (gap < -160) {
      paceMod = 1.04;
    }
  }

  if (ai.mode === 'maglev') {
    paceMod *= profile.maglevBoostMult;
  }

  const sharpCorner = Math.abs(frame.curvature) > profile.driftThreshold;
  const throttle = Math.min(1, profile.baseThrottle * paceMod * (sharpCorner ? 0.92 : 1.0));
  const drift = ai.mode === 'street' && sharpCorner && Math.abs(steer) > 0.35 && ai.vs > 52;
  const nitro =
    corner.severity < 0.25 &&
    ai.nitro >= profile.nitroThreshold &&
    ai.vs > 55 &&
    !drift;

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
