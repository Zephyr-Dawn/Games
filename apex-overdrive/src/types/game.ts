export type TrackZoneType = 'street' | 'maglev' | 'tunnel';
export type DriveMode = 'street' | 'maglev';
export type ObstacleType = 'barricade' | 'drone' | 'pylon';
export type GamePhase = 'menu' | 'countdown' | 'racing' | 'paused' | 'finished';
export type GameMode = 'race' | 'time-attack';
export type GraphicsQuality = 'high' | 'low';
export type CameraMode = 'chase' | 'low' | 'wide';

export type AIPersonality = 'aggressive' | 'apex' | 'sprinter' | 'steady' | 'maglev-ace';

export interface CarSpec {
  id: string;
  name: string;
  cnName: string;
  code: string;
  tagline: string;
  primaryColor: string;
  accentColor: string;
  bodyColor: string;
  /** Multiplier around 1.0 */
  topSpeed: number;
  /** Multiplier around 1.0 */
  accel: number;
  /** Multiplier around 1.0 */
  handling: number;
  /** Multiplier around 1.0 */
  driftChargeRate: number;
  /** Multiplier around 1.0 */
  maglevBonus: number;
}

export interface TrackControlPoint {
  x: number;
  y: number;
  z: number;
  bankDeg: number;
  halfWidth: number;
  zone: TrackZoneType;
}

export interface BoostPadDef {
  sRatio: number;
  d: number;
  length: number;
  width: number;
}

export interface JumpRampDef {
  sStartRatio: number;
  length: number;
  height: number;
  dMin?: number;
  dMax?: number;
}

export interface ObstacleDef {
  id: string;
  type: ObstacleType;
  sRatio: number;
  d: number;
  width: number;
  height: number;
  patrolAmp?: number;
  patrolSpeed?: number;
  patrolPhase?: number;
}

export interface TrackDef {
  id: string;
  name: string;
  cnName: string;
  subtitle: string;
  laps: number;
  skyTopHex: number;
  skyHorizonHex: number;
  fogHex: number;
  accentHex: number;
  controlPoints: TrackControlPoint[];
  boostPads: BoostPadDef[];
  jumpRamps: JumpRampDef[];
  obstacles: ObstacleDef[];
}

export interface InputState {
  throttle: number;
  brake: number;
  steer: number;
  drift: boolean;
  nitro: boolean;
  airBrakeLeft: boolean;
  airBrakeRight: boolean;
}

export interface VehicleState {
  id: string;
  name: string;
  isPlayer: boolean;
  carSpec: CarSpec;
  aiPersonality?: AIPersonality;

  /** Arc-length along spline [0, totalLength) */
  s: number;
  /** Lateral offset from centerline (-halfWidth .. +halfWidth) */
  d: number;
  /** Height above road surface */
  h: number;

  /** Forward speed in car-facing frame (m/s) */
  vs: number;
  /** Lateral velocity in car-facing frame (m/s) */
  vd: number;
  /** Vertical velocity (m/s) */
  vh: number;
  /** Magnitude of planar speed (m/s) */
  speed: number;
  /** Heading offset relative to track tangent (radians, + = right) */
  heading: number;

  /** Extra visual attitude offsets (decoupled from physics) */
  visualYaw: number;
  visualRoll: number;
  visualPitch: number;
  wheelSpin: number;
  steerVisual: number;

  mode: DriveMode;
  /** 0 = street wheels, 1 = maglev hover pods */
  morphFactor: number;

  isDrifting: boolean;
  driftDir: number; // -1 left, 0 none, +1 right
  driftTime: number;
  driftTier: 0 | 1 | 2 | 3;
  driftComboScore: number;
  totalDriftScore: number;

  nitro: number; // 0..100
  isBoosting: boolean;
  isOverdrive: boolean;
  miniTurboTimer: number;
  miniTurboStrength: number;
  boostPadTimer: number;
  lastBoostPadIndex: number;

  airborne: boolean;
  airtimeCurrent: number;
  airtimeTotal: number;
  wallScrapeTimer: number;
  wallScrapeSide: -1 | 0 | 1;
  obstacleHitTimer: number;
  obstacleSmashCount: number;
  obstacleCooldowns: Record<string, number>;
  topSpeedReached: number;
  nearMissCount: number;
  nearMissCooldowns: Record<string, number>;

  lap: number;
  maxLapProgress: number;
  totalProgress: number;
  lapStartTimeMs: number;
  bestLapMs: number | null;
  lastLapMs: number | null;
  finished: boolean;
  finishTimeMs: number | null;
  rank: number;
  wrongWay: boolean;

  /** Smooth race clock in seconds used for hover bob & effects */
  simTime: number;
  /** Total elapsed race time in ms */
  raceTimeMs: number;

  /** Edge-trigger tracking flags */
  justLanded: boolean;
  justWallHit: boolean;
}

export type HudEventType =
  | 'transform-maglev'
  | 'transform-street'
  | 'drift-boost'
  | 'boost-pad'
  | 'overdrive'
  | 'near-miss'
  | 'airtime'
  | 'lap'
  | 'final-lap'
  | 'finish'
  | 'wrong-way'
  | 'obstacle-hit'
  | 'obstacle-smash'
  | 'drone-evade';

export interface HudEvent {
  id: number;
  type: HudEventType;
  label: string;
  sublabel?: string;
  color: string;
  ttl: number;
}

export interface RaceTelemetry {
  trackId: string;
  trackName: string;
  carName: string;
  rank: number;
  totalCars: number;
  finishTimeMs: number;
  bestLapMs: number | null;
  isNewRecord: boolean;
  topSpeedKmh: number;
  totalDriftScore: number;
  nearMissCount: number;
  obstacleSmashCount: number;
  mode: GameMode;
}
