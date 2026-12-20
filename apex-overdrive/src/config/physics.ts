export const FIXED_DT = 1 / 120;
export const MAX_FRAME_DT = 0.05;

export const PHYSICS_CONFIG = {
  // Base top speeds (m/s). Display km/h = speed * 3.6
  streetTopSpeed: 92, // ~331 km/h
  maglevTopSpeed: 108, // ~389 km/h
  reverseTopSpeed: 28,

  // Acceleration & braking (m/s^2)
  streetAccel: 36,
  maglevAccel: 42,
  brakeDecel: 54,
  coastDrag: 9.5,
  aeroDrag: 0.0022,

  // Nitro / Hyper Overdrive
  nitroStart: 35,
  nitroDrainPerSec: 23,
  nitroOverdriveThreshold: 90,
  nitroBoostAccel: 28,
  nitroSpeedMult: 1.22,
  overdriveBoostAccel: 38,
  overdriveSpeedMult: 1.32,
  nitroPassiveSpeedRatio: 0.74,
  nitroPassiveGainPerSec: 2.6,

  // Drift & Mini-Turbo
  driftMinSpeed: 24,
  driftTierThresholds: [0.55, 1.35, 2.35] as const, // seconds
  driftNitroGainPerSec: 20,
  driftScorePerSec: 180,
  driftMaxSlipRad: 0.56,
  driftSteerTurnRate: 1.15,
  driftLateralGrip: 2.9,
  miniTurboDurations: [0, 0.55, 0.95, 1.45] as const,
  miniTurboStrengths: [0, 14, 21, 29] as const,

  // Boost Pad
  boostPadDuration: 1.15,
  boostPadImpulse: 22,
  boostPadNitroGain: 18,
  boostPadSpeedBonus: 26,

  // Steering & Lateral Grip
  streetLateralGrip: 9.2,
  maglevLateralGrip: 4.8,
  streetSteerRate: 1.18,
  maglevSteerRate: 1.08,
  airBrakeLateralForce: 20,
  airBrakeTurnBonus: 0.62,
  headingRestoreRate: 3.4,
  maxHeadingRad: 0.72,

  // Centripetal push around curved track
  centripetalFactorStreet: 0.58,
  centripetalFactorMaglev: 0.42,

  // Vertical / Hover / Jumps
  maglevHoverHeight: 0.55,
  hoverSpringK: 95,
  hoverDamperC: 14,
  hoverBobAmp: 0.06,
  hoverBobFreq: 7.2,
  gravity: 34, // Heavy arcade gravity -> punchy fast drops
  airtimeNitroPerSec: 17,
  airtimeEventMinSec: 0.35,

  // Walls & Collisions
  wallPadding: 1.25,
  wallRestitution: 0.35,
  wallSpeedRetention: 0.85,
  wallBoostRetention: 0.94,
  wallScrapeDuration: 0.28,
  vehicleRadiusS: 2.6,
  vehicleRadiusD: 1.15,

  // Near miss
  nearMissMinD: 1.8,
  nearMissMaxD: 4.4,
  nearMissMaxS: 3.8,
  nearMissMinSpeed: 50,
  nearMissNitroGain: 12,
  nearMissCooldownSec: 2.5,

  // Morph interpolation speed
  morphSmoothRate: 8.5,
} as const;
