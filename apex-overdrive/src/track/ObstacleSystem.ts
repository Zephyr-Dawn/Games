import * as THREE from 'three';
import { TrackSpline } from './TrackSpline';
import { ObstacleDef } from '../types/game';
import { createHazardChevronTexture } from '../world/ProceduralTextures';

export interface ObstacleRuntimeState {
  def: ObstacleDef;
  s: number;
  currentD: number;
  brokenTimer: number;
  hitFlash: number;
}

interface ObstacleVisual {
  root: THREE.Group;
  rotor?: THREE.Object3D;
  beaconMat?: THREE.MeshStandardMaterial;
  scanCone?: THREE.Mesh;
}

export class ObstacleSystem {
  readonly states: ObstacleRuntimeState[] = [];
  private visuals: ObstacleVisual[] = [];
  private group: THREE.Group | null = null;
  private disposables: Array<{ dispose: () => void }> = [];

  constructor(private readonly spline: TrackSpline) {
    for (const def of spline.def.obstacles) {
      this.states.push({
        def,
        s: spline.wrapS(def.sRatio * spline.totalLength),
        currentD: def.d,
        brokenTimer: 0,
        hitFlash: 0,
      });
    }
  }

  reset(): void {
    for (const st of this.states) {
      st.currentD = st.def.d;
      st.brokenTimer = 0;
      st.hitFlash = 0;
    }
  }

  buildMeshes(maxAnisotropy = 16): THREE.Group {
    const group = new THREE.Group();
    this.group = group;
    this.visuals = [];

    const hazardTex = createHazardChevronTexture(maxAnisotropy);
    const hazardMat = new THREE.MeshStandardMaterial({
      map: hazardTex,
      roughness: 0.48,
      metalness: 0.35,
    });
    const darkTitaniumMat = new THREE.MeshStandardMaterial({
      color: '#1b2230',
      roughness: 0.36,
      metalness: 0.82,
    });
    const barricadeGlowMat = new THREE.MeshStandardMaterial({
      color: '#ff6a00',
      emissive: '#ff5500',
      emissiveIntensity: 1.5,
      transparent: true,
      opacity: 0.72,
    });
    const droneEyeMat = new THREE.MeshStandardMaterial({
      color: '#ff3344',
      emissive: '#ff2233',
      emissiveIntensity: 2.0,
    });
    const scanConeMat = new THREE.MeshBasicMaterial({
      color: '#ff6633',
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.disposables.push(
      hazardTex,
      hazardMat,
      darkTitaniumMat,
      barricadeGlowMat,
      droneEyeMat,
      scanConeMat
    );

    for (const st of this.states) {
      const root = new THREE.Group();
      const vis: ObstacleVisual = { root };

      if (st.def.type === 'barricade') {
        const w = st.def.width;
        const h = st.def.height;
        const postGeo = new THREE.BoxGeometry(0.45, h, 0.75);
        const plateGeo = new THREE.BoxGeometry(w - 0.5, 0.52, 0.38);
        const slatGeo = new THREE.BoxGeometry(w - 0.8, 0.16, 0.16);
        this.disposables.push(postGeo, plateGeo, slatGeo);

        const lPost = new THREE.Mesh(postGeo, darkTitaniumMat);
        lPost.position.set(-w * 0.5 + 0.22, h * 0.5, 0);
        const rPost = new THREE.Mesh(postGeo, darkTitaniumMat);
        rPost.position.set(w * 0.5 - 0.22, h * 0.5, 0);
        const mainPlate = new THREE.Mesh(plateGeo, hazardMat);
        mainPlate.position.set(0, h * 0.56, 0);
        const slatTop = new THREE.Mesh(slatGeo, barricadeGlowMat);
        slatTop.position.set(0, h * 0.9, 0);
        const slatBot = new THREE.Mesh(slatGeo, barricadeGlowMat);
        slatBot.position.set(0, h * 0.26, 0);
        root.add(lPost, rPost, mainPlate, slatTop, slatBot);
      } else if (st.def.type === 'drone') {
        const hullGeo = new THREE.CylinderGeometry(1.15, 1.35, 0.65, 8);
        const eyeGeo = new THREE.SphereGeometry(0.32, 12, 10);
        const podGeo = new THREE.BoxGeometry(0.65, 0.32, 1.35);
        const rotorGeo = new THREE.TorusGeometry(0.48, 0.06, 8, 16);
        rotorGeo.rotateX(Math.PI / 2);
        const coneGeo = new THREE.ConeGeometry(1.85, 2.2, 16, 1, true);
        this.disposables.push(hullGeo, eyeGeo, podGeo, rotorGeo, coneGeo);

        const hull = new THREE.Mesh(hullGeo, darkTitaniumMat);
        hull.position.y = 1.55;
        const eye = new THREE.Mesh(eyeGeo, droneEyeMat);
        eye.position.set(0, 1.55, 1.15); // facing oncoming player (+Z in track basis!)
        const eyeBack = new THREE.Mesh(eyeGeo, droneEyeMat);
        eyeBack.position.set(0, 1.55, -1.15);

        const rotorGroup = new THREE.Group();
        rotorGroup.position.y = 1.95;
        const lPod = new THREE.Mesh(podGeo, darkTitaniumMat);
        lPod.position.set(-1.3, -0.35, 0);
        const rPod = new THREE.Mesh(podGeo, darkTitaniumMat);
        rPod.position.set(1.3, -0.35, 0);
        const lRot = new THREE.Mesh(rotorGeo, barricadeGlowMat);
        lRot.position.set(-1.3, 0, 0);
        const rRot = new THREE.Mesh(rotorGeo, barricadeGlowMat);
        rRot.position.set(1.3, 0, 0);
        rotorGroup.add(lRot, rRot);

        // Downward scan cone so drone ground footprint is unmistakable from 150m away
        const scanCone = new THREE.Mesh(coneGeo, scanConeMat);
        scanCone.position.y = 0.85;
        vis.rotor = rotorGroup;
        vis.scanCone = scanCone;
        root.add(hull, eye, eyeBack, lPod, rPod, rotorGroup, scanCone);
      } else {
        // Tapered hexagonal pylon bollard
        const baseGeo = new THREE.CylinderGeometry(0.68, 0.84, 0.45, 6);
        const bodyGeo = new THREE.CylinderGeometry(0.32, 0.56, st.def.height - 0.5, 6);
        const tipGeo = new THREE.SphereGeometry(0.28, 12, 8);
        const beaconMat = new THREE.MeshStandardMaterial({
          color: '#f59e0b',
          emissive: '#f59e0b',
          emissiveIntensity: 1.8,
        });
        this.disposables.push(baseGeo, bodyGeo, tipGeo, beaconMat);

        const base = new THREE.Mesh(baseGeo, darkTitaniumMat);
        base.position.y = 0.22;
        const body = new THREE.Mesh(bodyGeo, hazardMat);
        body.position.y = 0.45 + (st.def.height - 0.5) * 0.5;
        const tip = new THREE.Mesh(tipGeo, beaconMat);
        tip.position.y = st.def.height;
        vis.beaconMat = beaconMat;
        root.add(base, body, tip);
      }

      this.syncVisualTransform(st, vis, 0);
      group.add(root);
      this.visuals.push(vis);
    }

    return group;
  }

  update(dt: number, elapsedSec: number): void {
    for (let i = 0; i < this.states.length; i++) {
      const st = this.states[i];
      if (st.brokenTimer > 0) {
        st.brokenTimer = Math.max(0, st.brokenTimer - dt);
      }
      if (st.hitFlash > 0) {
        st.hitFlash = Math.max(0, st.hitFlash - dt);
      }

      if (st.def.type === 'drone' && st.def.patrolAmp) {
        const frame = this.spline.sampleAt(st.s);
        const maxD = Math.max(1.5, frame.halfWidth - st.def.width * 0.5 - 1.5);
        const rawD =
          st.def.d +
          Math.sin(elapsedSec * (st.def.patrolSpeed ?? 1.2) + (st.def.patrolPhase ?? 0)) *
            st.def.patrolAmp;
        st.currentD = Math.max(-maxD, Math.min(maxD, rawD));
      } else {
        st.currentD = st.def.d;
      }

      if (this.visuals[i]) {
        this.syncVisualTransform(st, this.visuals[i], elapsedSec);
      }
    }
  }

  private syncVisualTransform(
    st: ObstacleRuntimeState,
    vis: ObstacleVisual,
    elapsedSec: number
  ): void {
    const broken = st.brokenTimer > 0;
    vis.root.visible = !broken || st.brokenTimer < 0.5;

    if (broken) {
      // Smooth holographic respawn pop-in during final 0.5s
      const fade = Math.max(0.05, 1 - st.brokenTimer / 0.5);
      vis.root.scale.set(fade, fade, fade);
    } else {
      vis.root.scale.set(1, 1, 1);
    }

    const frame = this.spline.sampleAt(st.s);
    const hoverBob = st.def.type === 'drone' ? Math.sin(elapsedSec * 4.5 + st.s) * 0.16 : 0;

    vis.root.position
      .copy(frame.position)
      .addScaledVector(frame.right, st.currentD)
      .addScaledVector(frame.up, hoverBob);

    const basis = new THREE.Matrix4().makeBasis(
      frame.right,
      frame.up,
      frame.tangent.clone().negate()
    );
    vis.root.quaternion.setFromRotationMatrix(basis);

    if (vis.rotor) {
      vis.rotor.rotation.y = elapsedSec * 6.5;
    }
    if (vis.beaconMat) {
      vis.beaconMat.emissiveIntensity = 1.15 + 0.9 * (Math.sin(elapsedSec * 7 + st.s) * 0.5 + 0.5);
    }
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.disposables = [];
    this.visuals = [];
    this.group = null;
  }
}
