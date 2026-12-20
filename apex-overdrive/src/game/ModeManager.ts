import { GrandPrixStanding, HudEvent, VehicleState } from '../types/game';

export const GP_POINTS = [10, 7, 5, 3, 2, 1] as const;
export const ELIMINATION_INTERVAL_SEC = 25;
export const ELIMINATION_NEXT_SEC = 22;
export const GP_SERIES_TRACKS = ['neo-tokyo-skyway', 'solaris-canyon', 'aether-orbital'] as const;

let modeEventId = 100000;

export interface EliminationStepResult {
  playerEliminated: boolean;
  eliminatedId: string | null;
  winnerId: string | null;
}

export class EliminationController {
  timerSec = ELIMINATION_INTERVAL_SEC;
  readonly eliminatedOrder: string[] = [];
  private lastWarnSec = -1;

  reset(): void {
    this.timerSec = ELIMINATION_INTERVAL_SEC;
    this.eliminatedOrder.length = 0;
    this.lastWarnSec = -1;
  }

  step(
    dt: number,
    vehicles: VehicleState[],
    outEvents?: HudEvent[]
  ): EliminationStepResult {
    const active = vehicles.filter((v) => !v.eliminated && !v.finished);
    if (active.length <= 1) {
      return {
        playerEliminated: false,
        eliminatedId: null,
        winnerId: active[0]?.id ?? null,
      };
    }

    this.timerSec = Math.max(0, this.timerSec - dt);

    const sortedActive = [...active].sort((a, b) => b.totalProgress - a.totalProgress);
    const lastRacer = sortedActive[sortedActive.length - 1];

    // Warn player in final 5 seconds when sitting in elimination slot
    if (this.timerSec <= 5.0 && this.timerSec > 0 && lastRacer.isPlayer) {
      const whole = Math.ceil(this.timerSec);
      if (whole !== this.lastWarnSec) {
        this.lastWarnSec = whole;
        outEvents?.push({
          id: modeEventId++,
          type: 'elimination-warn',
          label: `ELIMINATION IN ${whole}s!`,
          sublabel: '垫底危险 · 加速超车!',
          color: '#ff3344',
          ttl: 0.9,
        });
      }
    }

    if (this.timerSec > 0) {
      return { playerEliminated: false, eliminatedId: null, winnerId: null };
    }

    // Knock out strictly the lowest-progress active racer
    lastRacer.eliminated = true;
    this.eliminatedOrder.push(lastRacer.id);
    this.lastWarnSec = -1;

    outEvents?.push({
      id: modeEventId++,
      type: 'elimination',
      label: lastRacer.isPlayer ? 'ELIMINATED!' : `${lastRacer.name} OUT`,
      sublabel: lastRacer.isPlayer ? '已被淘汰出局' : '垫底淘汰 · 下一轮开始',
      color: lastRacer.isPlayer ? '#ff2a55' : '#f59e0b',
      ttl: 2.0,
    });

    const remaining = active.filter((v) => !v.eliminated);
    let winnerId: string | null = null;
    if (remaining.length === 1) {
      const winner = remaining[0];
      winner.finished = true;
      winner.finishTimeMs = winner.raceTimeMs;
      winner.rank = 1;
      winnerId = winner.id;
    } else {
      this.timerSec = ELIMINATION_NEXT_SEC;
    }

    return {
      playerEliminated: lastRacer.isPlayer,
      eliminatedId: lastRacer.id,
      winnerId,
    };
  }

  getLastActiveId(vehicles: VehicleState[]): string | null {
    const active = vehicles.filter((v) => !v.eliminated && !v.finished);
    if (active.length <= 1) return null;
    active.sort((a, b) => a.totalProgress - b.totalProgress);
    return active[0].id;
  }
}

export class GrandPrixController {
  readonly trackIds: string[];
  stageIndex = 0;
  standings: GrandPrixStanding[] = [];

  constructor(trackIds: readonly string[] = GP_SERIES_TRACKS) {
    this.trackIds = [...trackIds];
  }

  get currentTrackId(): string {
    return this.trackIds[this.stageIndex] ?? this.trackIds[0];
  }

  get totalStages(): number {
    return this.trackIds.length;
  }

  get isFinalStage(): boolean {
    return this.stageIndex >= this.trackIds.length - 1;
  }

  reset(): void {
    this.stageIndex = 0;
    this.standings = [];
  }

  recordStageResults(vehicles: VehicleState[]): GrandPrixStanding[] {
    const byId = new Map<string, GrandPrixStanding>();
    for (const s of this.standings) {
      byId.set(s.id, { ...s, lastPoints: 0 });
    }

    const ordered = [...vehicles].sort((a, b) => a.rank - b.rank);
    for (let i = 0; i < ordered.length; i++) {
      const v = ordered[i];
      const rank = i + 1;
      const pts = GP_POINTS[Math.min(rank - 1, GP_POINTS.length - 1)] ?? 1;
      const existing = byId.get(v.id);
      if (existing) {
        existing.points += pts;
        existing.lastPoints = pts;
        existing.lastRank = rank;
      } else {
        byId.set(v.id, {
          id: v.id,
          name: v.name,
          isPlayer: v.isPlayer,
          points: pts,
          lastPoints: pts,
          lastRank: rank,
          color: v.carSpec.primaryColor,
        });
      }
    }

    this.standings = [...byId.values()].sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      return a.lastRank - b.lastRank;
    });
    return this.standings;
  }

  advanceStage(): boolean {
    if (this.isFinalStage) return false;
    this.stageIndex += 1;
    return true;
  }

  getPlayerChampionshipRank(): number {
    const idx = this.standings.findIndex((s) => s.isPlayer);
    return idx >= 0 ? idx + 1 : 1;
  }
}
