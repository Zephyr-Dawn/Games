import { GameMode, MedalTier } from '../types/game';

const PROFILE_KEY = 'apex-overdrive:profile:v1';

export interface PilotProfile {
  callsign: string;
  xp: number;
  level: number;
  racesCompleted: number;
  wins: number;
  grandPrixTitles: number;
  bestDriftScore: number;
  bestLaps: Record<string, number>;
  medals: Record<string, MedalTier>;
  selectedLiveryByCar: Record<string, string>;
}

const MEDAL_RANK: Record<NonNullable<MedalTier>, number> = {
  bronze: 1,
  silver: 2,
  gold: 3,
};

export function createDefaultProfile(): PilotProfile {
  return {
    callsign: 'PILOT // 01',
    xp: 0,
    level: 1,
    racesCompleted: 0,
    wins: 0,
    grandPrixTitles: 0,
    bestDriftScore: 0,
    bestLaps: {},
    medals: {},
    selectedLiveryByCar: {},
  };
}

export function xpForNextLevel(level: number): number {
  return 250 + (level - 1) * 150;
}

export function loadProfile(): PilotProfile {
  const base = createDefaultProfile();
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<PilotProfile>;
    return {
      ...base,
      ...parsed,
      bestLaps: { ...(parsed.bestLaps ?? {}) },
      medals: { ...(parsed.medals ?? {}) },
      selectedLiveryByCar: { ...(parsed.selectedLiveryByCar ?? {}) },
    };
  } catch {
    return base;
  }
}

export function saveProfile(profile: PilotProfile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage errors (e.g., private mode / Node tests)
  }
}

export function computeMedal(
  bestLapMs: number | null,
  targets: { gold: number; silver: number; bronze: number }
): MedalTier {
  if (bestLapMs === null || !Number.isFinite(bestLapMs) || bestLapMs <= 0) return null;
  if (bestLapMs <= targets.gold) return 'gold';
  if (bestLapMs <= targets.silver) return 'silver';
  if (bestLapMs <= targets.bronze) return 'bronze';
  return null;
}

export function isBetterMedal(candidate: MedalTier, current: MedalTier | undefined): boolean {
  if (!candidate) return false;
  if (!current) return true;
  return MEDAL_RANK[candidate] > MEDAL_RANK[current];
}

export function awardRaceXp(
  profile: PilotProfile,
  rank: number,
  mode: GameMode,
  driftScore: number,
  isGrandPrixWin = false
): { xpEarned: number; leveledUp: boolean } {
  const rankBonus = Math.max(20, (7 - Math.min(6, Math.max(1, rank))) * 35);
  const modeMult = mode === 'grand-prix' ? 1.35 : mode === 'elimination' ? 1.2 : mode === 'time-attack' ? 0.9 : 1.0;
  const driftBonus = Math.min(180, Math.round(Math.max(0, driftScore) * 0.04));
  const gpBonus = isGrandPrixWin ? 240 : 0;
  const xpEarned = Math.round((rankBonus + driftBonus) * modeMult + gpBonus);

  profile.xp += xpEarned;
  profile.racesCompleted += 1;
  if (rank === 1 && mode !== 'time-attack') profile.wins += 1;
  if (isGrandPrixWin) profile.grandPrixTitles += 1;
  if (driftScore > profile.bestDriftScore) profile.bestDriftScore = Math.round(driftScore);

  let leveledUp = false;
  while (profile.xp >= xpForNextLevel(profile.level)) {
    profile.xp -= xpForNextLevel(profile.level);
    profile.level += 1;
    leveledUp = true;
  }

  return { xpEarned, leveledUp };
}
