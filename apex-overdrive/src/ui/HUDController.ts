import { ObstacleRuntimeState } from '../track/ObstacleSystem';
import { TrackSpline } from '../track/TrackSpline';
import { CameraMode, GameMode, GraphicsQuality, HudEvent, VehicleState } from '../types/game';
import { MinimapRenderer } from './MinimapRenderer';

export interface HudCallbacks {
  onToggleCamera: () => void;
  onToggleMute: () => void;
  onToggleQuality: () => void;
  onTogglePause: () => void;
}

export interface HudModeContext {
  mode: GameMode;
  eliminationTimerSec?: number;
  eliminationLastId?: string | null;
  gpStageText?: string;
}

export class HUDController {
  private readonly root: HTMLElement;
  private readonly minimap = new MinimapRenderer(156);

  private readonly speedEl: HTMLElement;
  private readonly gearEl: HTMLElement;
  private readonly modePillEl: HTMLElement;
  private readonly rankEl: HTMLElement;
  private readonly rankTotalEl: HTMLElement;
  private readonly lapEl: HTMLElement;
  private readonly timerEl: HTMLElement;
  private readonly bestLapEl: HTMLElement;
  private readonly modeStatusEl: HTMLElement;
  private readonly standingsStripEl: HTMLElement;
  private readonly nitroFillEl: HTMLElement;
  private readonly nitroTextEl: HTMLElement;
  private readonly nitroBoxEl: HTMLElement;
  private readonly driftWrapEl: HTMLElement;
  private readonly driftTierEl: HTMLElement;
  private readonly driftScoreEl: HTMLElement;
  private readonly cornerWarnEl: HTMLElement;
  private readonly wrongWayEl: HTMLElement;
  private readonly toastFeedEl: HTMLElement;
  private readonly countdownEl: HTMLElement;
  private readonly muteBtnEl: HTMLButtonElement;
  private readonly qualBtnEl: HTMLButtonElement;
  private readonly camBtnEl: HTMLButtonElement;
  private readonly fpsEl: HTMLElement;

  private lastSpeedText = '';
  private lastGearText = '';
  private lastModeText = '';
  private lastRankText = '';
  private lastLapText = '';
  private lastTimerText = '';
  private lastBestText = '';
  private standingsTick = 0;
  private activeToasts: Array<{ id: number; el: HTMLElement; ttl: number }> = [];

  constructor(container: HTMLElement, callbacks: HudCallbacks) {
    this.root = document.createElement('div');
    this.root.className = 'hud-root hidden';
    this.root.innerHTML = `
      <div class="hud-top-left-col">
        <div class="hud-top-left">
          <div class="hud-panel rank-panel">
            <div class="hud-label">POSITION</div>
            <div class="rank-row"><span class="rank-num">1</span><span class="rank-total">/ 6</span></div>
          </div>
          <div class="hud-panel lap-panel">
            <div class="hud-label">LAP / 圈数</div>
            <div class="lap-num">1 / 3</div>
          </div>
          <div class="hud-panel timer-panel">
            <div class="hud-label">TIME / BEST</div>
            <div class="timer-val">00:00.00</div>
            <div class="best-val">BEST --:--.--</div>
          </div>
        </div>
        <div class="standings-strip hidden"></div>
      </div>

      <div class="hud-top-center">
        <div class="mode-status-bar hidden"></div>
        <div class="corner-warn hidden"></div>
        <div class="wrong-way hidden">⚠ WRONG WAY // 逆行 ⚠</div>
        <div class="toast-feed"></div>
      </div>

      <div class="hud-top-right">
        <div class="hud-quick-bar">
          <span class="fps-chip">60 FPS</span>
          <button class="hud-chip" data-act="cam" title="切换视角 (C)">CAM: CHASE</button>
          <button class="hud-chip" data-act="qual" title="画质">FX: HIGH</button>
          <button class="hud-chip" data-act="mute" title="静音 (M)">SFX ON</button>
          <button class="hud-chip" data-act="pause" title="暂停 (ESC)">II</button>
        </div>
        <div class="minimap-box"></div>
      </div>

      <div class="hud-center-overlay">
        <div class="countdown-banner hidden">3</div>
      </div>

      <div class="hud-bottom-left">
        <div class="drift-wrap hidden">
          <div class="drift-tier">DRIFT CHARGE</div>
          <div class="drift-score">+0</div>
        </div>
        <div class="controls-legend">
          <span><kbd>W/S</kbd> 油门/刹车</span>
          <span><kbd>A/D</kbd> 转向</span>
          <span><kbd>SPACE</kbd> 漂移/气刹</span>
          <span><kbd>SHIFT</kbd> 氮气/超载</span>
          <span><kbd>Q/E</kbd> 侧移</span>
          <span><kbd>C</kbd> 视角</span>
          <span><kbd>R</kbd> 复位</span>
        </div>
      </div>

      <div class="hud-bottom-right">
        <div class="mode-pill street">STREET // 街头形态</div>
        <div class="speed-cluster">
          <div class="gear-box">1</div>
          <div class="speed-main">
            <span class="speed-num">000</span>
            <span class="speed-unit">KM/H</span>
          </div>
        </div>
        <div class="nitro-box">
          <div class="nitro-header">
            <span class="nitro-label">NITRO OVERDRIVE</span>
            <span class="nitro-pct">35%</span>
          </div>
          <div class="nitro-track">
            <div class="nitro-fill"></div>
            <div class="nitro-threshold-mark"></div>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('.minimap-box')!.appendChild(this.minimap.element);

    this.speedEl = this.root.querySelector('.speed-num')!;
    this.gearEl = this.root.querySelector('.gear-box')!;
    this.modePillEl = this.root.querySelector('.mode-pill')!;
    this.rankEl = this.root.querySelector('.rank-num')!;
    this.rankTotalEl = this.root.querySelector('.rank-total')!;
    this.lapEl = this.root.querySelector('.lap-num')!;
    this.timerEl = this.root.querySelector('.timer-val')!;
    this.bestLapEl = this.root.querySelector('.best-val')!;
    this.modeStatusEl = this.root.querySelector('.mode-status-bar')!;
    this.standingsStripEl = this.root.querySelector('.standings-strip')!;
    this.nitroFillEl = this.root.querySelector('.nitro-fill')!;
    this.nitroTextEl = this.root.querySelector('.nitro-pct')!;
    this.nitroBoxEl = this.root.querySelector('.nitro-box')!;
    this.driftWrapEl = this.root.querySelector('.drift-wrap')!;
    this.driftTierEl = this.root.querySelector('.drift-tier')!;
    this.driftScoreEl = this.root.querySelector('.drift-score')!;
    this.cornerWarnEl = this.root.querySelector('.corner-warn')!;
    this.wrongWayEl = this.root.querySelector('.wrong-way')!;
    this.toastFeedEl = this.root.querySelector('.toast-feed')!;
    this.countdownEl = this.root.querySelector('.countdown-banner')!;
    this.camBtnEl = this.root.querySelector('[data-act="cam"]')!;
    this.qualBtnEl = this.root.querySelector('[data-act="qual"]')!;
    this.muteBtnEl = this.root.querySelector('[data-act="mute"]')!;
    this.fpsEl = this.root.querySelector('.fps-chip')!;

    this.camBtnEl.addEventListener('click', () => callbacks.onToggleCamera());
    this.qualBtnEl.addEventListener('click', () => callbacks.onToggleQuality());
    this.muteBtnEl.addEventListener('click', () => callbacks.onToggleMute());
    this.root.querySelector('[data-act="pause"]')!.addEventListener('click', () => callbacks.onTogglePause());

    container.appendChild(this.root);
  }

  setVisible(visible: boolean): void {
    this.root.classList.toggle('hidden', !visible);
  }

  setTrack(spline: TrackSpline): void {
    this.minimap.setTrack(spline);
  }

  setCameraLabel(mode: CameraMode): void {
    this.camBtnEl.textContent = `CAM: ${mode.toUpperCase()}`;
  }

  setQualityLabel(q: GraphicsQuality): void {
    this.qualBtnEl.textContent = `FX: ${q.toUpperCase()}`;
  }

  setMuteLabel(muted: boolean): void {
    this.muteBtnEl.textContent = muted ? 'SFX OFF' : 'SFX ON';
  }

  setCountdown(text: string | null, isGo = false): void {
    if (!text) {
      this.countdownEl.classList.add('hidden');
      return;
    }
    this.countdownEl.classList.remove('hidden');
    this.countdownEl.classList.toggle('is-go', isGo);
    this.countdownEl.textContent = text;
  }

  pushEvents(events: HudEvent[]): void {
    for (const ev of events) {
      const el = document.createElement('div');
      el.className = 'toast-item';
      el.style.setProperty('--toast-color', ev.color);
      el.innerHTML = `<span class="toast-title">${ev.label}</span>${
        ev.sublabel ? `<span class="toast-sub">${ev.sublabel}</span>` : ''
      }`;
      this.toastFeedEl.prepend(el);
      this.activeToasts.push({ id: ev.id, el, ttl: ev.ttl });
      while (this.activeToasts.length > 4) {
        this.activeToasts.shift()!.el.remove();
      }
    }
  }

  update(
    player: VehicleState,
    vehicles: VehicleState[],
    track: TrackSpline,
    dt: number,
    fps: number,
    savedBestMs: number | null,
    obstacles?: ObstacleRuntimeState[],
    modeCtx?: HudModeContext
  ): void {
    const kmh = Math.max(0, Math.round(player.speed * 3.6));
    const speedStr = String(kmh).padStart(3, '0');
    if (speedStr !== this.lastSpeedText) {
      this.lastSpeedText = speedStr;
      this.speedEl.textContent = speedStr;
    }

    const gearStr =
      player.mode === 'maglev' ? 'MAG' : player.vs < -1 ? 'R' : String(Math.min(6, Math.max(1, Math.floor(kmh / 56) + 1)));
    if (gearStr !== this.lastGearText) {
      this.lastGearText = gearStr;
      this.gearEl.textContent = gearStr;
      this.gearEl.classList.toggle('is-mag', player.mode === 'maglev');
    }

    const modeStr = player.mode === 'maglev' ? 'MAGLEV // 反重力形态' : 'STREET // 街头形态';
    if (modeStr !== this.lastModeText) {
      this.lastModeText = modeStr;
      this.modePillEl.textContent = modeStr;
      this.modePillEl.className = `mode-pill ${player.mode}`;
    }

    const rankStr = String(player.rank);
    if (rankStr !== this.lastRankText) {
      this.lastRankText = rankStr;
      this.rankEl.textContent = rankStr;
    }
    this.rankTotalEl.textContent = `/ ${vehicles.length}`;

    const lapStr = `${player.lap} / ${track.def.laps}`;
    if (lapStr !== this.lastLapText) {
      this.lastLapText = lapStr;
      this.lapEl.textContent = lapStr;
    }

    const timerStr = formatTime(player.raceTimeMs);
    if (timerStr !== this.lastTimerText) {
      this.lastTimerText = timerStr;
      this.timerEl.textContent = timerStr;
    }

    const bestMs = player.bestLapMs ?? savedBestMs;
    const bestStr = bestMs !== null ? `BEST ${formatTime(bestMs)}` : 'BEST --:--.--';
    if (bestStr !== this.lastBestText) {
      this.lastBestText = bestStr;
      this.bestLapEl.textContent = bestStr;
    }

    // Mode Status Bar (Elimination Timer / Grand Prix Stage / Time Attack Medal Target)
    if (modeCtx) {
      if (modeCtx.mode === 'elimination' && modeCtx.eliminationTimerSec !== undefined) {
        const isDanger = modeCtx.eliminationLastId === player.id;
        this.modeStatusEl.classList.remove('hidden');
        this.modeStatusEl.classList.toggle('danger', isDanger && modeCtx.eliminationTimerSec <= 6.5);
        this.modeStatusEl.classList.toggle('warn', isDanger);
        this.modeStatusEl.textContent = `ELIMINATION IN ${modeCtx.eliminationTimerSec.toFixed(1)}s${isDanger ? ' · 垫底危险!' : ''}`;
      } else if (modeCtx.mode === 'grand-prix' && modeCtx.gpStageText) {
        this.modeStatusEl.classList.remove('hidden', 'danger', 'warn');
        this.modeStatusEl.textContent = modeCtx.gpStageText;
      } else if (modeCtx.mode === 'time-attack') {
        this.modeStatusEl.classList.remove('hidden', 'danger', 'warn');
        this.modeStatusEl.textContent = `GOLD ${formatTime(track.def.medalTimesMs.gold)} · SILVER ${formatTime(track.def.medalTimesMs.silver)}`;
      } else {
        this.modeStatusEl.classList.add('hidden');
      }
    } else {
      this.modeStatusEl.classList.add('hidden');
    }

    // Live AI Standings Strip (updated ~8Hz for silky perf)
    this.standingsTick += dt;
    if (vehicles.length > 1 && this.standingsTick >= 0.12) {
      this.standingsTick = 0;
      const sorted = [...vehicles].sort((a, b) => a.rank - b.rank);
      this.standingsStripEl.classList.remove('hidden');
      this.standingsStripEl.innerHTML = sorted
        .map((v) => {
          const gap = Math.round(v.totalProgress - player.totalProgress);
          const gapStr = v.isPlayer ? 'YOU' : v.eliminated ? 'OUT' : `${gap >= 0 ? '+' : ''}${gap}m`;
          return `<div class="st-row ${v.isPlayer ? 'is-me' : ''} ${v.eliminated ? 'is-out' : ''}">
            <span class="st-rank">${v.rank}</span>
            <span class="st-name">${v.name.split(' ')[0]}</span>
            <span class="st-gap">${gapStr}</span>
          </div>`;
        })
        .join('');
    } else if (vehicles.length <= 1) {
      this.standingsStripEl.classList.add('hidden');
    }

    const nitroPct = Math.round(player.nitro);
    this.nitroFillEl.style.width = `${nitroPct}%`;
    this.nitroTextEl.textContent = player.isOverdrive ? 'OVERDRIVE!' : nitroPct >= 90 ? `READY ${nitroPct}%` : `${nitroPct}%`;
    this.nitroBoxEl.classList.toggle('ready', nitroPct >= 90);
    this.nitroBoxEl.classList.toggle('overdrive', player.isOverdrive);
    this.nitroBoxEl.classList.toggle('boosting', player.isBoosting);

    if (player.isDrifting) {
      this.driftWrapEl.classList.remove('hidden');
      this.driftWrapEl.className = `drift-wrap tier-${player.driftTier}`;
      this.driftTierEl.textContent = player.driftTier === 0 ? 'DRIFTING...' : `DRIFT TIER x${player.driftTier}`;
      this.driftScoreEl.textContent = `+${Math.round(player.driftComboScore)}`;
    } else {
      this.driftWrapEl.classList.add('hidden');
    }

    const corner = track.getUpcomingCorner(player.s, 32, 130);
    if (corner.direction !== 0 && corner.severity > 0.25 && player.speed > 45) {
      this.cornerWarnEl.classList.remove('hidden');
      this.cornerWarnEl.textContent = corner.direction < 0 ? '<<< LEFT TURN // 左急弯' : 'RIGHT TURN // 右急弯 >>>';
      this.cornerWarnEl.classList.toggle('severe', corner.severity > 0.65);
    } else {
      this.cornerWarnEl.classList.add('hidden');
    }

    this.wrongWayEl.classList.toggle('hidden', !player.wrongWay);
    this.fpsEl.textContent = `${fps} FPS`;

    for (let i = this.activeToasts.length - 1; i >= 0; i--) {
      const t = this.activeToasts[i];
      t.ttl -= dt;
      if (t.ttl <= 0) {
        t.el.classList.add('out');
        const el = t.el;
        setTimeout(() => el.remove(), 220);
        this.activeToasts.splice(i, 1);
      }
    }

    this.minimap.render(vehicles, obstacles);
  }

  clearToasts(): void {
    for (const t of this.activeToasts) t.el.remove();
    this.activeToasts = [];
  }
}

export function formatTime(ms: number): string {
  const safe = Math.max(0, ms);
  const mins = Math.floor(safe / 60000);
  const secs = Math.floor((safe % 60000) / 1000);
  const cs = Math.floor((safe % 1000) / 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}
