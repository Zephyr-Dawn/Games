import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { AudioEngine } from '../audio/AudioEngine';
import { computeAIInput } from '../ai/AIController';
import { applyLiveryToSpec, CAR_SPECS, getCarSpecById } from '../config/cars';
import {
  awardRaceXp,
  computeMedal,
  isBetterMedal,
  loadProfile,
  PilotProfile,
  saveProfile,
} from '../config/profile';
import { FixedLoop } from '../core/FixedLoop';
import { InputManager } from '../core/InputManager';
import { EffectsManager } from '../effects/EffectsManager';
import { CyberCarMesh } from '../entities/CyberCarMesh';
import {
  createVehicleState,
  resolveObstacleCollisions,
  resolveVehicleCollisionsAndNearMiss,
  stepVehiclePhysics,
} from '../physics/VehiclePhysics';
import { CameraRig } from '../render/CameraRig';
import { PostFX } from '../render/PostFX';
import { ObstacleSystem } from '../track/ObstacleSystem';
import { BuiltTrack, buildTrackMesh } from '../track/TrackMeshBuilder';
import { getTrackDefById, TRACK_PRESETS } from '../track/TrackPresets';
import { TrackSpline } from '../track/TrackSpline';
import {
  AIDifficulty,
  AIPersonality,
  CarSpec,
  GameMode,
  GamePhase,
  GraphicsQuality,
  HudEvent,
  RaceTelemetry,
  VehicleState,
} from '../types/game';
import { HUDController, HudModeContext } from '../ui/HUDController';
import { MenuController } from '../ui/MenuController';
import { buildCyberCity, CyberCity } from '../world/CyberCityBuilder';
import { EliminationController, GP_SERIES_TRACKS, GrandPrixController } from './ModeManager';

const AI_PERSONALITIES: AIPersonality[] = [
  'aggressive',
  'apex',
  'sprinter',
  'steady',
  'maglev-ace',
];
const AI_NAMES = ['KAI // VIPER', 'NOVA // PULSE', 'ZERO // PHANTOM', 'VEX // RONIN', 'LYRA // ION'];

export class GameApp {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly raceScene = new THREE.Scene();
  private readonly hangarScene = new THREE.Scene();
  private readonly cameraRig: CameraRig;
  private readonly postFXRace: PostFX;
  private readonly postFXHangar: PostFX;
  private readonly input = new InputManager();
  private readonly audio = new AudioEngine();
  private readonly effects = new EffectsManager();
  private readonly loop: FixedLoop;
  private readonly envRenderTarget: THREE.WebGLRenderTarget;
  private readonly maxAnisotropy: number;

  private readonly hud: HUDController;
  private readonly menu: MenuController;

  private readonly profile: PilotProfile;
  private readonly elimination = new EliminationController();
  private readonly grandPrix = new GrandPrixController(GP_SERIES_TRACKS);

  private phase: GamePhase = 'menu';
  private gameMode: GameMode = 'grand-prix';
  private aiDifficulty: AIDifficulty = 'pro';
  private quality: GraphicsQuality = 'high';
  private selectedCarId = CAR_SPECS[0].id;
  private selectedTrackId = TRACK_PRESETS[0].id;

  // Hangar showcase objects
  private hangarCarMesh: CyberCarMesh | null = null;
  private hangarMorphPreview = false;
  private hangarMorphValue = 0;
  private hangarRevBoost = 0;
  private isDraggingOrbit = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  // Race world objects
  private trackSpline: TrackSpline | null = null;
  private builtTrack: BuiltTrack | null = null;
  private cyberCity: CyberCity | null = null;
  private obstacleSystem: ObstacleSystem | null = null;
  private obstacleGroup: THREE.Group | null = null;
  private vehicles: VehicleState[] = [];
  private carMeshes = new Map<string, CyberCarMesh>();
  private pendingEvents: HudEvent[] = [];

  private elapsedSec = 0;
  private countdownTimer = 0;
  private lastCountdownStep = 4;
  private finishShown = false;

  constructor(canvasHost: HTMLElement, hudHost: HTMLElement, menuHost: HTMLElement) {
    this.profile = loadProfile();

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.maxAnisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    canvasHost.appendChild(this.renderer.domElement);

    // Scoped PBR Image-Based Lighting passed ONLY to hypercar materials
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRenderTarget = pmrem.fromScene(roomEnv, 0.04);
    roomEnv.dispose();
    pmrem.dispose();

    this.cameraRig = new CameraRig(window.innerWidth / Math.max(1, window.innerHeight));
    this.cameraRig.setHangarTab('lobby');
    this.postFXRace = new PostFX(this.renderer, this.raceScene, this.cameraRig.camera);
    this.postFXHangar = new PostFX(this.renderer, this.hangarScene, this.cameraRig.camera);

    this.setupHangarScene();
    this.setupRaceLighting();
    this.raceScene.add(this.effects.group);

    this.hud = new HUDController(hudHost, {
      onToggleCamera: () => this.toggleCamera(),
      onToggleMute: () => this.toggleMute(),
      onToggleQuality: () => this.toggleQuality(),
      onTogglePause: () => this.togglePause(),
    });

    this.menu = new MenuController(menuHost, {
      onTabChange: (tab) => {
        this.cameraRig.setHangarTab(tab);
      },
      onSelectCar: (id) => {
        this.audio.unlock();
        this.selectedCarId = id;
        this.rebuildHangarCar();
      },
      onSelectLivery: (carId, liveryId) => {
        this.audio.unlock();
        this.profile.selectedLiveryByCar[carId] = liveryId;
        saveProfile(this.profile);
        if (carId === this.selectedCarId) this.rebuildHangarCar();
      },
      onSelectTrack: (id) => {
        this.audio.unlock();
        this.selectedTrackId = id;
      },
      onSelectMode: (mode) => {
        this.gameMode = mode;
      },
      onSelectDifficulty: (diff) => {
        this.aiDifficulty = diff;
      },
      onSelectQuality: (q) => this.setQuality(q),
      onToggleMute: () => this.toggleMute(),
      onTogglePreviewMorph: () => {
        this.audio.unlock();
        this.hangarMorphPreview = !this.hangarMorphPreview;
        this.audio.playTransform(this.hangarMorphPreview);
        return this.hangarMorphPreview;
      },
      onRevEngine: () => {
        this.audio.unlock();
        this.hangarRevBoost = 1.0;
        this.audio.playEngineRev();
      },
      onGaragePreset: (preset) => this.cameraRig.setGaragePreset(preset),
      onStartRace: () => {
        this.audio.unlock();
        if (this.gameMode === 'grand-prix') {
          this.grandPrix.reset();
          this.selectedTrackId = this.grandPrix.currentTrackId;
        }
        this.startRace();
      },
      onNextGrandPrixStage: () => {
        this.audio.unlock();
        if (this.grandPrix.advanceStage()) {
          this.selectedTrackId = this.grandPrix.currentTrackId;
          this.startRace();
        }
      },
      onResume: () => this.resumeRace(),
      onRestart: () => {
        if (this.gameMode === 'grand-prix') {
          this.selectedTrackId = this.grandPrix.currentTrackId;
        }
        this.startRace();
      },
      onBackToMenu: () => this.returnToMenu(),
      onToggleMusic: () => this.audio.toggleMusic(),
      getProfile: () => this.profile,
    });

    this.input.setActions({
      onToggleCamera: () => this.toggleCamera(),
      onReset: () => {
        if (this.phase === 'racing') this.resetPlayerToCenter();
      },
      onToggleMute: () => this.toggleMute(),
      onTogglePause: () => this.togglePause(),
    });

    // Interactive 360° orbit drag & wheel zoom in Lobby / Garage
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('wheel', this.handleWheel, { passive: true });
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('pointerdown', () => this.audio.unlock(), { once: true });
    window.addEventListener('keydown', () => this.audio.unlock(), { once: true });

    this.rebuildHangarCar();
    this.menu.showMenu('lobby');
    this.hud.setVisible(false);

    this.loop = new FixedLoop({
      onFixedUpdate: (dt) => this.fixedUpdate(dt),
      onRender: (frameDt, _alpha, fps) => this.renderFrame(frameDt, fps),
    });
    this.loop.start();
  }

  private getCurrentPlayerSpec(): CarSpec {
    const base = getCarSpecById(this.selectedCarId);
    return applyLiveryToSpec(base, this.profile.selectedLiveryByCar[base.id]);
  }

  private setupHangarScene(): void {
    this.hangarScene.background = new THREE.Color('#090f1d');
    this.hangarScene.fog = new THREE.Fog('#090f1d', 18, 48);

    const amb = new THREE.AmbientLight('#8fb4dc', 0.9);
    const key = new THREE.DirectionalLight('#eaf5ff', 1.45);
    key.position.set(7, 10, 8);
    const rim = new THREE.DirectionalLight('#5fcbe8', 1.25);
    rim.position.set(-7, 5, -6);
    const top = new THREE.PointLight('#dceeff', 0.35, 22);
    top.position.set(0, 6.2, 0);
    this.hangarScene.add(amb, key, rim, top);

    const deckGeo = new THREE.CylinderGeometry(4.4, 4.9, 0.35, 64);
    const deckMat = new THREE.MeshStandardMaterial({
      color: '#111827',
      roughness: 0.62,
      metalness: 0.45,
    });
    const deck = new THREE.Mesh(deckGeo, deckMat);
    deck.position.y = -0.18;
    this.hangarScene.add(deck);

    const ringGeo = new THREE.TorusGeometry(4.45, 0.055, 12, 64);
    ringGeo.rotateX(Math.PI / 2);
    const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: '#38d9f5' }));
    ring.position.y = 0.02;
    this.hangarScene.add(ring);

    const outerRingGeo = new THREE.TorusGeometry(6.8, 0.035, 8, 64);
    outerRingGeo.rotateX(Math.PI / 2);
    const outerRing = new THREE.Mesh(outerRingGeo, new THREE.MeshBasicMaterial({ color: '#334868' }));
    outerRing.position.y = -0.05;
    this.hangarScene.add(outerRing);

    const grid = new THREE.GridHelper(60, 40, '#223859', '#121d30');
    grid.position.y = -0.36;
    this.hangarScene.add(grid);
  }

  private setupRaceLighting(): void {
    const hemi = new THREE.HemisphereLight('#8cb6e0', '#162030', 1.15);
    const sun = new THREE.DirectionalLight('#dbeeff', 1.65);
    sun.position.set(180, 260, -140);
    const rim = new THREE.DirectionalLight('#6cb8e6', 0.85);
    rim.position.set(-160, 120, 180);
    this.raceScene.add(hemi, sun, rim);
  }

  private rebuildHangarCar(): void {
    if (this.hangarCarMesh) {
      this.hangarScene.remove(this.hangarCarMesh.root);
      this.hangarCarMesh.dispose();
    }
    this.hangarCarMesh = new CyberCarMesh(this.getCurrentPlayerSpec(), this.envRenderTarget.texture);
    this.hangarScene.add(this.hangarCarMesh.root);
  }

  private clearRaceWorld(): void {
    if (this.builtTrack) {
      this.raceScene.remove(this.builtTrack.group);
      this.builtTrack.dispose();
      this.builtTrack = null;
    }
    if (this.cyberCity) {
      this.raceScene.remove(this.cyberCity.group);
      this.cyberCity.dispose();
      this.cyberCity = null;
    }
    if (this.obstacleGroup) {
      this.raceScene.remove(this.obstacleGroup);
      this.obstacleGroup = null;
    }
    if (this.obstacleSystem) {
      this.obstacleSystem.dispose();
      this.obstacleSystem = null;
    }
    for (const mesh of this.carMeshes.values()) {
      this.raceScene.remove(mesh.root);
      mesh.dispose();
    }
    this.carMeshes.clear();
    this.vehicles = [];
    this.pendingEvents = [];
    this.effects.resetTrails();
    this.hud.clearToasts();
  }

  private startRace(): void {
    this.clearRaceWorld();
    this.elimination.reset();

    const trackDef = getTrackDefById(this.selectedTrackId);
    const spline = new TrackSpline(trackDef);
    this.trackSpline = spline;

    this.raceScene.fog = new THREE.Fog(trackDef.fogHex, 320, 1550);

    this.builtTrack = buildTrackMesh(spline, this.maxAnisotropy);
    this.raceScene.add(this.builtTrack.group);

    this.cyberCity = buildCyberCity(spline, this.maxAnisotropy);
    this.raceScene.add(this.cyberCity.group);

    this.obstacleSystem = new ObstacleSystem(spline);
    this.obstacleGroup = this.obstacleSystem.buildMeshes(this.maxAnisotropy);
    this.raceScene.add(this.obstacleGroup);

    const playerSpec = this.getCurrentPlayerSpec();
    const gridCount = this.gameMode === 'time-attack' ? 1 : 6;

    for (let i = 0; i < gridCount; i++) {
      const isPlayer = i === gridCount - 1;
      const startRow = Math.floor(i / 2);
      const startCol = i % 2 === 0 ? -3.4 : 3.4;
      const startS = spline.wrapS(spline.totalLength - 18 - startRow * 10);
      const startD = gridCount === 1 ? 0 : startCol;

      let spec: CarSpec = playerSpec;
      let personality: AIPersonality | undefined;
      let name = `${playerSpec.code} ${playerSpec.name}`;

      if (!isPlayer) {
        spec = CAR_SPECS[i % CAR_SPECS.length];
        personality = AI_PERSONALITIES[i % AI_PERSONALITIES.length];
        name = AI_NAMES[i % AI_NAMES.length];
      }

      const id = isPlayer ? 'player' : `ai-${i}`;
      const vState = createVehicleState(id, name, isPlayer, spec, startS, startD, personality);
      this.vehicles.push(vState);

      const carMesh = new CyberCarMesh(spec, this.envRenderTarget.texture);
      carMesh.updateFromState(vState, spline, 0);
      this.raceScene.add(carMesh.root);
      this.carMeshes.set(id, carMesh);
    }

    const player = this.getPlayer();
    if (player) this.cameraRig.snapBehind(player, spline);

    this.hud.setTrack(spline);
    this.hud.setCameraLabel(this.cameraRig.mode);
    this.hud.setQualityLabel(this.quality);
    this.hud.setMuteLabel(this.audio.isMuted());
    this.hud.setVisible(true);
    this.menu.hideAll();

    this.phase = 'countdown';
    this.countdownTimer = 3.2;
    this.lastCountdownStep = 4;
    this.finishShown = false;
  }

  private getPlayer(): VehicleState | null {
    return this.vehicles.find((v) => v.isPlayer) ?? null;
  }

  private resetPlayerToCenter(): void {
    const player = this.getPlayer();
    if (!player) return;
    player.d = 0;
    player.heading = 0;
    player.vd = 0;
    player.vs = Math.min(player.vs, 25);
    player.isDrifting = false;
    player.driftDir = 0;
    player.driftTier = 0;
    player.driftTime = 0;
    player.driftComboScore = 0;
    this.effects.resetTrails();
  }

  private toggleCamera(): void {
    this.hud.setCameraLabel(this.cameraRig.cycleMode());
  }

  private toggleMute(): boolean {
    const muted = this.audio.toggleMute();
    this.hud.setMuteLabel(muted);
    this.menu.setMuteLabel(muted);
    return muted;
  }

  private setQuality(q: GraphicsQuality): void {
    this.quality = q;
    this.postFXRace.setQuality(q);
    this.postFXHangar.setQuality(q);
    this.hud.setQualityLabel(q);
    this.menu.setQualityActive(q);
  }

  private toggleQuality(): void {
    this.setQuality(this.quality === 'high' ? 'low' : 'high');
  }

  private togglePause(): void {
    if (this.phase === 'racing') {
      this.phase = 'paused';
      this.audio.silenceEngine();
      this.menu.showPause(this.audio.isMusicEnabled());
    } else if (this.phase === 'paused') {
      this.resumeRace();
    }
  }

  private resumeRace(): void {
    if (this.phase !== 'paused') return;
    this.phase = 'racing';
    this.menu.hideAll();
  }

  private returnToMenu(): void {
    this.clearRaceWorld();
    this.phase = 'menu';
    this.audio.silenceEngine();
    this.hud.setVisible(false);
    this.hud.setCountdown(null);
    this.cameraRig.setHangarTab('lobby');
    this.menu.showMenu('lobby');
  }

  private finalizeRace(player: VehicleState, spline: TrackSpline, eliminatedOut = false): void {
    if (this.finishShown) return;
    this.finishShown = true;
    this.phase = 'finished';

    const prevBest = this.profile.bestLaps[spline.def.id] ?? null;
    const isNewRecord = player.bestLapMs !== null && (prevBest === null || player.bestLapMs < prevBest);
    if (isNewRecord && player.bestLapMs !== null) {
      this.profile.bestLaps[spline.def.id] = Math.round(player.bestLapMs);
    }

    const medal = computeMedal(player.bestLapMs, spline.def.medalTimesMs);
    if (medal && isBetterMedal(medal, this.profile.medals[spline.def.id])) {
      this.profile.medals[spline.def.id] = medal;
    }

    let grandPrixInfo: RaceTelemetry['grandPrix'];
    let isGrandPrixWin = false;
    if (this.gameMode === 'grand-prix') {
      const standings = this.grandPrix.recordStageResults(this.vehicles);
      isGrandPrixWin = this.grandPrix.isFinalStage && this.grandPrix.getPlayerChampionshipRank() === 1;
      grandPrixInfo = {
        stageIndex: this.grandPrix.stageIndex,
        totalStages: this.grandPrix.totalStages,
        isFinalStage: this.grandPrix.isFinalStage,
        standings,
      };
    }

    const { xpEarned, leveledUp } = awardRaceXp(
      this.profile,
      player.rank,
      this.gameMode,
      player.totalDriftScore,
      isGrandPrixWin
    );
    saveProfile(this.profile);

    const telemetry: RaceTelemetry = {
      trackId: spline.def.id,
      trackName: `${spline.def.name} // ${spline.def.cnName}`,
      carName: player.carSpec.name,
      rank: player.rank,
      totalCars: this.vehicles.length,
      finishTimeMs: player.finishTimeMs ?? player.raceTimeMs,
      bestLapMs: player.bestLapMs,
      isNewRecord,
      topSpeedKmh: Math.round(player.topSpeedReached * 3.6),
      totalDriftScore: Math.round(player.totalDriftScore),
      nearMissCount: player.nearMissCount,
      obstacleSmashCount: player.obstacleSmashCount,
      mode: this.gameMode,
      difficulty: this.aiDifficulty,
      medal,
      eliminatedOut,
      xpEarned,
      leveledUp,
      grandPrix: grandPrixInfo,
    };
    this.menu.showFinish(telemetry);
  }

  private fixedUpdate(dt: number): void {
    if (this.phase === 'menu' || this.phase === 'paused' || !this.trackSpline) return;

    const spline = this.trackSpline;
    const player = this.getPlayer();
    if (!player) return;

    const playerInput = this.input.sample(dt);

    if (this.phase === 'countdown') {
      this.countdownTimer -= dt;
      const step = Math.ceil(this.countdownTimer);
      if (step !== this.lastCountdownStep) {
        this.lastCountdownStep = step;
        if (step >= 1 && step <= 3) {
          this.hud.setCountdown(String(step), false);
          this.audio.playCountdown(false);
        } else if (step <= 0) {
          this.hud.setCountdown('GO!', true);
          this.audio.playCountdown(true);
          this.phase = 'racing';
          setTimeout(() => {
            if (this.phase === 'racing') this.hud.setCountdown(null);
          }, 650);
        }
      }
      for (const v of this.vehicles) {
        stepVehiclePhysics(v, playerInput, spline, dt, false);
      }
      return;
    }

    const events: HudEvent[] = [];
    this.obstacleSystem?.update(dt, this.elapsedSec);

    for (const v of this.vehicles) {
      if (v.isPlayer) {
        const inputToUse =
          this.phase === 'finished' || v.eliminated
            ? {
                ...computeAIInput(v, null, this.vehicles, spline, this.obstacleSystem?.states, this.aiDifficulty),
                throttle: 0.4,
                nitro: false,
              }
            : playerInput;
        const wasBoosting = v.isBoosting;
        stepVehiclePhysics(v, inputToUse, spline, dt, true, events);
        if (v.isBoosting && !wasBoosting) this.audio.playNitroBurst(v.isOverdrive);
        if (v.justWallHit) this.audio.playWallScrape();
      } else {
        const aiIn = computeAIInput(v, player, this.vehicles, spline, this.obstacleSystem?.states, this.aiDifficulty);
        stepVehiclePhysics(v, aiIn, spline, dt, true);
      }
    }

    if (this.obstacleSystem) {
      resolveObstacleCollisions(this.vehicles, this.obstacleSystem.states, spline, events);
    }
    resolveVehicleCollisionsAndNearMiss(this.vehicles, spline, events);

    // Elimination mode knockout countdown
    if (this.gameMode === 'elimination' && this.phase === 'racing') {
      const elimRes = this.elimination.step(dt, this.vehicles, events);
      if (elimRes.eliminatedId) this.audio.playEliminationBeep(true);
      if (elimRes.playerEliminated) {
        this.finalizeRace(player, spline, true);
      } else if (elimRes.winnerId === player.id) {
        this.finalizeRace(player, spline, false);
      }
    }

    for (const ev of events) {
      if (ev.type === 'transform-maglev') this.audio.playTransform(true);
      if (ev.type === 'transform-street') this.audio.playTransform(false);
      if (ev.type === 'boost-pad') this.audio.playBoostPad();
      if (ev.type === 'near-miss' || ev.type === 'drone-evade') this.audio.playNearMiss();
      if (ev.type === 'obstacle-hit') this.audio.playObstacleHit();
      if (ev.type === 'obstacle-smash') this.audio.playObstacleSmash();
      if (ev.type === 'elimination-warn') this.audio.playEliminationBeep(false);
      if (ev.type === 'lap' || ev.type === 'final-lap') this.audio.playLapComplete(false);
      if (ev.type === 'finish') this.audio.playLapComplete(true);
      this.pendingEvents.push(ev);
    }

    if (player.finished && !this.finishShown) {
      this.finalizeRace(player, spline, false);
    }
  }

  private renderFrame(frameDt: number, fps: number): void {
    this.elapsedSec += frameDt;

    if (this.phase === 'menu') {
      const targetMorph = this.hangarMorphPreview ? 1 : 0;
      this.hangarMorphValue += (targetMorph - this.hangarMorphValue) * (1 - Math.exp(-7 * frameDt));
      this.hangarRevBoost = Math.max(0, this.hangarRevBoost - frameDt * 1.4);
      this.hangarCarMesh?.updateShowcase(this.elapsedSec, this.hangarMorphValue, this.hangarRevBoost);
      this.cameraRig.updateHangar(this.elapsedSec, frameDt);
      this.postFXHangar.render(0, this.hangarMorphValue * 0.2 + this.hangarRevBoost * 0.15, this.elapsedSec);
      return;
    }

    if (!this.trackSpline) return;
    const spline = this.trackSpline;
    const player = this.getPlayer();
    if (!player) return;

    this.builtTrack?.update(frameDt, this.elapsedSec);
    this.cyberCity?.update(frameDt, this.elapsedSec);

    for (const v of this.vehicles) {
      this.carMeshes.get(v.id)?.updateFromState(v, spline, this.elapsedSec);
    }

    if (this.phase === 'racing' || this.phase === 'finished') {
      this.effects.update(player, spline, frameDt);
    }

    if (this.phase === 'finished') {
      this.cameraRig.updateFinishOrbit(player, spline, this.elapsedSec, frameDt);
    } else {
      this.cameraRig.updateRace(player, spline, frameDt);
    }

    if (this.pendingEvents.length > 0) {
      this.hud.pushEvents(this.pendingEvents);
      this.pendingEvents = [];
    }

    const modeCtx: HudModeContext = {
      mode: this.gameMode,
      eliminationTimerSec: this.elimination.timerSec,
      eliminationLastId: this.elimination.getLastActiveId(this.vehicles),
      gpStageText:
        this.gameMode === 'grand-prix'
          ? `GRAND PRIX STAGE ${this.grandPrix.stageIndex + 1}/${this.grandPrix.totalStages}`
          : undefined,
    };

    this.hud.update(
      player,
      this.vehicles,
      spline,
      frameDt,
      fps,
      this.profile.bestLaps[spline.def.id] ?? null,
      this.obstacleSystem?.states,
      modeCtx
    );
    this.audio.update(player, this.phase === 'racing' || this.phase === 'countdown', frameDt);

    const speedNorm = Math.min(Math.max(player.speed / 110, 0), 1.3);
    const boostAmt = player.isOverdrive
      ? 1.0
      : player.isBoosting || player.boostPadTimer > 0
        ? 0.65
        : player.miniTurboTimer > 0
          ? 0.45
          : 0;
    this.postFXRace.render(speedNorm, boostAmt, this.elapsedSec);
  }

  private readonly handlePointerDown = (e: PointerEvent): void => {
    if (this.phase !== 'menu') return;
    this.isDraggingOrbit = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    if (!this.isDraggingOrbit || this.phase !== 'menu') return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.cameraRig.dragHangarOrbit(dx, dy);
  };

  private readonly handlePointerUp = (): void => {
    this.isDraggingOrbit = false;
  };

  private readonly handleWheel = (e: WheelEvent): void => {
    if (this.phase !== 'menu') return;
    this.cameraRig.zoomHangar(e.deltaY);
  };

  private readonly handleResize = (): void => {
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    this.renderer.setSize(w, h);
    this.cameraRig.setAspect(w / h);
    this.postFXRace.resize(w, h);
    this.postFXHangar.resize(w, h);
  };

  dispose(): void {
    this.loop.stop();
    this.input.dispose();
    this.audio.dispose();
    this.clearRaceWorld();
    this.hangarCarMesh?.dispose();
    this.effects.dispose();
    this.postFXRace.dispose();
    this.postFXHangar.dispose();
    this.envRenderTarget.dispose();
    this.renderer.dispose();
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('resize', this.handleResize);
  }
}
