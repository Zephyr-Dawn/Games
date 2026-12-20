import { CAR_LIVERIES, CAR_SPECS } from '../config/cars';
import { PilotProfile, xpForNextLevel } from '../config/profile';
import { getTrackDefById, TRACK_PRESETS } from '../track/TrackPresets';
import {
  AIDifficulty,
  GameMode,
  GarageCameraPreset,
  GraphicsQuality,
  LobbyTab,
  MedalTier,
  RaceTelemetry,
  TrackBiome,
} from '../types/game';
import { formatTime } from './HUDController';
import { getCachedTrackSpline, getTrackMetrics, renderRoutePreview } from './RoutePreviewRenderer';

export interface MenuCallbacks {
  onTabChange: (tab: LobbyTab) => void;
  onSelectCar: (carId: string) => void;
  onSelectLivery: (carId: string, liveryId: string) => void;
  onSelectTrack: (trackId: string) => void;
  onSelectMode: (mode: GameMode) => void;
  onSelectDifficulty: (difficulty: AIDifficulty) => void;
  onSelectQuality: (quality: GraphicsQuality) => void;
  onToggleMute: () => boolean;
  onTogglePreviewMorph: () => boolean;
  onRevEngine: () => void;
  onGaragePreset: (preset: GarageCameraPreset) => void;
  onStartRace: () => void;
  onNextGrandPrixStage: () => void;
  onResume: () => void;
  onRestart: () => void;
  onBackToMenu: () => void;
  onToggleMusic: () => boolean;
  getProfile: () => PilotProfile;
}

const MODE_META: Record<GameMode, { label: string; cn: string; desc: string; accent: string }> = {
  'grand-prix': { label: 'GRAND PRIX', cn: '巡回锦标赛', desc: '3 站跨生态巡回积分争霸', accent: '#ffd166' },
  race: { label: 'CIRCUIT RACE', cn: '标准竞速', desc: '6 车 AI 同场 3 圈对决', accent: '#38d9f5' },
  elimination: { label: 'ELIMINATION', cn: '极限淘汰赛', desc: '每 25s 淘汰垫底直至决胜', accent: '#ff3366' },
  'time-attack': { label: 'TIME ATTACK', cn: '计时挑战', desc: '单人刷圈冲击金银铜勋章', accent: '#22e6b0' },
};

const BIOME_LABEL: Record<TrackBiome, string> = {
  metropolis: 'METROPOLIS // 暮色都市',
  canyon: 'SOLARIS // 落日峡谷',
  orbital: 'ORBITAL // 平流星环',
};

const DIFF_LABEL: Record<AIDifficulty, string> = {
  rookie: 'ROOKIE // 新秀',
  pro: 'PRO // 专业',
  apex: 'APEX // 极境',
};

function medalBadgeHtml(medal: MedalTier): string {
  if (!medal) return '';
  const map = { gold: '★ GOLD', silver: '★ SILVER', bronze: '★ BRONZE' };
  return `<span class="medal-badge ${medal}">${map[medal]}</span>`;
}

export class MenuController {
  private readonly shell: HTMLElement;
  private readonly lobbyView: HTMLElement;
  private readonly garageView: HTMLElement;
  private readonly circuitsView: HTMLElement;
  private readonly controlsModal: HTMLElement;
  private readonly pauseScreen: HTMLElement;
  private readonly finishScreen: HTMLElement;

  private activeTab: LobbyTab = 'lobby';
  private selectedCarId = CAR_SPECS[0].id;
  private selectedTrackId = TRACK_PRESETS[0].id;
  private selectedMode: GameMode = 'grand-prix';
  private selectedDiff: AIDifficulty = 'pro';
  private selectedQuality: GraphicsQuality = 'high';

  constructor(container: HTMLElement, private readonly cb: MenuCallbacks) {
    this.shell = document.createElement('div');
    this.shell.className = 'lobby-shell';
    this.shell.innerHTML = `
      <nav class="top-nav">
        <div class="nav-left">
          <div class="nav-logo">APEX <span>OVERDRIVE</span></div>
          <div class="pilot-chip">
            <span class="pilot-lv">LV.1</span>
            <div class="pilot-meta">
              <div class="pilot-callsign">PILOT // 01</div>
              <div class="pilot-xp-bar"><div class="pilot-xp-fill"></div></div>
            </div>
            <div class="pilot-stats">0W · 0GP</div>
          </div>
        </div>

        <div class="nav-tabs">
          <button class="nav-tab active" data-tab="lobby">LOBBY <span>大厅</span></button>
          <button class="nav-tab" data-tab="garage">GARAGE <span>车库</span></button>
          <button class="nav-tab" data-tab="circuits">CIRCUITS <span>赛程</span></button>
        </div>

        <div class="nav-right">
          <button class="nav-util" data-util="mute">SFX ON</button>
          <button class="nav-util" data-util="qual">FX: HIGH</button>
          <button class="nav-util" data-util="help">? 指南</button>
        </div>
      </nav>

      <section class="tab-view lobby-view">
        <div class="lobby-spacer"></div>
        <div class="lobby-footer">
          <div class="active-match-card">
            <canvas class="lobby-route-canvas" width="144" height="104"></canvas>
            <div class="match-info">
              <div class="match-mode-badge">GRAND PRIX // 巡回锦标赛</div>
              <div class="match-track-name">NEO-TOKYO SKYWAY</div>
              <div class="match-track-meta">霓虹天路 · PRO // 专业</div>
              <button class="match-change-btn" data-act="go-circuits">更换赛道与模式 ›</button>
            </div>
          </div>

          <div class="lobby-cta-cluster">
            <div class="quick-show-btns">
              <button class="ghost-btn" data-act="morph">MAGLEV MORPH</button>
              <button class="ghost-btn" data-act="rev">REV ENGINE</button>
            </div>
            <button class="play-cta" data-act="launch">
              <span>PLAY</span>
              <small>进入极速发车</small>
            </button>
          </div>
        </div>
      </section>

      <section class="tab-view garage-view hidden">
        <div class="garage-top-strip">
          <div class="cam-preset-row">
            <button class="preset-pill active" data-preset="hero">3/4 HERO</button>
            <button class="preset-pill" data-preset="rear">REAR AERO</button>
            <button class="preset-pill" data-preset="pods">HOVER PODS</button>
            <button class="preset-pill" data-preset="top">TOP VIEW</button>
          </div>
          <div class="garage-actions-row">
            <button class="ghost-btn" data-act="morph-g">PREVIEW MAGLEV</button>
            <button class="ghost-btn" data-act="rev-g">REV ENGINE</button>
          </div>
        </div>

        <div class="garage-mid">
          <div class="drag-hint">⟲ 拖拽 360° 环视 · 滚轮缩放</div>
          <aside class="garage-spec-card">
            <div class="spec-code">V-01</div>
            <div class="spec-name">SPECTRE</div>
            <div class="spec-tagline"></div>
            <div class="stat-block"></div>
            <div class="panel-heading spacer-top">PAINT LIVERY // 涂装定制</div>
            <div class="livery-row"></div>
          </aside>
        </div>

        <div class="garage-car-strip"></div>
      </section>

      <section class="tab-view circuits-view hidden">
        <div class="circuits-panel">
          <div class="circuits-head">
            <div>
              <div class="panel-heading">GAME MODE // 比赛模式</div>
              <div class="mode-grid"></div>
            </div>
            <div class="diff-wrap">
              <div class="panel-heading">AI DIFFICULTY // 难度</div>
              <div class="diff-pills"></div>
              <button class="play-cta compact" data-act="launch-c">
                <span>LAUNCH</span>
                <small>立即发车</small>
              </button>
            </div>
          </div>

          <div class="panel-heading spacer-top">SELECT CIRCUIT // 选择赛道与路线图</div>
          <div class="circuit-grid"></div>
        </div>
      </section>
    `;

    this.lobbyView = this.shell.querySelector('.lobby-view')!;
    this.garageView = this.shell.querySelector('.garage-view')!;
    this.circuitsView = this.shell.querySelector('.circuits-view')!;

    this.controlsModal = document.createElement('div');
    this.controlsModal.className = 'modal-overlay hidden';
    this.controlsModal.innerHTML = `
      <div class="modal-card wide-modal">
        <div class="modal-kicker">PILOT BRIEFING</div>
        <h2>操作与赛事指南</h2>
        <div class="guide-cols">
          <div class="guide-box">
            <h3>驾驶控制</h3>
            <p><kbd>W/S</kbd> 或 <kbd>↑/↓</kbd> 油门 / 刹车</p>
            <p><kbd>A/D</kbd> 或 <kbd>←/→</kbd> 渐进转向</p>
            <p><kbd>SPACE</kbd> 漂移蓄能 / 磁轨气刹</p>
            <p><kbd>SHIFT</kbd> 氮气 / 满 90% 超载爆发</p>
            <p><kbd>Q/E</kbd> 侧移 · <kbd>C</kbd> 视角 · <kbd>R</kbd> 复位</p>
          </div>
          <div class="guide-box">
            <h3>四大模式 &amp; 破障</h3>
            <p><strong>巡回赛</strong>：3 站跨生态积分总决赛</p>
            <p><strong>淘汰赛</strong>：每 25s 淘汰垫底直至决胜</p>
            <p><strong>计时挑战</strong>：单人冲击金/银/铜勋章</p>
            <p><strong>氮气破障</strong>：开启氮气撞穿路障返还 6%</p>
            <p><strong>极限闪避</strong>：贴近巡逻无人机 +10% 氮气</p>
          </div>
        </div>
        <button class="play-cta compact full" data-close-help="1"><span>GOT IT // 明白</span></button>
      </div>
    `;

    this.pauseScreen = document.createElement('div');
    this.pauseScreen.className = 'modal-overlay hidden';
    this.pauseScreen.innerHTML = `
      <div class="modal-card">
        <div class="modal-kicker">SYSTEM STANDBY</div>
        <h2>PAUSED // 已暂停</h2>
        <div class="modal-actions">
          <button class="play-cta compact full" data-p="resume"><span>RESUME // 继续比赛</span></button>
          <button class="sec-btn" data-p="restart">RESTART // 重新发车</button>
          <button class="sec-btn" data-p="music">MUSIC: ON</button>
          <button class="sec-btn" data-p="menu">LOBBY // 返回大厅</button>
        </div>
      </div>
    `;

    this.finishScreen = document.createElement('div');
    this.finishScreen.className = 'modal-overlay hidden';
    this.finishScreen.innerHTML = `
      <div class="modal-card finish-card">
        <div class="modal-kicker">RACE TELEMETRY</div>
        <h2 class="finish-title">FINISH!</h2>
        <div class="finish-badges"></div>
        <div class="telemetry-grid"></div>
        <div class="gp-table-wrap hidden"></div>
        <div class="modal-actions row">
          <button class="play-cta compact" data-f="next"><span>NEXT STAGE ›</span></button>
          <button class="play-cta compact" data-f="again"><span>RACE AGAIN</span></button>
          <button class="sec-btn" data-f="hangar">LOBBY</button>
        </div>
      </div>
    `;

    this.bindEvents();
    this.refreshAll();

    container.appendChild(this.shell);
    container.appendChild(this.controlsModal);
    container.appendChild(this.pauseScreen);
    container.appendChild(this.finishScreen);
  }

  showMenu(tab: LobbyTab = this.activeTab): void {
    this.switchTab(tab, false);
    this.refreshAll();
    this.shell.classList.remove('hidden');
    this.pauseScreen.classList.add('hidden');
    this.finishScreen.classList.add('hidden');
    this.controlsModal.classList.add('hidden');
  }

  hideAll(): void {
    this.shell.classList.add('hidden');
    this.pauseScreen.classList.add('hidden');
    this.finishScreen.classList.add('hidden');
    this.controlsModal.classList.add('hidden');
  }

  showPause(musicOn: boolean): void {
    this.pauseScreen.querySelector('[data-p="music"]')!.textContent = `MUSIC: ${musicOn ? 'ON' : 'OFF'}`;
    this.pauseScreen.classList.remove('hidden');
  }

  showFinish(t: RaceTelemetry): void {
    const title = this.finishScreen.querySelector('.finish-title')!;
    if (t.eliminatedOut) {
      title.textContent = `ELIMINATED // P${t.rank}`;
    } else if (t.mode === 'time-attack') {
      title.textContent = 'TIME TRIAL COMPLETE';
    } else if (t.grandPrix?.isFinalStage) {
      const champRank = t.grandPrix.standings.findIndex((s) => s.isPlayer) + 1;
      title.textContent = champRank === 1 ? 'CHAMPION // 总冠军!' : `GP FINAL // P${champRank}`;
    } else {
      title.textContent = t.rank === 1 ? '1ST // 冠军!' : `P${t.rank} / ${t.totalCars} // 完赛`;
    }

    const badges: string[] = [];
    if (t.isNewRecord) badges.push('<span class="finish-record">★ NEW RECORD</span>');
    if (t.medal) badges.push(medalBadgeHtml(t.medal));
    badges.push(`<span class="xp-badge">+${t.xpEarned} XP${t.leveledUp ? ' · LEVEL UP!' : ''}</span>`);
    this.finishScreen.querySelector('.finish-badges')!.innerHTML = badges.join('');

    this.finishScreen.querySelector('.telemetry-grid')!.innerHTML = `
      <div class="tele-item"><span>TRACK</span><strong>${t.trackName}</strong></div>
      <div class="tele-item"><span>TIME</span><strong>${formatTime(t.finishTimeMs)}</strong></div>
      <div class="tele-item"><span>BEST LAP</span><strong>${t.bestLapMs ? formatTime(t.bestLapMs) : '--:--.--'}</strong></div>
      <div class="tele-item"><span>TOP SPEED</span><strong>${t.topSpeedKmh} KM/H</strong></div>
      <div class="tele-item"><span>DRIFT SCORE</span><strong>${t.totalDriftScore}</strong></div>
      <div class="tele-item"><span>NEAR MISS</span><strong>${t.nearMissCount}</strong></div>
      <div class="tele-item"><span>SMASHES</span><strong>${t.obstacleSmashCount}</strong></div>
    `;

    const gpWrap = this.finishScreen.querySelector('.gp-table-wrap')!;
    const nextBtn = this.finishScreen.querySelector('[data-f="next"]') as HTMLElement;
    const againBtn = this.finishScreen.querySelector('[data-f="again"]') as HTMLElement;

    if (t.grandPrix) {
      gpWrap.classList.remove('hidden');
      const rows = t.grandPrix.standings
        .map(
          (s, i) => `
          <tr class="${s.isPlayer ? 'is-player' : ''}">
            <td>#${i + 1}</td>
            <td>${s.name}</td>
            <td>+${s.lastPoints}</td>
            <td><strong>${s.points} PTS</strong></td>
          </tr>`
        )
        .join('');
      gpWrap.innerHTML = `
        <div class="gp-stage-title">GRAND PRIX STAGE ${t.grandPrix.stageIndex + 1} / ${t.grandPrix.totalStages}</div>
        <table class="gp-table">${rows}</table>
      `;
      nextBtn.classList.toggle('hidden', t.grandPrix.isFinalStage);
      againBtn.classList.toggle('hidden', !t.grandPrix.isFinalStage);
    } else {
      gpWrap.classList.add('hidden');
      nextBtn.classList.add('hidden');
      againBtn.classList.remove('hidden');
    }

    this.finishScreen.classList.remove('hidden');
  }

  setQualityActive(q: GraphicsQuality): void {
    this.selectedQuality = q;
    this.shell.querySelector('[data-util="qual"]')!.textContent = `FX: ${q.toUpperCase()}`;
  }

  setMuteLabel(muted: boolean): void {
    this.shell.querySelector('[data-util="mute"]')!.textContent = muted ? 'SFX OFF' : 'SFX ON';
  }

  switchTab(tab: LobbyTab, notify = true): void {
    this.activeTab = tab;
    this.shell.querySelectorAll('.nav-tab').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-tab') === tab);
    });
    this.lobbyView.classList.toggle('hidden', tab !== 'lobby');
    this.garageView.classList.toggle('hidden', tab !== 'garage');
    this.circuitsView.classList.toggle('hidden', tab !== 'circuits');
    if (tab === 'lobby') this.renderLobbyCard();
    if (tab === 'circuits') this.renderCircuits();
    if (notify) this.cb.onTabChange(tab);
  }

  private bindEvents(): void {
    this.shell.querySelectorAll('.nav-tab').forEach((btn) => {
      btn.addEventListener('click', () => this.switchTab(btn.getAttribute('data-tab') as LobbyTab));
    });

    this.shell.querySelector('[data-act="go-circuits"]')!.addEventListener('click', () => this.switchTab('circuits'));
    this.shell.querySelector('[data-act="launch"]')!.addEventListener('click', () => this.cb.onStartRace());
    this.shell.querySelector('[data-act="launch-c"]')!.addEventListener('click', () => this.cb.onStartRace());

    const syncMorphLabels = (maglev: boolean) => {
      const m1 = this.shell.querySelector('[data-act="morph"]')!;
      const m2 = this.shell.querySelector('[data-act="morph-g"]')!;
      m1.classList.toggle('active', maglev);
      m2.classList.toggle('active', maglev);
      m1.textContent = maglev ? 'STREET WHEELS' : 'MAGLEV MORPH';
      m2.textContent = maglev ? 'STREET WHEELS' : 'PREVIEW MAGLEV';
    };
    this.shell.querySelector('[data-act="morph"]')!.addEventListener('click', () => {
      syncMorphLabels(this.cb.onTogglePreviewMorph());
    });
    this.shell.querySelector('[data-act="morph-g"]')!.addEventListener('click', () => {
      syncMorphLabels(this.cb.onTogglePreviewMorph());
    });

    this.shell.querySelector('[data-act="rev"]')!.addEventListener('click', () => this.cb.onRevEngine());
    this.shell.querySelector('[data-act="rev-g"]')!.addEventListener('click', () => this.cb.onRevEngine());

    this.shell.querySelectorAll('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = btn.getAttribute('data-preset') as GarageCameraPreset;
        this.shell.querySelectorAll('[data-preset]').forEach((b) => b.classList.toggle('active', b === btn));
        this.cb.onGaragePreset(preset);
      });
    });

    this.shell.querySelector('[data-util="mute"]')!.addEventListener('click', () => {
      this.setMuteLabel(this.cb.onToggleMute());
    });
    this.shell.querySelector('[data-util="qual"]')!.addEventListener('click', () => {
      const next: GraphicsQuality = this.selectedQuality === 'high' ? 'low' : 'high';
      this.setQualityActive(next);
      this.cb.onSelectQuality(next);
    });
    this.shell.querySelector('[data-util="help"]')!.addEventListener('click', () => {
      this.controlsModal.classList.remove('hidden');
    });
    this.controlsModal.querySelector('[data-close-help]')!.addEventListener('click', () => {
      this.controlsModal.classList.add('hidden');
    });

    this.pauseScreen.querySelector('[data-p="resume"]')!.addEventListener('click', () => this.cb.onResume());
    this.pauseScreen.querySelector('[data-p="restart"]')!.addEventListener('click', () => this.cb.onRestart());
    this.pauseScreen.querySelector('[data-p="menu"]')!.addEventListener('click', () => this.cb.onBackToMenu());
    this.pauseScreen.querySelector('[data-p="music"]')!.addEventListener('click', (e) => {
      const on = this.cb.onToggleMusic();
      (e.currentTarget as HTMLElement).textContent = `MUSIC: ${on ? 'ON' : 'OFF'}`;
    });

    this.finishScreen.querySelector('[data-f="next"]')!.addEventListener('click', () => this.cb.onNextGrandPrixStage());
    this.finishScreen.querySelector('[data-f="again"]')!.addEventListener('click', () => this.cb.onRestart());
    this.finishScreen.querySelector('[data-f="hangar"]')!.addEventListener('click', () => this.cb.onBackToMenu());
  }

  private refreshAll(): void {
    this.renderProfileBar();
    this.renderLobbyCard();
    this.renderGarage();
    this.renderCircuits();
  }

  private renderProfileBar(): void {
    const p = this.cb.getProfile();
    const need = xpForNextLevel(p.level);
    const pct = Math.min(100, Math.round((p.xp / Math.max(1, need)) * 100));
    this.shell.querySelector('.pilot-lv')!.textContent = `LV.${p.level}`;
    this.shell.querySelector('.pilot-callsign')!.textContent = p.callsign;
    (this.shell.querySelector('.pilot-xp-fill') as HTMLElement).style.width = `${pct}%`;
    this.shell.querySelector('.pilot-stats')!.textContent = `${p.wins}W · ${p.grandPrixTitles}GP`;
  }

  private renderLobbyCard(): void {
    const track = getTrackDefById(this.selectedTrackId);
    const meta = MODE_META[this.selectedMode];
    const badge = this.shell.querySelector('.match-mode-badge') as HTMLElement;
    badge.textContent = `${meta.label} // ${meta.cn}`;
    badge.style.color = meta.accent;
    this.shell.querySelector('.match-track-name')!.textContent =
      this.selectedMode === 'grand-prix' ? '3-STAGE WORLD TOUR' : track.name;
    this.shell.querySelector('.match-track-meta')!.textContent =
      this.selectedMode === 'grand-prix'
        ? `霓虹天路 → 赤日峡谷 → 苍穹星环 · ${DIFF_LABEL[this.selectedDiff]}`
        : `${track.cnName} · ${DIFF_LABEL[this.selectedDiff]}`;
    const canvas = this.shell.querySelector('.lobby-route-canvas') as HTMLCanvasElement;
    renderRoutePreview(canvas, track, { compact: true, accent: meta.accent });
  }

  private renderGarage(): void {
    const strip = this.garageView.querySelector('.garage-car-strip')!;
    strip.innerHTML = '';
    for (const spec of CAR_SPECS) {
      const btn = document.createElement('button');
      btn.className = `garage-car-tile ${spec.id === this.selectedCarId ? 'active' : ''}`;
      btn.style.setProperty('--car-accent', spec.primaryColor);
      btn.innerHTML = `
        <span class="tile-code">${spec.code}</span>
        <div>
          <strong>${spec.name}</strong>
          <small>${spec.cnName}</small>
        </div>
      `;
      btn.addEventListener('click', () => {
        this.selectedCarId = spec.id;
        this.renderGarage();
        this.cb.onSelectCar(spec.id);
      });
      strip.appendChild(btn);
    }

    const active = CAR_SPECS.find((c) => c.id === this.selectedCarId) ?? CAR_SPECS[0];
    this.garageView.querySelector('.spec-code')!.textContent = active.code;
    this.garageView.querySelector('.spec-name')!.textContent = active.name;
    this.garageView.querySelector('.spec-tagline')!.textContent = `${active.cnName} · ${active.tagline}`;

    const bar = (label: string, val: number) => {
      const pct = Math.min(100, Math.round(val * 100));
      return `
        <div class="stat-row">
          <span>${label}</span>
          <div class="stat-track"><div class="stat-fill" style="width:${pct}%;background:${active.primaryColor}"></div></div>
        </div>`;
    };
    this.garageView.querySelector('.stat-block')!.innerHTML = [
      bar('TOP SPEED', (active.topSpeed - 0.85) / 0.24),
      bar('ACCEL', (active.accel - 0.85) / 0.25),
      bar('HANDLING', (active.handling - 0.85) / 0.26),
      bar('MAGLEV / DRIFT', (active.maglevBonus * active.driftChargeRate - 0.82) / 0.48),
    ].join('');

    const profile = this.cb.getProfile();
    const currentLiv = profile.selectedLiveryByCar[active.id] ?? 'factory';
    const livRow = this.garageView.querySelector('.livery-row')!;
    livRow.innerHTML = '';
    for (const liv of CAR_LIVERIES) {
      const sw = document.createElement('button');
      sw.className = `livery-swatch ${liv.id === currentLiv ? 'active' : ''}`;
      sw.style.background = liv.swatch;
      sw.title = `${liv.name} (${liv.cnName})`;
      sw.addEventListener('click', () => {
        this.cb.onSelectLivery(active.id, liv.id);
        this.renderGarage();
      });
      livRow.appendChild(sw);
    }
  }

  private renderCircuits(): void {
    const modeGrid = this.circuitsView.querySelector('.mode-grid')!;
    modeGrid.innerHTML = '';
    (Object.keys(MODE_META) as GameMode[]).forEach((mode) => {
      const m = MODE_META[mode];
      const btn = document.createElement('button');
      btn.className = `mode-card ${mode === this.selectedMode ? 'active' : ''}`;
      btn.style.setProperty('--mode-accent', m.accent);
      btn.innerHTML = `<strong>${m.label}</strong><span>${m.cn}</span><small>${m.desc}</small>`;
      btn.addEventListener('click', () => {
        this.selectedMode = mode;
        this.renderCircuits();
        this.renderLobbyCard();
        this.cb.onSelectMode(mode);
      });
      modeGrid.appendChild(btn);
    });

    const diffPills = this.circuitsView.querySelector('.diff-pills')!;
    diffPills.innerHTML = '';
    (['rookie', 'pro', 'apex'] as AIDifficulty[]).forEach((d) => {
      const btn = document.createElement('button');
      btn.className = `opt-pill ${d === this.selectedDiff ? 'active' : ''}`;
      btn.textContent = d.toUpperCase();
      btn.addEventListener('click', () => {
        this.selectedDiff = d;
        this.renderCircuits();
        this.renderLobbyCard();
        this.cb.onSelectDifficulty(d);
      });
      diffPills.appendChild(btn);
    });

    const profile = this.cb.getProfile();
    const grid = this.circuitsView.querySelector('.circuit-grid')!;
    grid.innerHTML = '';
    for (const track of TRACK_PRESETS) {
      const spline = getCachedTrackSpline(track);
      const metrics = getTrackMetrics(spline);
      const best = profile.bestLaps[track.id] ?? null;
      const medal = profile.medals[track.id] ?? null;
      const accent = `#${track.accentHex.toString(16).padStart(6, '0')}`;
      const stars = '★'.repeat(track.difficulty) + '☆'.repeat(3 - track.difficulty);

      const card = document.createElement('button');
      card.className = `circuit-card ${track.id === this.selectedTrackId ? 'active' : ''}`;
      card.style.setProperty('--track-accent', accent);
      card.innerHTML = `
        <canvas class="circuit-preview-canvas" width="220" height="128"></canvas>
        <div class="circuit-body">
          <div class="circuit-biome">${BIOME_LABEL[track.biome]}</div>
          <div class="circuit-title-row">
            <strong>${track.name}</strong>
            <span class="circuit-stars">${stars}</span>
          </div>
          <div class="circuit-cn">${track.cnName}</div>
          <div class="circuit-metrics">${metrics.lengthKm} km · ${metrics.maglevPct}% 磁轨 · ${metrics.cornerCount} 弯</div>
          <div class="circuit-footer">
            <span class="track-best">BEST ${best !== null ? formatTime(best) : '--:--.--'}</span>
            ${medalBadgeHtml(medal)}
          </div>
        </div>
      `;
      const cvs = card.querySelector('.circuit-preview-canvas') as HTMLCanvasElement;
      renderRoutePreview(cvs, track, { accent });
      card.addEventListener('click', () => {
        this.selectedTrackId = track.id;
        this.renderCircuits();
        this.renderLobbyCard();
        this.cb.onSelectTrack(track.id);
      });
      grid.appendChild(card);
    }
  }
}
