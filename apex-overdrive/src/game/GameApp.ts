import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { AudioEngine } from '../audio/AudioEngine';
import { computeAIInput } from '../ai/AIController';
import { CAR_SPECS, getCarSpecById } from '../config/cars';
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
  AIPersonality,
  CarSpec,
  GameMode,
  GamePhase,
  GraphicsQuality,
  HudEvent,
  RaceTelemetry,
  VehicleState,
} from '../types/game';
import { HUDController } from '../ui/HUDController';
import { MenuController } from '../ui/MenuController';
import { buildCyberCity, CyberCity } from '../world/CyberCityBuilder';

const STORAGE_PREFIX = 'apex-overdrive:best-lap:';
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

  private phase: GamePhase = 'menu';
  private gameMode: GameMode = 'race';
  private quality: GraphicsQuality = 'high';
  private selectedCarId = CAR_SPECS[0].id;
  private selectedTrackId = TRACK_PRESETS[0].id;

  // Hangar showcase objects
  private hangarCarMesh: CyberCarMesh | null = null;
  private hangarMorphPreview = false;
  private hangarMorphValue = 0;

  // Race world objects
  private trackSpline: TrackSpline | null = null;
  private builtTrack: BuiltTrack | null = null;
  private cyberCity: CyberCity | null = null;
  private obstacleSystem: ObstacleSystem | null = null;
  private obstacleGroup: THREE.Group | null = null;
  private vehicles: VehicleState[] = [];
  private carMeshes = new Map<string, CyberCarMesh>();
  private playerMesh: CyberCarMesh | null = null;
  private pendingEvents: HudEvent[] = [];

  private elapsedSec = 0;
  private countdownTimer = 0;
  private lastCountdownStep = 4;
  private finishShown = false;

  constructor(canvasHost: HTMLElement, hudHost: HTMLElement, menuHost: HTMLElement) {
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

    // Scoped PBR Image-Based Lighting passed ONLY to hypercar materials (keeps city/road blazing fast & glare-free)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRenderTarget = pmrem.fromScene(roomEnv, 0.04);
    roomEnv.dispose();
    pmrem.dispose();

    this.cameraRig = new CameraRig(window.innerWidth / Math.max(1, window.innerHeight));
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
      onSelectCar: (id) => {
        this.audio.unlock();
        this.selectedCarId = id;
        this.rebuildHangarCar();
      },
      onSelectTrack: (id) => {
        this.audio.unlock();
        this.selectedTrackId = id;
      },
      onSelectMode: (mode) => {
        this.gameMode = mode;
      },
      onSelectQuality: (q) => {
        this.setQuality(q);
      },
      onTogglePreviewMorph: () => {
        this.audio.unlock();
        this.hangarMorphPreview = !this.hangarMorphPreview;
        this.audio.playTransform(this.hangarMorphPreview);
        return this.hangarMorphPreview;
      },
      onStartRace: () => {
        this.audio.unlock();
        this.startRace();
      },
      onResume: () => this.resumeRace(),
      onRestart: () => this.startRace(),
      onBackToMenu: () => this.returnToMenu(),
      onToggleMusic: () => this.audio.toggleMusic(),
      getBestLap: (trackId) => this.loadBestLap(trackId),
    });

    this.input.setActions({
      onToggleCamera: () => this.toggleCamera(),
      onReset: () => {
        if (this.phase === 'racing') this.resetPlayerToCenter();
      },
      onToggleMute: () => this.toggleMute(),
      onTogglePause: () => this.togglePause(),
    });

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('pointerdown', () => this.audio.unlock(), { once: true });
    window.addEventListener('keydown', () => this.audio.unlock(), { once: true });

    this.rebuildHangarCar();
    this.menu.showMenu();
    this.hud.setVisible(false);

    this.loop = new FixedLoop({
      onFixedUpdate: (dt) => this.fixedUpdate(dt),
      onRender: (frameDt, _alpha, fps) => this.renderFrame(frameDt, fps),
    });
    this.loop.start();
  }

  private setupHangarScene(): void {
    this.hangarScene.background = new THREE.Color('#090f1d');
    this.hangarScene.fog = new THREE.Fog('#090f1d', 18, 48);

    const amb = new THREE.AmbientLight('#8fb4dc', 0.85);
    const key = new THREE.DirectionalLight('#eaf5ff', 1.85);
    key.position.set(7, 10, 8);
    const rim = new THREE.DirectionalLight('#5fcbe8', 1.4);
    rim.position.set(-7, 5, -6);
    const top = new THREE.PointLight('#ffffff', 0.85, 22);
    top.position.set(0, 5.5, 0);
    this.hangarScene.add(amb, key, rim, top);

    // Sleek cyber turntable pedestal (higher roughness avoids harsh white glare blob)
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
    const ringMat = new THREE.MeshBasicMaterial({ color: '#38d9f5' });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.02;
    this.hangarScene.add(ring);

    const outerRingGeo = new THREE.TorusGeometry(6.8, 0.035, 8, 64);
    outerRingGeo.rotateX(Math.PI / 2);
    const outerRingMat = new THREE.MeshBasicMaterial({ color: '#334868' });
    const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
    outerRing.position.y = -0.05;
    this.hangarScene.add(outerRing);

    // Subtle architectural hangar floor grid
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
    this.hangarCarMesh = new CyberCarMesh(getCarSpecById(this.selectedCarId), this.envRenderTarget.texture);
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
    this.playerMesh = null;
    this.vehicles = [];
    this.pendingEvents = [];
    this.effects.resetTrails();
    this.hud.clearToasts();
  }

  private startRace(): void {
    this.clearRaceWorld();

    const trackDef = getTrackDefById(this.selectedTrackId);
    const spline = new TrackSpline(trackDef);
    this.trackSpline = spline;

    // Calibrated linear twilight fog keeps near and mid-ground architecture razor-sharp
    this.raceScene.fog = new THREE.Fog(trackDef.fogHex, 320, 1550);

    this.builtTrack = buildTrackMesh(spline, this.maxAnisotropy);
    this.raceScene.add(this.builtTrack.group);

    this.cyberCity = buildCyberCity(spline, this.maxAnisotropy);
    this.raceScene.add(this.cyberCity.group);

    this.obstacleSystem = new ObstacleSystem(spline);
    this.obstacleGroup = this.obstacleSystem.buildMeshes(this.maxAnisotropy);
    this.raceScene.add(this.obstacleGroup);

    // Spawn player & optional AI grid behind s = 0
    const playerSpec = getCarSpecById(this.selectedCarId);
    const gridCount = this.gameMode === 'race' ? 6 : 1;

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
      if (isPlayer) this.playerMesh = carMesh;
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
    const mode = this.cameraRig.cycleMode();
    this.hud.setCameraLabel(mode);
  }

  private toggleMute(): void {
    const muted = this.audio.toggleMute();
    this.hud.setMuteLabel(muted);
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
    this.menu.showMenu();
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
          this.phase === 'finished'
            ? {
                ...computeAIInput(v, null, this.vehicles, spline, this.obstacleSystem?.states),
                throttle: 0.45,
                nitro: false,
              }
            : playerInput;
        const wasBoosting = v.isBoosting;
        stepVehiclePhysics(v, inputToUse, spline, dt, true, events);
        if (v.isBoosting && !wasBoosting) {
          this.audio.playNitroBurst(v.isOverdrive);
        }
        if (v.justWallHit) {
          this.audio.playWallScrape();
        }
      } else {
        const aiIn = computeAIInput(v, player, this.vehicles, spline, this.obstacleSystem?.states);
        stepVehiclePhysics(v, aiIn, spline, dt, true);
      }
    }

    if (this.obstacleSystem) {
      resolveObstacleCollisions(this.vehicles, this.obstacleSystem.states, spline, events);
    }
    resolveVehicleCollisionsAndNearMiss(this.vehicles, spline, events);

    // Trigger SFX for player events
    for (const ev of events) {
      if (ev.type === 'transform-maglev') this.audio.playTransform(true);
      if (ev.type === 'transform-street') this.audio.playTransform(false);
      if (ev.type === 'boost-pad') this.audio.playBoostPad();
      if (ev.type === 'near-miss' || ev.type === 'drone-evade') this.audio.playNearMiss();
      if (ev.type === 'obstacle-hit') this.audio.playObstacleHit();
      if (ev.type === 'obstacle-smash') this.audio.playObstacleSmash();
      if (ev.type === 'lap' || ev.type === 'final-lap') this.audio.playLapComplete(false);
      if (ev.type === 'finish') this.audio.playLapComplete(true);
      this.pendingEvents.push(ev);
    }

    if (player.finished && !this.finishShown) {
      this.finishShown = true;
      this.phase = 'finished';
      const prevBest = this.loadBestLap(spline.def.id);
      const isNewRecord =
        player.bestLapMs !== null && (prevBest === null || player.bestLapMs < prevBest);
      if (isNewRecord && player.bestLapMs !== null) {
        this.saveBestLap(spline.def.id, player.bestLapMs);
      }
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
      };
      this.menu.showFinish(telemetry);
    }
  }

  private renderFrame(frameDt: number, fps: number): void {
    this.elapsedSec += frameDt;

    if (this.phase === 'menu') {
      const targetMorph = this.hangarMorphPreview ? 1 : 0;
      this.hangarMorphValue += (targetMorph - this.hangarMorphValue) * (1 - Math.exp(-7 * frameDt));
      this.hangarCarMesh?.updateShowcase(this.elapsedSec, this.hangarMorphValue);
      this.cameraRig.updateHangar(this.elapsedSec);
      this.postFXHangar.render(0, this.hangarMorphValue * 0.25, this.elapsedSec);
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

    this.hud.update(
      player,
      this.vehicles,
      spline,
      frameDt,
      fps,
      this.loadBestLap(spline.def.id),
      this.obstacleSystem?.states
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

  private loadBestLap(trackId: string): number | null {
    try {
      const raw = localStorage.getItem(`${STORAGE_PREFIX}${trackId}`);
      if (!raw) return null;
      const val = Number(raw);
      return Number.isFinite(val) && val > 0 ? val : null;
    } catch {
      return null;
    }
  }

  private saveBestLap(trackId: string, ms: number): void {
    try {
      localStorage.setItem(`${STORAGE_PREFIX}${trackId}`, String(Math.round(ms)));
    } catch {
      // Ignore storage quota errors
    }
  }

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
    window.removeEventListener('resize', this.handleResize);
  }
}
