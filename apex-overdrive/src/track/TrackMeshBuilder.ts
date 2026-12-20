import * as THREE from 'three';
import { TrackSpline } from './TrackSpline';
import {
  createBoostPadTexture,
  createChevronSignTexture,
  createMaglevRoadTexture,
  createOverheadSignTexture,
  createStartLineTexture,
  createStreetRoadTexture,
  createStreetRoughnessTexture,
} from '../world/ProceduralTextures';

export interface BuiltTrack {
  group: THREE.Group;
  update: (dt: number, elapsedSec: number) => void;
  dispose: () => void;
}

export function buildTrackMesh(spline: TrackSpline, maxAnisotropy = 8): BuiltTrack {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const biome = spline.def.biome;

  const accentHex = biome === 'canyon' ? '#f59e0b' : biome === 'orbital' ? '#56f0d8' : '#38d9f5';
  const streetEmissive = biome === 'canyon' ? '#2c1c0f' : biome === 'orbital' ? '#102c36' : '#132436';
  const lampHex = biome === 'canyon' ? '#ffd39b' : biome === 'orbital' ? '#cffafe' : '#dbeeff';

  const streetTex = createStreetRoadTexture(maxAnisotropy);
  const streetRoughTex = createStreetRoughnessTexture(maxAnisotropy);
  const maglevTex = createMaglevRoadTexture(maxAnisotropy);
  const boostTex = createBoostPadTexture(maxAnisotropy);
  const startTex = createStartLineTexture(maxAnisotropy);
  const chevronTex = createChevronSignTexture('#f59e0b', maxAnisotropy);
  const signSectorTex = createOverheadSignTexture(
    `${spline.def.name}`,
    biome === 'canyon' ? 'DESERT EXPRESSWAY' : biome === 'orbital' ? 'ORBITAL SKYWAY' : 'HIGH-SPEED EXPRESSWAY',
    accentHex,
    maxAnisotropy
  );
  const signMaglevTex = createOverheadSignTexture('MAGLEV CORRIDOR', 'ANTI-GRAVITY ENGAGED', '#a78bfa', maxAnisotropy);
  const signTunnelTex = createOverheadSignTexture('TUNNEL APPROACH', 'REDUCED CLEARANCE · SPEED ZONE', accentHex, maxAnisotropy);

  disposables.push(
    streetTex,
    streetRoughTex,
    maglevTex,
    boostTex,
    startTex,
    chevronTex,
    signSectorTex,
    signMaglevTex,
    signTunnelTex
  );

  const streetMat = new THREE.MeshStandardMaterial({
    map: streetTex,
    roughnessMap: streetRoughTex,
    roughness: 0.48,
    metalness: 0.28,
    emissive: new THREE.Color(streetEmissive),
    emissiveMap: streetTex,
    emissiveIntensity: 0.22,
  });

  const maglevMat = new THREE.MeshStandardMaterial({
    map: maglevTex,
    roughness: 0.34,
    metalness: 0.62,
    emissive: new THREE.Color('#34488a'),
    emissiveMap: maglevTex,
    emissiveIntensity: 0.44,
  });

  const concreteMat = new THREE.MeshStandardMaterial({
    color: biome === 'canyon' ? '#3d302a' : biome === 'orbital' ? '#2c384a' : '#232b38',
    roughness: 0.78,
    metalness: 0.14,
    side: THREE.DoubleSide,
  });

  const brushedSteelMat = new THREE.MeshStandardMaterial({
    color: biome === 'orbital' ? '#6c7c94' : '#465366',
    roughness: 0.36,
    metalness: 0.84,
  });

  const cableMat = new THREE.MeshStandardMaterial({
    color: '#94a3b8',
    roughness: 0.35,
    metalness: 0.88,
  });

  const barrierGlassCyan = new THREE.MeshBasicMaterial({
    color: accentHex,
    transparent: true,
    opacity: 0.1,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const barrierGlassMag = new THREE.MeshBasicMaterial({
    color: '#8f6ee8',
    transparent: true,
    opacity: 0.12,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const ledNormalMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 1.25,
    roughness: 0.2,
  });
  const ledAlertMat = new THREE.MeshStandardMaterial({
    color: '#f59e0b',
    emissive: '#f59e0b',
    emissiveIntensity: 1.45,
    roughness: 0.2,
  });
  const ledMaglevMat = new THREE.MeshStandardMaterial({
    color: '#9c6eff',
    emissive: '#9c6eff',
    emissiveIntensity: 1.35,
    roughness: 0.2,
  });
  const lampHeadMat = new THREE.MeshStandardMaterial({
    color: lampHex,
    emissive: lampHex,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });
  const tunnelCeilingLedMat = new THREE.MeshStandardMaterial({
    color: '#e0f2fe',
    emissive: accentHex,
    emissiveIntensity: 1.18,
    roughness: 0.2,
  });

  disposables.push(
    streetMat,
    maglevMat,
    concreteMat,
    brushedSteelMat,
    cableMat,
    barrierGlassCyan,
    barrierGlassMag,
    ledNormalMat,
    ledAlertMat,
    ledMaglevMat,
    lampHeadMat,
    tunnelCeilingLedMat
  );

  const N = spline.lutSize;
  const dsStep = spline.totalLength / N;

  const streetPos: number[] = [];
  const streetUV: number[] = [];
  const streetNorm: number[] = [];
  const streetIdx: number[] = [];

  const maglevPos: number[] = [];
  const maglevUV: number[] = [];
  const maglevNorm: number[] = [];
  const maglevIdx: number[] = [];

  const deckPos: number[] = [];
  const deckIdx: number[] = [];

  const railCyanPos: number[] = [];
  const railCyanIdx: number[] = [];
  const railMagPos: number[] = [];
  const railMagIdx: number[] = [];

  const pushQuad = (
    posArr: number[],
    normArr: number[] | null,
    uvArr: number[] | null,
    idxArr: number[],
    p0: THREE.Vector3,
    p1: THREE.Vector3,
    p2: THREE.Vector3,
    p3: THREE.Vector3,
    normal: THREE.Vector3,
    v0: number,
    v1: number
  ) => {
    const base = posArr.length / 3;
    posArr.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z, p3.x, p3.y, p3.z);
    if (normArr) {
      normArr.push(
        normal.x, normal.y, normal.z,
        normal.x, normal.y, normal.z,
        normal.x, normal.y, normal.z,
        normal.x, normal.y, normal.z
      );
    }
    if (uvArr) uvArr.push(0, v0, 1, v0, 0, v1, 1, v1);
    idxArr.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  };

  const p0 = new THREE.Vector3();
  const p1 = new THREE.Vector3();
  const p2 = new THREE.Vector3();
  const p3 = new THREE.Vector3();
  const b0 = new THREE.Vector3();
  const b1 = new THREE.Vector3();
  const b2 = new THREE.Vector3();
  const b3 = new THREE.Vector3();
  const s0 = new THREE.Vector3();
  const s1 = new THREE.Vector3();
  const s2 = new THREE.Vector3();
  const s3 = new THREE.Vector3();
  const avgUp = new THREE.Vector3();

  for (let i = 0; i < N; i++) {
    const a = spline.samples[i];
    const b = spline.samples[(i + 1) % N];
    const v0 = (i * dsStep) / 18;
    const v1 = ((i + 1) * dsStep) / 18;

    p0.copy(a.position).addScaledVector(a.right, -a.halfWidth);
    p1.copy(a.position).addScaledVector(a.right, a.halfWidth);
    p2.copy(b.position).addScaledVector(b.right, -b.halfWidth);
    p3.copy(b.position).addScaledVector(b.right, b.halfWidth);
    avgUp.addVectors(a.up, b.up).normalize();

    if (a.zone === 'maglev') {
      pushQuad(maglevPos, maglevNorm, maglevUV, maglevIdx, p0, p1, p2, p3, avgUp, v0, v1);
    } else {
      pushQuad(streetPos, streetNorm, streetUV, streetIdx, p0, p1, p2, p3, avgUp, v0, v1);
    }

    const lipOut = 0.85;
    const soffitIn = 2.6;
    const girderDepth = -2.2;
    s0.copy(p0).addScaledVector(a.right, -lipOut);
    s1.copy(p1).addScaledVector(a.right, lipOut);
    s2.copy(p2).addScaledVector(b.right, -lipOut);
    s3.copy(p3).addScaledVector(b.right, lipOut);

    b0.copy(p0).addScaledVector(a.right, soffitIn).addScaledVector(a.up, girderDepth);
    b1.copy(p1).addScaledVector(a.right, -soffitIn).addScaledVector(a.up, girderDepth);
    b2.copy(p2).addScaledVector(b.right, soffitIn).addScaledVector(b.up, girderDepth);
    b3.copy(p3).addScaledVector(b.right, -soffitIn).addScaledVector(b.up, girderDepth);

    pushQuad(deckPos, null, null, deckIdx, b1, b0, b3, b2, avgUp, 0, 1);
    pushQuad(deckPos, null, null, deckIdx, b0, s0, b2, s2, avgUp, 0, 1);
    pushQuad(deckPos, null, null, deckIdx, s1, b1, s3, b3, avgUp, 0, 1);
    pushQuad(deckPos, null, null, deckIdx, s0, p0, s2, p2, avgUp, 0, 1);
    pushQuad(deckPos, null, null, deckIdx, p1, s1, p3, s3, avgUp, 0, 1);

    const railH = a.zone === 'maglev' ? 1.85 : 1.55;
    const targetRailPos = a.zone === 'maglev' ? railMagPos : railCyanPos;
    const targetRailIdx = a.zone === 'maglev' ? railMagIdx : railCyanIdx;
    for (const side of [-1, 1]) {
      const rBot0 = a.position.clone().addScaledVector(a.right, side * (a.halfWidth + 0.45));
      const rBot1 = b.position.clone().addScaledVector(b.right, side * (b.halfWidth + 0.45));
      const rTop0 = rBot0.clone().addScaledVector(a.up, railH);
      const rTop1 = rBot1.clone().addScaledVector(b.up, railH);
      pushQuad(targetRailPos, null, null, targetRailIdx, rBot0, rTop0, rBot1, rTop1, avgUp, 0, 1);
    }
  }

  const finalizeRibbon = (
    pos: number[],
    norm: number[] | null,
    uv: number[] | null,
    idx: number[],
    mat: THREE.Material
  ) => {
    if (pos.length === 0) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    if (norm) geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
    else geo.computeVertexNormals();
    if (uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    group.add(new THREE.Mesh(geo, mat));
    disposables.push(geo);
  };

  finalizeRibbon(streetPos, streetNorm, streetUV, streetIdx, streetMat);
  finalizeRibbon(maglevPos, maglevNorm, maglevUV, maglevIdx, maglevMat);
  finalizeRibbon(deckPos, null, null, deckIdx, concreteMat);
  finalizeRibbon(railCyanPos, null, null, railCyanIdx, barrierGlassCyan);
  finalizeRibbon(railMagPos, null, null, railMagIdx, barrierGlassMag);

  const railBeamGeo = new THREE.BoxGeometry(0.18, 0.2, dsStep * 2.08);
  const ledGeo = new THREE.BoxGeometry(0.12, 0.12, dsStep * 2.08);
  const postGeo = new THREE.BoxGeometry(0.24, 1.8, 0.26);
  const lampPoleGeo = new THREE.BoxGeometry(0.2, 6.2, 0.2);
  const lampArmGeo = new THREE.BoxGeometry(2.1, 0.16, 0.18);
  const lampHeadGeo = new THREE.BoxGeometry(0.95, 0.1, 0.28);
  disposables.push(railBeamGeo, ledGeo, postGeo, lampPoleGeo, lampArmGeo, lampHeadGeo);

  const beamMats: THREE.Matrix4[] = [];
  const postMats: THREE.Matrix4[] = [];
  const ledNormalMats: THREE.Matrix4[] = [];
  const ledAlertMats: THREE.Matrix4[] = [];
  const ledMaglevMats: THREE.Matrix4[] = [];
  const lampPoleMats: THREE.Matrix4[] = [];
  const lampArmMats: THREE.Matrix4[] = [];
  const lampHeadMats: THREE.Matrix4[] = [];

  const basisMat = new THREE.Matrix4();
  const posTmp = new THREE.Vector3();
  const quatTmp = new THREE.Quaternion();
  const scaleTmp = new THREE.Vector3(1, 1, 1);

  for (let i = 0; i < N; i += 2) {
    const f = spline.samples[i];
    basisMat.makeBasis(f.right, f.up, f.tangent.clone().negate());
    quatTmp.setFromRotationMatrix(basisMat);

    const railH = f.zone === 'maglev' ? 1.88 : 1.58;
    for (const side of [-1, 1]) {
      const bm = new THREE.Matrix4();
      posTmp.copy(f.position).addScaledVector(f.right, side * (f.halfWidth + 0.42)).addScaledVector(f.up, 0.56);
      bm.compose(posTmp, quatTmp, scaleTmp);
      beamMats.push(bm);

      const lm = new THREE.Matrix4();
      posTmp.copy(f.position).addScaledVector(f.right, side * (f.halfWidth + 0.46)).addScaledVector(f.up, railH);
      lm.compose(posTmp, quatTmp, scaleTmp);
      if (f.zone === 'maglev') ledMaglevMats.push(lm);
      else if (Math.abs(f.curvature) > 0.0072 && Math.sign(f.curvature) !== side) ledAlertMats.push(lm);
      else ledNormalMats.push(lm);

      if (i % 4 === 0) {
        const pm = new THREE.Matrix4();
        posTmp
          .copy(f.position)
          .addScaledVector(f.right, side * (f.halfWidth + 0.58))
          .addScaledVector(f.up, railH * 0.5);
        pm.compose(posTmp, quatTmp, new THREE.Vector3(1, railH / 1.8, 1));
        postMats.push(pm);
      }

      // Highway streetlamp poles outside barriers every ~44m (outside tunnels)
      if (f.zone !== 'tunnel' && i % 16 === 0) {
        const lpm = new THREE.Matrix4();
        posTmp.copy(f.position).addScaledVector(f.right, side * (f.halfWidth + 0.85)).addScaledVector(f.up, 3.1);
        lpm.compose(posTmp, quatTmp, scaleTmp);
        lampPoleMats.push(lpm);

        const lam = new THREE.Matrix4();
        posTmp.copy(f.position).addScaledVector(f.right, side * (f.halfWidth - 0.15)).addScaledVector(f.up, 6.2);
        lam.compose(posTmp, quatTmp, scaleTmp);
        lampArmMats.push(lam);

        const lhm = new THREE.Matrix4();
        posTmp.copy(f.position).addScaledVector(f.right, side * (f.halfWidth - 0.75)).addScaledVector(f.up, 6.1);
        lhm.compose(posTmp, quatTmp, scaleTmp);
        lampHeadMats.push(lhm);
      }
    }
  }

  const addInstanced = (geo: THREE.BufferGeometry, mat: THREE.Material, mats: THREE.Matrix4[]) => {
    if (mats.length === 0) return;
    const im = new THREE.InstancedMesh(geo, mat, mats.length);
    for (let i = 0; i < mats.length; i++) im.setMatrixAt(i, mats[i]);
    im.instanceMatrix.needsUpdate = true;
    group.add(im);
  };

  addInstanced(railBeamGeo, brushedSteelMat, beamMats);
  addInstanced(postGeo, brushedSteelMat, postMats);
  addInstanced(ledGeo, ledNormalMat, ledNormalMats);
  addInstanced(ledGeo, ledAlertMat, ledAlertMats);
  addInstanced(ledGeo, ledMaglevMat, ledMaglevMats);
  addInstanced(lampPoleGeo, brushedSteelMat, lampPoleMats);
  addInstanced(lampArmGeo, brushedSteelMat, lampArmMats);
  addInstanced(lampHeadGeo, lampHeadMat, lampHeadMats);

  // Tapered Concrete Viaduct Piers with Cross-Head Capitals
  const pierGeo = new THREE.CylinderGeometry(1.15, 1.75, 68, 8);
  const capitalGeo = new THREE.BoxGeometry(19.5, 2.2, 3.6);
  const pierMats: THREE.Matrix4[] = [];
  const capMats: THREE.Matrix4[] = [];
  for (let i = 0; i < N; i += 24) {
    const f = spline.samples[i];
    if (f.position.y > 0.8) {
      const m = new THREE.Matrix4();
      m.makeTranslation(f.position.x, f.position.y - 36.2, f.position.z);
      pierMats.push(m);

      const cm = new THREE.Matrix4();
      basisMat.makeBasis(f.right, f.up, f.tangent.clone().negate());
      quatTmp.setFromRotationMatrix(basisMat);
      posTmp.copy(f.position).addScaledVector(f.up, -2.9);
      cm.compose(posTmp, quatTmp, scaleTmp);
      capMats.push(cm);
    }
  }
  disposables.push(pierGeo, capitalGeo);
  addInstanced(pierGeo, concreteMat, pierMats);
  addInstanced(capitalGeo, concreteMat, capMats);

  // === Signature Cable-Stayed Suspension Bridge Towers (2 landmarks per circuit!) ===
  const buildBridgeTower = (sampleIdx: number) => {
    const f = spline.samples[sampleIdx % N];
    const towerGroup = new THREE.Group();
    const w = f.halfWidth + 2.8;
    const towerH = 44;

    const legGeo = new THREE.BoxGeometry(1.8, towerH, 2.4);
    const crossGeo = new THREE.BoxGeometry(w * 2, 1.6, 2.0);
    const topBeaconGeo = new THREE.SphereGeometry(0.65, 8, 6);
    disposables.push(legGeo, crossGeo, topBeaconGeo);

    const lLeg = new THREE.Mesh(legGeo, concreteMat);
    lLeg.position.set(-w + 1.2, towerH * 0.5 - 6, 0);
    lLeg.rotation.z = -0.055;
    const rLeg = new THREE.Mesh(legGeo, concreteMat);
    rLeg.position.set(w - 1.2, towerH * 0.5 - 6, 0);
    rLeg.rotation.z = 0.055;
    towerGroup.add(lLeg, rLeg);

    const crossLow = new THREE.Mesh(crossGeo, brushedSteelMat);
    crossLow.position.set(0, 15, 0);
    crossLow.scale.x = 0.94;
    const crossTop = new THREE.Mesh(crossGeo, brushedSteelMat);
    crossTop.position.set(0, 31, 0);
    crossTop.scale.x = 0.85;
    towerGroup.add(crossLow, crossTop);

    const beacon = new THREE.Mesh(topBeaconGeo, ledNormalMat);
    beacon.position.set(-w * 0.82, towerH - 5.6, 0);
    const beaconR = new THREE.Mesh(topBeaconGeo, ledNormalMat);
    beaconR.position.set(w * 0.82, towerH - 5.6, 0);
    towerGroup.add(beacon, beaconR);

    // Taut diagonal stay cables descending forward & backward along the deck
    const cableGeo = new THREE.CylinderGeometry(0.08, 0.08, 1, 6);
    disposables.push(cableGeo);
    const upY = new THREE.Vector3(0, 1, 0);
    for (const side of [-1, 1]) {
      const anchor = new THREE.Vector3(side * (w - 2.3), 33, 0);
      for (const dir of [-1, 1]) {
        for (let k = 1; k <= 4; k++) {
          const deckPt = new THREE.Vector3(side * (f.halfWidth + 0.5), 1.4, dir * k * 14);
          const span = new THREE.Vector3().subVectors(deckPt, anchor);
          const len = span.length();
          const cable = new THREE.Mesh(cableGeo, cableMat);
          cable.position.copy(anchor).addScaledVector(span, 0.5);
          cable.scale.set(1, len, 1);
          cable.quaternion.setFromUnitVectors(upY, span.normalize());
          towerGroup.add(cable);
        }
      }
    }

    const m = new THREE.Matrix4().makeBasis(f.right, f.up, f.tangent.clone().negate());
    towerGroup.position.copy(f.position);
    towerGroup.quaternion.setFromRotationMatrix(m);
    group.add(towerGroup);
  };

  buildBridgeTower(Math.floor(N * 0.62));
  buildBridgeTower(Math.floor(N * 0.78));

  // Tapered Steel Highway Overhead Gantries with crisp Signage Boards
  const buildGantry = (
    frame: (typeof spline.samples)[number],
    signTex?: THREE.CanvasTexture,
    isTransition = false
  ) => {
    const archGroup = new THREE.Group();
    const w = frame.halfWidth + 1.4;
    const h = isTransition ? 11.4 : 10.6;

    const legGeo = new THREE.CylinderGeometry(0.32, 0.52, h, 8);
    const trussGeo = new THREE.BoxGeometry(w * 2 + 1.1, isTransition ? 0.85 : 0.55, 0.9);
    const lightBarGeo = new THREE.BoxGeometry(w * 1.75, 0.16, 0.28);
    disposables.push(legGeo, trussGeo, lightBarGeo);

    const lLeg = new THREE.Mesh(legGeo, brushedSteelMat);
    lLeg.position.set(-w, h * 0.5, 0);
    const rLeg = new THREE.Mesh(legGeo, brushedSteelMat);
    rLeg.position.set(w, h * 0.5, 0);
    const topBeam = new THREE.Mesh(trussGeo, brushedSteelMat);
    topBeam.position.set(0, h, 0);
    const lightBar = new THREE.Mesh(lightBarGeo, isTransition ? ledMaglevMat : ledNormalMat);
    lightBar.position.set(0, h - 0.5, 0);
    archGroup.add(lLeg, rLeg, topBeam, lightBar);

    if (signTex) {
      const signGeo = new THREE.BoxGeometry(Math.min(18, w * 1.25), 3.1, 0.3);
      const signMat = new THREE.MeshStandardMaterial({
        map: signTex,
        emissiveMap: signTex,
        emissive: new THREE.Color('#ffffff'),
        emissiveIntensity: 0.55,
        roughness: 0.35,
        metalness: 0.4,
      });
      disposables.push(signGeo, signMat);
      const board = new THREE.Mesh(signGeo, signMat);
      board.position.set(0, h + 0.1, 0.35);
      archGroup.add(board);
    }

    const m = new THREE.Matrix4().makeBasis(frame.right, frame.up, frame.tangent.clone().negate());
    archGroup.position.copy(frame.position);
    archGroup.quaternion.setFromRotationMatrix(m);
    group.add(archGroup);
  };

  const tunnelSampleRadius = 13.0;
  const tunnelArchGeo = new THREE.TorusGeometry(tunnelSampleRadius, 0.42, 8, 28, Math.PI);
  const tunnelLedArcGeo = new THREE.TorusGeometry(tunnelSampleRadius - 0.48, 0.11, 6, 24, Math.PI * 0.65);
  disposables.push(tunnelArchGeo, tunnelLedArcGeo);

  for (let i = 0; i < N; i += 28) {
    const f = spline.samples[i];
    if (f.zone === 'tunnel') continue;
    buildGantry(f, i === 84 ? signSectorTex : undefined, false);
  }

  for (let i = 0; i < N; i += 6) {
    const f = spline.samples[i];
    if (f.zone !== 'tunnel') continue;
    const ribGroup = new THREE.Group();
    const rib = new THREE.Mesh(tunnelArchGeo, brushedSteelMat);
    const ledArc = new THREE.Mesh(tunnelLedArcGeo, tunnelCeilingLedMat);
    ledArc.rotation.z = Math.PI * 0.175;
    ribGroup.add(rib, ledArc);
    const m = new THREE.Matrix4().makeBasis(f.right, f.up, f.tangent.clone().negate());
    ribGroup.position.copy(f.position);
    ribGroup.quaternion.setFromRotationMatrix(m);
    group.add(ribGroup);
  }

  for (const tr of spline.getZoneTransitions()) {
    if (tr.to === 'maglev') buildGantry(spline.sampleAt(tr.s), signMaglevTex, true);
    else if (tr.to === 'tunnel') buildGantry(spline.sampleAt(tr.s), signTunnelTex, false);
    else if (tr.from === 'maglev') buildGantry(spline.sampleAt(tr.s), undefined, true);
  }

  // Automatic curve chevron signs
  const chevronGeo = new THREE.PlaneGeometry(6.2, 2.5);
  const chevronMat = new THREE.MeshStandardMaterial({
    map: chevronTex,
    emissiveMap: chevronTex,
    emissive: new THREE.Color('#f59e0b'),
    emissiveIntensity: 0.72,
    transparent: true,
    side: THREE.DoubleSide,
  });
  disposables.push(chevronGeo, chevronMat);
  for (let i = 0; i < N; i += 10) {
    const f = spline.samples[i];
    if (Math.abs(f.curvature) > 0.0076) {
      const outsideSide = f.curvature > 0 ? -1 : 1;
      const sign = new THREE.Mesh(chevronGeo, chevronMat);
      sign.position
        .copy(f.position)
        .addScaledVector(f.right, outsideSide * (f.halfWidth + 1.15))
        .addScaledVector(f.up, 3.2);
      const m = new THREE.Matrix4().makeBasis(f.right, f.up, f.tangent.clone().negate());
      sign.quaternion.setFromRotationMatrix(m);
      if (f.curvature < 0) sign.scale.x = -1;
      group.add(sign);
    }
  }

  // Start / Finish Checkered Strip & Gantry
  {
    const startF = spline.sampleAt(0);
    const stripGeo = new THREE.PlaneGeometry(startF.halfWidth * 1.96, 5.2);
    const stripMat = new THREE.MeshStandardMaterial({
      map: startTex,
      roughness: 0.55,
      metalness: 0.15,
    });
    disposables.push(stripGeo, stripMat);
    const strip = new THREE.Mesh(stripGeo, stripMat);
    const basis = new THREE.Matrix4().makeBasis(startF.right, startF.up, startF.tangent.clone().negate());
    strip.position.copy(startF.position).addScaledVector(startF.up, 0.06);
    strip.quaternion.setFromRotationMatrix(basis);
    strip.rotateX(-Math.PI / 2);
    group.add(strip);

    const startSignTex = createOverheadSignTexture('APEX OVERDRIVE', 'START // FINISH LINE', accentHex, maxAnisotropy);
    disposables.push(startSignTex);
    buildGantry(startF, startSignTex, false);
  }

  // Boost Pad Meshes
  const boostMat = new THREE.MeshBasicMaterial({
    map: boostTex,
    transparent: true,
    opacity: 0.92,
    side: THREE.DoubleSide,
  });
  disposables.push(boostMat);

  for (const bp of spline.boostPadsResolved) {
    const f = spline.sampleAt(bp.s);
    const padGeo = new THREE.PlaneGeometry(bp.width, bp.length);
    disposables.push(padGeo);
    const pad = new THREE.Mesh(padGeo, boostMat);
    pad.position
      .copy(f.position)
      .addScaledVector(f.right, bp.d)
      .addScaledVector(f.up, 0.12);
    const m = new THREE.Matrix4().makeBasis(f.right, f.up, f.tangent.clone().negate());
    pad.quaternion.setFromRotationMatrix(m);
    pad.rotateX(-Math.PI / 2);
    group.add(pad);
  }

  // Engineered Structural Jump Ramps with side beams & lip lights
  const rampMat = new THREE.MeshStandardMaterial({
    color: '#1e354f',
    emissive: accentHex,
    emissiveIntensity: 0.35,
    roughness: 0.32,
    metalness: 0.65,
    side: THREE.DoubleSide,
  });
  disposables.push(rampMat);

  for (const ramp of spline.jumpRampsResolved) {
    const segs = 12;
    const rPos: number[] = [];
    const rIdx: number[] = [];
    const dMin = ramp.dMin ?? -5.0;
    const dMax = ramp.dMax ?? 5.0;
    for (let i = 0; i < segs; i++) {
      const u0 = i / segs;
      const u1 = (i + 1) / segs;
      const s0 = ramp.sStart + u0 * ramp.length;
      const s1 = ramp.sStart + u1 * ramp.length;
      const h0 = ramp.height * Math.pow(u0, 1.45);
      const h1 = ramp.height * Math.pow(u1, 1.45);
      const f0 = spline.sampleAt(s0);
      const f1 = spline.sampleAt(s1);
      const a0 = f0.position.clone().addScaledVector(f0.right, dMin).addScaledVector(f0.up, h0 + 0.08);
      const a1 = f0.position.clone().addScaledVector(f0.right, dMax).addScaledVector(f0.up, h0 + 0.08);
      const b0 = f1.position.clone().addScaledVector(f1.right, dMin).addScaledVector(f1.up, h1 + 0.08);
      const b1 = f1.position.clone().addScaledVector(f1.right, dMax).addScaledVector(f1.up, h1 + 0.08);
      pushQuad(rPos, null, null, rIdx, a0, a1, b0, b1, f0.up, u0, u1);
    }
    const rGeo = new THREE.BufferGeometry();
    rGeo.setAttribute('position', new THREE.Float32BufferAttribute(rPos, 3));
    rGeo.setIndex(rIdx);
    rGeo.computeVertexNormals();
    disposables.push(rGeo);
    group.add(new THREE.Mesh(rGeo, rampMat));

    // Glowing launch-lip bar for unmistakable jump readability
    const endF = spline.sampleAt(ramp.sStart + ramp.length);
    const lipGeo = new THREE.BoxGeometry(dMax - dMin, 0.28, 0.55);
    disposables.push(lipGeo);
    const lip = new THREE.Mesh(lipGeo, ledNormalMat);
    lip.position
      .copy(endF.position)
      .addScaledVector(endF.right, (dMin + dMax) * 0.5)
      .addScaledVector(endF.up, ramp.height + 0.16);
    const lm = new THREE.Matrix4().makeBasis(endF.right, endF.up, endF.tangent.clone().negate());
    lip.quaternion.setFromRotationMatrix(lm);
    group.add(lip);
  }

  return {
    group,
    update(dt: number, _elapsedSec: number) {
      maglevTex.offset.y -= dt * 1.1;
      boostTex.offset.y -= dt * 2.4;
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
