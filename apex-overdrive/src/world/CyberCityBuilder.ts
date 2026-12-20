import * as THREE from 'three';
import { TrackSpline } from '../track/TrackSpline';
import { createBuildingTexture } from './ProceduralTextures';

export interface CyberCity {
  group: THREE.Group;
  update: (dt: number, elapsedSec: number) => void;
  dispose: () => void;
}

interface TrafficAgent {
  angle: number;
  radius: number;
  y: number;
  speed: number;
  dir: number;
  scale: number;
}

function makeRng(seedStart: number): () => number {
  let seed = seedStart >>> 0;
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function buildCyberCity(spline: TrackSpline, maxAnisotropy = 8): CyberCity {
  const biome = spline.def.biome;
  if (biome === 'canyon') return buildSolarisCanyon(spline);
  if (biome === 'orbital') return buildAetherOrbital(spline);
  return buildMetropolis(spline, maxAnisotropy);
}

// =====================================================================
// BIOME 1: METROPOLIS (Twilight Skyscrapers + Skybridges + Helipads)
// =====================================================================
function buildMetropolis(spline: TrackSpline, maxAnisotropy: number): CyberCity {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const def = spline.def;

  const skyGeo = new THREE.SphereGeometry(1850, 32, 24);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTopColor: { value: new THREE.Color(def.skyTopHex) },
      uHorizonColor: { value: new THREE.Color(def.skyHorizonHex) },
      uAccentColor: { value: new THREE.Color(def.accentHex) },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uAccentColor;
      varying vec3 vWorldPos;
      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
        float horizonMist = pow(1.0 - abs(dir.y), 6.0);
        vec3 col = mix(uHorizonColor, uTopColor, smoothstep(0.48, 0.94, h));
        col += mix(vec3(0.18, 0.24, 0.36), uAccentColor, 0.22) * horizonMist * 0.22;
        vec3 moonDir = normalize(vec3(0.48, 0.34, -0.80));
        float moonDot = max(dot(dir, moonDir), 0.0);
        col += vec3(0.45, 0.62, 0.85) * pow(moonDot, 220.0) * 0.42;
        col += vec3(0.88, 0.93, 1.0) * smoothstep(0.9982, 0.999, moonDot) * 0.62;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  disposables.push(skyGeo, skyMat);
  group.add(new THREE.Mesh(skyGeo, skyMat));

  const floorGeo = new THREE.PlaneGeometry(3600, 3600);
  floorGeo.rotateX(-Math.PI / 2);
  const floorMat = new THREE.MeshStandardMaterial({ color: '#0b1019', roughness: 0.68, metalness: 0.3 });
  disposables.push(floorGeo, floorMat);
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.position.set(240, -45, 0);
  group.add(floorMesh);

  const blockGrid = new THREE.GridHelper(2400, 60, '#1c2a40', '#121a29');
  blockGrid.position.set(240, -44.8, 0);
  group.add(blockGrid);

  const bldgMats: THREE.MeshStandardMaterial[] = [];
  const towerMatrices: THREE.Matrix4[][] = [[], [], []];
  const podiumMatrices: THREE.Matrix4[] = [];
  const crownMatrices: THREE.Matrix4[] = [];
  const spireMatrices: THREE.Matrix4[] = [];
  const beaconMatrices: THREE.Matrix4[] = [];
  const skybridgeMatrices: THREE.Matrix4[] = [];
  const helipadMatrices: THREE.Matrix4[] = [];

  for (let v = 0; v < 3; v++) {
    const tex = createBuildingTexture(v as 0 | 1 | 2, maxAnisotropy);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color('#dfe8f5'),
      emissiveIntensity: 0.32,
      roughness: 0.34,
      metalness: 0.52,
    });
    disposables.push(tex, mat);
    bldgMats.push(mat);
  }

  const podiumMat = new THREE.MeshStandardMaterial({ color: '#131a26', roughness: 0.62, metalness: 0.4 });
  const crownSteelMat = new THREE.MeshStandardMaterial({ color: '#283344', roughness: 0.35, metalness: 0.85 });
  const skybridgeMat = new THREE.MeshStandardMaterial({ color: '#263850', roughness: 0.3, metalness: 0.72, transparent: true, opacity: 0.82 });
  const aviationBeaconMat = new THREE.MeshBasicMaterial({ color: '#ff4848' });
  const helipadMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
  disposables.push(podiumMat, crownSteelMat, skybridgeMat, aviationBeaconMat, helipadMat);

  const rand = makeRng(def.id === 'neo-tokyo-skyway' ? 1337 : 4242);
  const centerX = 240;
  const centerZ = 0;
  const placedTowers: Array<{ x: number; z: number; h: number }> = [];
  let attempts = 0;

  while (placedTowers.length < 280 && attempts < 2600) {
    attempts += 1;
    const angle = rand() * Math.PI * 2;
    const radius = 58 + Math.pow(rand(), 0.72) * 860;
    const x = centerX + Math.cos(angle) * radius;
    const z = centerZ + Math.sin(angle) * radius;
    const w = 22 + rand() * 34;
    const d = 22 + rand() * 34;
    const footprintRadius = Math.hypot(w * 1.18, d * 1.18) * 0.5;
    const nearest = spline.getMinDistanceXZToTrack(x, z);
    if (nearest.dist < nearest.halfWidth + footprintRadius + 20) continue;

    const h = 65 + Math.pow(rand(), 1.3) * 235;
    const yaw = Math.floor(rand() * 4) * (Math.PI / 2);
    const quat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);

    const podiumH = 18 + rand() * 20;
    podiumMatrices.push(new THREE.Matrix4().compose(new THREE.Vector3(x, -45 + podiumH * 0.5, z), quat, new THREE.Vector3(w * 1.18, podiumH, d * 1.18)));
    towerMatrices[Math.floor(rand() * 3)].push(new THREE.Matrix4().compose(new THREE.Vector3(x, -45 + h * 0.5, z), quat, new THREE.Vector3(w, h, d)));
    const crownH = 8 + rand() * 18;
    crownMatrices.push(new THREE.Matrix4().compose(new THREE.Vector3(x, -45 + h + crownH * 0.5, z), quat, new THREE.Vector3(w * 0.68, crownH, d * 0.68)));

    if (rand() < 0.5) {
      const spireH = 12 + rand() * 26;
      spireMatrices.push(new THREE.Matrix4().compose(new THREE.Vector3(x, -45 + h + crownH + spireH * 0.5, z), quat, new THREE.Vector3(0.9, spireH, 0.9)));
      beaconMatrices.push(new THREE.Matrix4().compose(new THREE.Vector3(x, -45 + h + crownH + spireH + 0.8, z), quat, new THREE.Vector3(1.1, 1.1, 1.1)));
    } else if (rand() < 0.45) {
      // Glowing rooftop helipad ring
      helipadMatrices.push(new THREE.Matrix4().compose(new THREE.Vector3(x, -45 + h + crownH + 0.35, z), new THREE.Quaternion(), new THREE.Vector3(w * 0.24, 0.3, d * 0.24)));
    }

    placedTowers.push({ x, z, h });
  }

  // Elevated glass-and-steel skybridges linking adjacent nearby skyscrapers (never crossing road!)
  const yAxis = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < placedTowers.length && skybridgeMatrices.length < 36; i++) {
    const a = placedTowers[i];
    for (let j = i + 1; j < placedTowers.length; j++) {
      const b = placedTowers[j];
      const dist = Math.hypot(b.x - a.x, b.z - a.z);
      if (dist > 48 && dist < 105) {
        const mx = (a.x + b.x) * 0.5;
        const mz = (a.z + b.z) * 0.5;
        if (spline.getMinDistanceXZToTrack(mx, mz).dist < 32) continue;
        const y = -45 + Math.min(a.h, b.h) * (0.48 + rand() * 0.26);
        const yaw = Math.atan2(b.x - a.x, b.z - a.z);
        skybridgeMatrices.push(
          new THREE.Matrix4().compose(
            new THREE.Vector3(mx, y, mz),
            new THREE.Quaternion().setFromAxisAngle(yAxis, yaw),
            new THREE.Vector3(6.2, 4.2, dist)
          )
        );
        break;
      }
    }
  }

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const spireGeo = new THREE.CylinderGeometry(0.18, 0.65, 1, 6);
  const beaconGeo = new THREE.SphereGeometry(0.65, 8, 6);
  const heliGeo = new THREE.RingGeometry(0.75, 1.0, 20);
  heliGeo.rotateX(-Math.PI / 2);
  disposables.push(boxGeo, spireGeo, beaconGeo, heliGeo);

  const addInstanced = (geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[]) => {
    if (list.length === 0) return;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    for (let i = 0; i < list.length; i++) im.setMatrixAt(i, list[i]);
    im.instanceMatrix.needsUpdate = true;
    group.add(im);
  };

  for (let v = 0; v < 3; v++) addInstanced(boxGeo, bldgMats[v], towerMatrices[v]);
  addInstanced(boxGeo, podiumMat, podiumMatrices);
  addInstanced(boxGeo, crownSteelMat, crownMatrices);
  addInstanced(spireGeo, crownSteelMat, spireMatrices);
  addInstanced(beaconGeo, aviationBeaconMat, beaconMatrices);
  addInstanced(boxGeo, skybridgeMat, skybridgeMatrices);
  addInstanced(heliGeo, helipadMat, helipadMatrices);

  const { mesh: trafficMesh, agents: trafficAgents, update: updateTraffic } = buildTraffic(48, centerX, centerZ, rand, ['#dbeafe', '#f8d5a8', '#f87171']);
  disposables.push(trafficMesh.geometry, trafficMesh.material as THREE.Material);
  group.add(trafficMesh);

  return {
    group,
    update(dt, elapsedSec) {
      updateTraffic(dt, elapsedSec);
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}

// =====================================================================
// BIOME 2: SOLARIS CANYON (Sunset Mesas + Solar-Thermal Towers + Arrays)
// =====================================================================
function buildSolarisCanyon(spline: TrackSpline): CyberCity {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const def = spline.def;

  // Golden-amber desert sunset sky shader with low setting sun disc
  const skyGeo = new THREE.SphereGeometry(1850, 32, 24);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTopColor: { value: new THREE.Color(def.skyTopHex) },
      uHorizonColor: { value: new THREE.Color(def.skyHorizonHex) },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      varying vec3 vWorldPos;
      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = clamp(dir.y, -0.2, 1.0);
        vec3 col = mix(uHorizonColor, uTopColor, smoothstep(0.0, 0.65, h));
        float band = pow(1.0 - abs(dir.y - 0.04), 7.0);
        col += vec3(0.95, 0.48, 0.18) * band * 0.42;
        vec3 sunDir = normalize(vec3(0.35, 0.14, -0.92));
        float sunDot = max(dot(dir, sunDir), 0.0);
        col += vec3(1.0, 0.58, 0.2) * pow(sunDot, 28.0) * 0.55;
        col += vec3(1.0, 0.92, 0.72) * smoothstep(0.9965, 0.9985, sunDot) * 0.95;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  disposables.push(skyGeo, skyMat);
  group.add(new THREE.Mesh(skyGeo, skyMat));

  // Warm terracotta desert basin floor
  const floorGeo = new THREE.PlaneGeometry(3800, 3800);
  floorGeo.rotateX(-Math.PI / 2);
  const floorMat = new THREE.MeshStandardMaterial({ color: '#3b241d', roughness: 0.92, metalness: 0.05 });
  disposables.push(floorGeo, floorMat);
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.position.set(240, -45, 0);
  group.add(floorMesh);

  // Stratified sandstone mesas / canyon buttes
  const mesaGeo = new THREE.CylinderGeometry(0.76, 1.0, 1, 7);
  const mesaMatA = new THREE.MeshStandardMaterial({ color: '#6b3b2c', roughness: 0.92, metalness: 0.04, flatShading: true });
  const mesaMatB = new THREE.MeshStandardMaterial({ color: '#8a4f34', roughness: 0.9, metalness: 0.04, flatShading: true });
  const mesaCapMat = new THREE.MeshStandardMaterial({ color: '#b0704a', roughness: 0.88, metalness: 0.05, flatShading: true });
  const solarTowerMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.5, metalness: 0.3 });
  const solarCoreMat = new THREE.MeshStandardMaterial({ color: '#fde68a', emissive: '#f59e0b', emissiveIntensity: 1.5 });
  const mirrorMat = new THREE.MeshStandardMaterial({ color: '#3b5875', roughness: 0.18, metalness: 0.85 });
  disposables.push(mesaGeo, mesaMatA, mesaMatB, mesaCapMat, solarTowerMat, solarCoreMat, mirrorMat);

  const mesaA: THREE.Matrix4[] = [];
  const mesaB: THREE.Matrix4[] = [];
  const mesaCaps: THREE.Matrix4[] = [];
  const towerMats: THREE.Matrix4[] = [];
  const coreMats: THREE.Matrix4[] = [];
  const mirrorMats: THREE.Matrix4[] = [];

  const rand = makeRng(8080);
  const centerX = 240;
  const centerZ = 0;
  let placed = 0;
  let attempts = 0;
  const yAxis = new THREE.Vector3(0, 1, 0);

  while (placed < 160 && attempts < 2200) {
    attempts += 1;
    const angle = rand() * Math.PI * 2;
    const radius = 68 + Math.pow(rand(), 0.72) * 860;
    const x = centerX + Math.cos(angle) * radius;
    const z = centerZ + Math.sin(angle) * radius;
    const baseR = 24 + rand() * 52;
    if (spline.getMinDistanceXZToTrack(x, z).dist < baseR + 30) continue;

    const h = 42 + Math.pow(rand(), 1.15) * 145;
    const quat = new THREE.Quaternion().setFromAxisAngle(yAxis, rand() * Math.PI * 2);

    mesaA.push(new THREE.Matrix4().compose(new THREE.Vector3(x, -45 + h * 0.32, z), quat, new THREE.Vector3(baseR, h * 0.64, baseR * (0.75 + rand() * 0.5))));
    mesaB.push(new THREE.Matrix4().compose(new THREE.Vector3(x, -45 + h * 0.72, z), quat, new THREE.Vector3(baseR * 0.76, h * 0.42, baseR * 0.72)));
    mesaCaps.push(new THREE.Matrix4().compose(new THREE.Vector3(x, -45 + h * 0.96, z), quat, new THREE.Vector3(baseR * 0.56, h * 0.16, baseR * 0.54)));
    placed += 1;
  }

  // Solar-thermal power collector towers + heliostat mirror arrays
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2 + 0.3;
    const tx = centerX + Math.cos(ang) * (240 + rand() * 210);
    const tz = centerZ + Math.sin(ang) * (240 + rand() * 210);
    if (spline.getMinDistanceXZToTrack(tx, tz).dist < 50) continue;
    const th = 120 + rand() * 45;
    towerMats.push(new THREE.Matrix4().compose(new THREE.Vector3(tx, -45 + th * 0.5, tz), new THREE.Quaternion(), new THREE.Vector3(9, th, 9)));
    coreMats.push(new THREE.Matrix4().compose(new THREE.Vector3(tx, -45 + th + 6, tz), new THREE.Quaternion(), new THREE.Vector3(11, 14, 11)));

    for (let r = 0; r < 14; r++) {
      const ma = (r / 14) * Math.PI * 2;
      const mx = tx + Math.cos(ma) * 32;
      const mz = tz + Math.sin(ma) * 32;
      if (spline.getMinDistanceXZToTrack(mx, mz).dist < 24) continue;
      const mq = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.45, ma, 0));
      mirrorMats.push(new THREE.Matrix4().compose(new THREE.Vector3(mx, -41, mz), mq, new THREE.Vector3(8, 0.4, 5.5)));
    }
  }

  const towerGeo = new THREE.CylinderGeometry(3.2, 6.2, 1, 8);
  const coreGeo = new THREE.CylinderGeometry(0.65, 0.65, 1, 12);
  const mirrorGeo = new THREE.BoxGeometry(1, 1, 1);
  disposables.push(towerGeo, coreGeo, mirrorGeo);

  const addInstanced = (geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[]) => {
    if (list.length === 0) return;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    for (let i = 0; i < list.length; i++) im.setMatrixAt(i, list[i]);
    im.instanceMatrix.needsUpdate = true;
    group.add(im);
  };

  addInstanced(mesaGeo, mesaMatA, mesaA);
  addInstanced(mesaGeo, mesaMatB, mesaB);
  addInstanced(mesaGeo, mesaCapMat, mesaCaps);
  addInstanced(towerGeo, solarTowerMat, towerMats);
  addInstanced(coreGeo, solarCoreMat, coreMats);
  addInstanced(mirrorGeo, mirrorMat, mirrorMats);

  return {
    group,
    update(_dt, _elapsedSec) {},
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}

// =====================================================================
// BIOME 3: AETHER ORBITAL (Animated Aurora + Floating Orbital Rings)
// =====================================================================
function buildAetherOrbital(spline: TrackSpline): CyberCity {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const def = spline.def;

  // Stratospheric aurora sky dome with animated flowing ribbon shader
  const skyGeo = new THREE.SphereGeometry(1900, 32, 24);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTopColor: { value: new THREE.Color(def.skyTopHex) },
      uHorizonColor: { value: new THREE.Color(def.skyHorizonHex) },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform float uTime;
      varying vec3 vWorldPos;
      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 col = mix(uHorizonColor, uTopColor, smoothstep(0.45, 0.92, h));

        // Subtle flowing stratospheric aurora ribbons
        float bandMask = smoothstep(0.08, 0.35, dir.y) * smoothstep(0.78, 0.32, dir.y);
        float wave = sin(dir.x * 7.5 + uTime * 0.35 + sin(dir.z * 4.2 - uTime * 0.22));
        float ribbon = smoothstep(0.35, 0.95, wave * 0.5 + 0.5) * bandMask;
        col += mix(vec3(0.08, 0.65, 0.62), vec3(0.36, 0.28, 0.85), dir.x * 0.5 + 0.5) * ribbon * 0.36;

        // Crisp distant stars
        vec3 sc = floor(dir * 260.0);
        float star = fract(sin(dot(sc, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        col += vec3(0.85, 0.95, 1.0) * step(0.9965, star) * smoothstep(0.0, 0.3, dir.y) * 0.65;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  disposables.push(skyGeo, skyMat);
  group.add(new THREE.Mesh(skyGeo, skyMat));

  // Low stratospheric cloud sea layer far below track
  const cloudGeo = new THREE.PlaneGeometry(3800, 3800);
  cloudGeo.rotateX(-Math.PI / 2);
  const cloudMat = new THREE.MeshBasicMaterial({ color: '#0d2238', transparent: true, opacity: 0.92 });
  disposables.push(cloudGeo, cloudMat);
  const cloudFloor = new THREE.Mesh(cloudGeo, cloudMat);
  cloudFloor.position.set(240, -60, 0);
  group.add(cloudFloor);

  // Massive tilted floating orbital rings framing the horizon
  const ringMat = new THREE.MeshStandardMaterial({ color: '#5c728a', roughness: 0.3, metalness: 0.82 });
  const ringGlowMat = new THREE.MeshBasicMaterial({ color: '#56f0d8' });
  const giantRingGeo = new THREE.TorusGeometry(920, 14, 12, 96);
  const thinRingGeo = new THREE.TorusGeometry(895, 2.2, 8, 96);
  disposables.push(ringMat, ringGlowMat, giantRingGeo, thinRingGeo);

  const ringA = new THREE.Mesh(giantRingGeo, ringMat);
  ringA.position.set(260, 120, -100);
  ringA.rotation.set(0.55, 0.35, 0.2);
  const ringAGlow = new THREE.Mesh(thinRingGeo, ringGlowMat);
  ringA.add(ringAGlow);
  group.add(ringA);

  const ringB = new THREE.Mesh(giantRingGeo, ringMat);
  ringB.scale.setScalar(0.68);
  ringB.position.set(280, -35, 60);
  ringB.rotation.set(1.25, -0.4, 0.6);
  group.add(ringB);

  // Sleek white-titanium aerospace research spires + floating relay platforms
  const spireMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.36, metalness: 0.55 });
  const panelMat = new THREE.MeshStandardMaterial({ color: '#1e3a5f', roughness: 0.26, metalness: 0.78 });
  const dishGeo = new THREE.CylinderGeometry(14, 4, 4, 12);
  const spireBodyGeo = new THREE.CylinderGeometry(2.5, 6.8, 1, 8);
  const relayGeo = new THREE.BoxGeometry(28, 3.2, 28);
  disposables.push(spireMat, panelMat, dishGeo, spireBodyGeo, relayGeo);

  const spireMats: THREE.Matrix4[] = [];
  const dishMats: THREE.Matrix4[] = [];
  const relayMats: THREE.Matrix4[] = [];
  const rand = makeRng(9090);
  const centerX = 280;
  const centerZ = 0;

  for (let i = 0; i < 42; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = 110 + Math.pow(rand(), 0.75) * 760;
    const x = centerX + Math.cos(ang) * rad;
    const z = centerZ + Math.sin(ang) * rad;
    if (spline.getMinDistanceXZToTrack(x, z).dist < 62) continue;

    const h = 110 + rand() * 210;
    spireMats.push(new THREE.Matrix4().compose(new THREE.Vector3(x, -60 + h * 0.5, z), new THREE.Quaternion(), new THREE.Vector3(1.4, h, 1.4)));
    dishMats.push(new THREE.Matrix4().compose(new THREE.Vector3(x, -60 + h + 4, z), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)));
    if (rand() < 0.45) {
      relayMats.push(new THREE.Matrix4().compose(new THREE.Vector3(x, -60 + h * 0.65, z), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)));
    }
  }

  const addInstanced = (geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[]) => {
    if (list.length === 0) return;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    for (let i = 0; i < list.length; i++) im.setMatrixAt(i, list[i]);
    im.instanceMatrix.needsUpdate = true;
    group.add(im);
  };
  addInstanced(spireBodyGeo, spireMat, spireMats);
  addInstanced(dishGeo, panelMat, dishMats);
  addInstanced(relayGeo, spireMat, relayMats);

  const { mesh: trafficMesh, update: updateTraffic } = buildTraffic(36, centerX, centerZ, rand, ['#56f0d8', '#bae6fd', '#a78bfa']);
  disposables.push(trafficMesh.geometry, trafficMesh.material as THREE.Material);
  group.add(trafficMesh);

  return {
    group,
    update(dt, elapsedSec) {
      skyMat.uniforms.uTime.value = elapsedSec;
      ringA.rotation.z += dt * 0.015;
      ringB.rotation.z -= dt * 0.022;
      updateTraffic(dt, elapsedSec);
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}

function buildTraffic(
  count: number,
  centerX: number,
  centerZ: number,
  rand: () => number,
  paletteHex: string[]
) {
  const geo = new THREE.BoxGeometry(0.65, 0.3, 9.5);
  const mat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  const agents: TrafficAgent[] = [];
  const palette = paletteHex.map((h) => new THREE.Color(h));

  for (let i = 0; i < count; i++) {
    agents.push({
      angle: rand() * Math.PI * 2,
      radius: 280 + rand() * 520,
      y: 44 + rand() * 145,
      speed: 0.06 + rand() * 0.11,
      dir: rand() < 0.5 ? 1 : -1,
      scale: 0.75 + rand() * 0.8,
    });
    mesh.setColorAt(i, palette[i % palette.length]);
  }
  mesh.instanceColor!.needsUpdate = true;

  const tmpMat = new THREE.Matrix4();
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3();
  const yAxis = new THREE.Vector3(0, 1, 0);

  return {
    mesh,
    agents,
    update(dt: number, elapsedSec: number) {
      for (let i = 0; i < count; i++) {
        const a = agents[i];
        a.angle += a.speed * a.dir * dt;
        const x = centerX + Math.cos(a.angle) * a.radius;
        const z = centerZ + Math.sin(a.angle) * a.radius;
        tmpPos.set(x, a.y + Math.sin(elapsedSec * 0.6 + i) * 1.8, z);
        tmpQuat.setFromAxisAngle(yAxis, -a.angle);
        tmpScale.set(a.scale, a.scale, a.scale * 1.2);
        tmpMat.compose(tmpPos, tmpQuat, tmpScale);
        mesh.setMatrixAt(i, tmpMat);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
