import { CAR_SPECS } from '../config/cars';
import { TRACK_PRESETS } from '../track/TrackPresets';
import { GameMode, GraphicsQuality, RaceTelemetry } from '../types/game';
import { formatTime } from './HUDController';

export interface MenuCallbacks {
  onSelectCar: (carId: string) => void;
  onSelectTrack: (trackId: string) => void;
  onSelectMode: (mode: GameMode) => void;
  onSelectQuality: (quality: GraphicsQuality) => void;
  onTogglePreviewMorph: () => boolean;
  onStartRace: () => void;
  onResume: () => void;
  onRestart: () => void;
  onBackToMenu: () => void;
  onToggleMusic: () => boolean;
  getBestLap: (trackId: string) => number | null;
}

export class MenuController {
  private readonly menuScreen: HTMLElement;
  private readonly pauseScreen: HTMLElement;
  private readonly finishScreen: HTMLElement;
  private selectedCarId: string;
  private selectedTrackId: string;
  private selectedMode: GameMode = 'race';
  private selectedQuality: GraphicsQuality = 'high';

  constructor(container: HTMLElement, private readonly cb: MenuCallbacks) {
    this.selectedCarId = CAR_SPECS[0].id;
    this.selectedTrackId = TRACK_PRESETS[0].id;

    // === Hangar Main Menu ===
    this.menuScreen = document.createElement('div');
    this.menuScreen.className = 'menu-overlay';
    this.menuScreen.innerHTML = `
      <header class="menu-header">
        <div class="brand-badge">CYBER-STREET × ANTI-GRAV HYBRID RACER</div>
        <h1 class="brand-title">APEX <span>OVERDRIVE</span></h1>
        <div class="brand-cn">极速超载</div>
      </header>

      <div class="hangar-grid">
        <aside class="hangar-panel left-panel">
          <div class="panel-heading">SELECT HYPERCAR // 战车选择</div>
          <div class="car-list"></div>
          <div class="stat-block"></div>
          <button class="morph-preview-btn" data-act="morph">PREVIEW MAGLEV MORPH<br><small>预览反重力变形</small></button>
        </aside>

        <div class="hangar-spacer"></div>

        <aside class="hangar-panel right-panel">
          <div class="panel-heading">CIRCUIT // 赛道选择</div>
          <div class="track-list"></div>

          <div class="panel-heading spacer-top">MODE &amp; VISUALS</div>
          <div class="pill-row mode-row">
            <button class="opt-pill active" data-mode="race">6-CAR RACE</button>
            <button class="opt-pill" data-mode="time-attack">TIME ATTACK</button>
          </div>
          <div class="pill-row qual-row">
            <button class="opt-pill active" data-qual="high">FX: HIGH (BLOOM)</button>
            <button class="opt-pill" data-qual="low">FX: LOW (FAST)</button>
          </div>

          <button class="launch-btn" data-act="launch">
            <span>LAUNCH RACE</span>
            <small>进入极速发车</small>
          </button>
        </aside>
      </div>
    `;

    // === Pause Modal ===
    this.pauseScreen = document.createElement('div');
    this.pauseScreen.className = 'modal-overlay hidden';
    this.pauseScreen.innerHTML = `
      <div class="modal-card">
        <div class="modal-kicker">SYSTEM STANDBY</div>
        <h2>PAUSED // 已暂停</h2>
        <div class="modal-actions">
          <button class="launch-btn small" data-p="resume">RESUME // 继续比赛</button>
          <button class="sec-btn" data-p="restart">RESTART // 重新发车</button>
          <button class="sec-btn" data-p="music">MUSIC: ON</button>
          <button class="sec-btn" data-p="menu">HANGAR // 返回车库</button>
        </div>
      </div>
    `;

    // === Finish Telemetry Modal ===
    this.finishScreen = document.createElement('div');
    this.finishScreen.className = 'modal-overlay hidden';
    this.finishScreen.innerHTML = `
      <div class="modal-card finish-card">
        <div class="modal-kicker">RACE TELEMETRY</div>
        <h2 class="finish-title">FINISH!</h2>
        <div class="finish-record hidden">★ NEW TRACK RECORD // 新纪录 ★</div>
        <div class="telemetry-grid"></div>
        <div class="modal-actions row">
          <button class="launch-btn small" data-f="again">RACE AGAIN</button>
          <button class="sec-btn" data-f="hangar">HANGAR</button>
        </div>
      </div>
    `;

    this.bindEvents();
    this.renderCars();
    this.renderTracks();

    container.appendChild(this.menuScreen);
    container.appendChild(this.pauseScreen);
    container.appendChild(this.finishScreen);
  }

  showMenu(): void {
    this.renderTracks(); // refresh saved best laps
    this.menuScreen.classList.remove('hidden');
    this.pauseScreen.classList.add('hidden');
    this.finishScreen.classList.add('hidden');
  }

  hideAll(): void {
    this.menuScreen.classList.add('hidden');
    this.pauseScreen.classList.add('hidden');
    this.finishScreen.classList.add('hidden');
  }

  showPause(musicOn: boolean): void {
    const musicBtn = this.pauseScreen.querySelector('[data-p="music"]')!;
    musicBtn.textContent = `MUSIC: ${musicOn ? 'ON' : 'OFF'}`;
    this.pauseScreen.classList.remove('hidden');
  }

  showFinish(t: RaceTelemetry): void {
    const title = this.finishScreen.querySelector('.finish-title')!;
    title.textContent =
      t.mode === 'time-attack'
        ? 'TIME TRIAL COMPLETE'
        : t.rank === 1
          ? '1ST // 冠军!'
          : `P${t.rank} / ${t.totalCars} // 完赛`;

    const recEl = this.finishScreen.querySelector('.finish-record')!;
    recEl.classList.toggle('hidden', !t.isNewRecord);

    const grid = this.finishScreen.querySelector('.telemetry-grid')!;
    grid.innerHTML = `
      <div class="tele-item"><span>TRACK</span><strong>${t.trackName}</strong></div>
      <div class="tele-item"><span>TOTAL TIME</span><strong>${formatTime(t.finishTimeMs)}</strong></div>
      <div class="tele-item"><span>BEST LAP</span><strong>${t.bestLapMs ? formatTime(t.bestLapMs) : '--:--.--'}</strong></div>
      <div class="tele-item"><span>TOP SPEED</span><strong>${t.topSpeedKmh} KM/H</strong></div>
      <div class="tele-item"><span>DRIFT SCORE</span><strong>${t.totalDriftScore}</strong></div>
      <div class="tele-item"><span>NEAR MISSES</span><strong>${t.nearMissCount}</strong></div>
      <div class="tele-item"><span>SMASHES</span><strong>${t.obstacleSmashCount}</strong></div>
    `;
    this.finishScreen.classList.remove('hidden');
  }

  setQualityActive(q: GraphicsQuality): void {
    this.selectedQuality = q;
    this.menuScreen.querySelectorAll('[data-qual]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-qual') === q);
    });
  }

  private bindEvents(): void {
    this.menuScreen.querySelector('[data-act="launch"]')!.addEventListener('click', () => {
      this.cb.onStartRace();
    });

    const morphBtn = this.menuScreen.querySelector('[data-act="morph"]')!;
    morphBtn.addEventListener('click', () => {
      const maglev = this.cb.onTogglePreviewMorph();
      morphBtn.classList.toggle('active', maglev);
      morphBtn.innerHTML = maglev
        ? 'BACK TO STREET WHEELS<br><small>切回街头形态</small>'
        : 'PREVIEW MAGLEV MORPH<br><small>预览反重力变形</small>';
    });

    this.menuScreen.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.getAttribute('data-mode') as GameMode;
        this.selectedMode = mode;
        this.menuScreen.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('active', b === btn));
        this.cb.onSelectMode(mode);
      });
    });

    this.menuScreen.querySelectorAll('[data-qual]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const q = btn.getAttribute('data-qual') as GraphicsQuality;
        this.setQualityActive(q);
        this.cb.onSelectQuality(q);
      });
    });

    this.pauseScreen.querySelector('[data-p="resume"]')!.addEventListener('click', () => this.cb.onResume());
    this.pauseScreen.querySelector('[data-p="restart"]')!.addEventListener('click', () => this.cb.onRestart());
    this.pauseScreen.querySelector('[data-p="menu"]')!.addEventListener('click', () => this.cb.onBackToMenu());
    this.pauseScreen.querySelector('[data-p="music"]')!.addEventListener('click', (e) => {
      const on = this.cb.onToggleMusic();
      (e.currentTarget as HTMLElement).textContent = `MUSIC: ${on ? 'ON' : 'OFF'}`;
    });

    this.finishScreen.querySelector('[data-f="again"]')!.addEventListener('click', () => this.cb.onRestart());
    this.finishScreen.querySelector('[data-f="hangar"]')!.addEventListener('click', () => this.cb.onBackToMenu());
  }

  private renderCars(): void {
    const list = this.menuScreen.querySelector('.car-list')!;
    list.innerHTML = '';
    for (const spec of CAR_SPECS) {
      const btn = document.createElement('button');
      btn.className = `car-card ${spec.id === this.selectedCarId ? 'active' : ''}`;
      btn.style.setProperty('--car-accent', spec.primaryColor);
      btn.innerHTML = `
        <div class="car-code">${spec.code}</div>
        <div class="car-info">
          <div class="car-name">${spec.name}</div>
          <div class="car-cn">${spec.cnName} · ${spec.tagline}</div>
        </div>
      `;
      btn.addEventListener('click', () => {
        this.selectedCarId = spec.id;
        this.renderCars();
        this.cb.onSelectCar(spec.id);
      });
      list.appendChild(btn);
    }

    const active = CAR_SPECS.find((c) => c.id === this.selectedCarId) ?? CAR_SPECS[0];
    const stats = this.menuScreen.querySelector('.stat-block')!;
    const bar = (label: string, val: number) => {
      const pct = Math.min(100, Math.round(val * 100));
      return `
        <div class="stat-row">
          <span>${label}</span>
          <div class="stat-track"><div class="stat-fill" style="width:${pct}%;background:${active.primaryColor}"></div></div>
        </div>
      `;
    };
    stats.innerHTML = [
      bar('TOP SPEED', (active.topSpeed - 0.85) / 0.24),
      bar('ACCEL', (active.accel - 0.85) / 0.25),
      bar('HANDLING', (active.handling - 0.85) / 0.26),
      bar('MAGLEV / DRIFT', (active.maglevBonus * active.driftChargeRate - 0.82) / 0.48),
    ].join('');
  }

  private renderTracks(): void {
    const list = this.menuScreen.querySelector('.track-list')!;
    list.innerHTML = '';
    for (const track of TRACK_PRESETS) {
      const best = this.cb.getBestLap(track.id);
      const btn = document.createElement('button');
      btn.className = `track-card ${track.id === this.selectedTrackId ? 'active' : ''}`;
      btn.style.setProperty('--track-accent', `#${track.accentHex.toString(16).padStart(6, '0')}`);
      btn.innerHTML = `
        <div class="track-top">
          <strong>${track.name}</strong>
          <span class="track-laps">${track.laps} LAPS</span>
        </div>
        <div class="track-cn">${track.cnName}</div>
        <div class="track-sub">${track.subtitle}</div>
        <div class="track-best">BEST LAP: ${best !== null ? formatTime(best) : '--:--.--'}</div>
      `;
      btn.addEventListener('click', () => {
        this.selectedTrackId = track.id;
        this.renderTracks();
        this.cb.onSelectTrack(track.id);
      });
      list.appendChild(btn);
    }
  }
}
