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

export function buildCyberCity(spline: TrackSpline, maxAnisotropy = 16): CyberCity {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const def = spline.def;

  // === Refined Twilight Architectural Sky Dome (crisp dusk gradient, no neon wash!) ===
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
        // Subtle crisp crescent/moon highlight far in the dusk sky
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

  // === Restrained Dark Architectural Ground Plaza / Bay Surface ===
  const floorGeo = new THREE.PlaneGeometry(3600, 3600);
  floorGeo.rotateX(-Math.PI / 2);
  const floorMat = new THREE.MeshStandardMaterial({
    color: '#0b1019',
    roughness: 0.62,
    metalness: 0.35,
  });
  disposables.push(floorGeo, floorMat);
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.position.set(220, -45, 0);
  group.add(floorMesh);

  // Very subtle architectural road-grid blocks on city floor
  const blockGrid = new THREE.GridHelper(2400, 60, '#1c2a40', '#121a29');
  blockGrid.position.set(220, -44.8, 0);
  group.add(blockGrid);

  // === Multi-Tier Architectural Mega-Skyscrapers (STRICTLY zero bloom blur!) ===
  const bldgMats: THREE.MeshStandardMaterial[] = [];
  const towerMatrices: THREE.Matrix4[][] = [[], [], []];
  const podiumMatrices: THREE.Matrix4[] = [];
  const crownMatrices: THREE.Matrix4[] = [];
  const spireMatrices: THREE.Matrix4[] = [];
  const beaconMatrices: THREE.Matrix4[] = [];

  for (let v = 0; v < 3; v++) {
    const tex = createBuildingTexture(v as 0 | 1 | 2, maxAnisotropy);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color('#dfe8f5'),
      // Subdued emissiveIntensity strictly below UnrealBloom threshold (0.92) -> RAZOR SHARP!
      emissiveIntensity: 0.32,
      roughness: 0.32,
      metalness: 0.55,
    });
    disposables.push(tex, mat);
    bldgMats.push(mat);
  }

  const podiumMat = new THREE.MeshStandardMaterial({
    color: '#131a26',
    roughness: 0.62,
    metalness: 0.4,
  });
  const crownSteelMat = new THREE.MeshStandardMaterial({
    color: '#283344',
    roughness: 0.35,
    metalness: 0.85,
  });
  const aviationBeaconMat = new THREE.MeshBasicMaterial({
    color: '#ff4848',
  });
  disposables.push(podiumMat, crownSteelMat, aviationBeaconMat);

  let seed = def.id === 'neo-tokyo-skyway' ? 1337 : 4242;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const centerX = 240;
  const centerZ = 0;
  let placed = 0;
  let attempts = 0;

  while (placed < 290 && attempts < 2600) {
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

    // 1) Wider structural podium base
    const podiumH = 18 + rand() * 20;
    const pm = new THREE.Matrix4().compose(
      new THREE.Vector3(x, -45 + podiumH * 0.5, z),
      quat,
      new THREE.Vector3(w * 1.18, podiumH, d * 1.18)
    );
    podiumMatrices.push(pm);

    // 2) Main glass curtain-wall tower shaft
    const tm = new THREE.Matrix4().compose(
      new THREE.Vector3(x, -45 + h * 0.5, z),
      quat,
      new THREE.Vector3(w, h, d)
    );
    towerMatrices[Math.floor(rand() * 3)].push(tm);

    // 3) Recessed upper mechanical penthouse setback
    const crownH = 8 + rand() * 18;
    const cm = new THREE.Matrix4().compose(
      new THREE.Vector3(x, -45 + h + crownH * 0.5, z),
      quat,
      new THREE.Vector3(w * 0.68, crownH, d * 0.68)
    );
    crownMatrices.push(cm);

    // 4) Optional metallic rooftop antenna spire + subtle red aviation warning light
    if (rand() < 0.52) {
      const spireH = 12 + rand() * 26;
      const sm = new THREE.Matrix4().compose(
        new THREE.Vector3(x, -45 + h + crownH + spireH * 0.5, z),
        quat,
        new THREE.Vector3(0.9, spireH, 0.9)
      );
      spireMatrices.push(sm);

      const bm = new THREE.Matrix4().compose(
        new THREE.Vector3(x, -45 + h + crownH + spireH + 0.8, z),
        quat,
        new THREE.Vector3(1.1, 1.1, 1.1)
      );
      beaconMatrices.push(bm);
    }

    placed += 1;
  }

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const spireGeo = new THREE.CylinderGeometry(0.18, 0.65, 1, 6);
  const beaconGeo = new THREE.SphereGeometry(0.65, 8, 6);
  disposables.push(boxGeo, spireGeo, beaconGeo);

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

  // === Subtle Distant Aerial Traffic Lights (warm white / soft crimson) ===
  const trafficCount = 48;
  const trafficGeo = new THREE.BoxGeometry(0.65, 0.3, 9.5);
  const trafficMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  disposables.push(trafficGeo, trafficMat);
  const trafficMesh = new THREE.InstancedMesh(trafficGeo, trafficMat, trafficCount);
  const trafficAgents: TrafficAgent[] = [];
  const tColorPalette = [
    new THREE.Color('#dbeafe'),
    new THREE.Color('#f8d5a8'),
    new THREE.Color('#f87171'),
  ];
  for (let i = 0; i < trafficCount; i++) {
    const color = tColorPalette[i % tColorPalette.length];
    trafficAgents.push({
      angle: rand() * Math.PI * 2,
      radius: 280 + rand() * 520,
      y: 42 + rand() * 145,
      speed: 0.06 + rand() * 0.11,
      dir: rand() < 0.5 ? 1 : -1,
      scale: 0.75 + rand() * 0.8,
    });
    trafficMesh.setColorAt(i, color);
  }
  trafficMesh.instanceColor!.needsUpdate = true;
  group.add(trafficMesh);

  const tmpMat = new THREE.Matrix4();
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3();
  const yAxis = new THREE.Vector3(0, 1, 0);

  return {
    group,
    update(dt: number, elapsedSec: number) {
      for (let i = 0; i < trafficCount; i++) {
        const a = trafficAgents[i];
        a.angle += a.speed * a.dir * dt;
        const x = centerX + Math.cos(a.angle) * a.radius;
        const z = centerZ + Math.sin(a.angle) * a.radius;
        tmpPos.set(x, a.y + Math.sin(elapsedSec * 0.6 + i) * 1.8, z);
        tmpQuat.setFromAxisAngle(yAxis, -a.angle);
        tmpScale.set(a.scale, a.scale, a.scale * 1.2);
        tmpMat.compose(tmpPos, tmpQuat, tmpScale);
        trafficMesh.setMatrixAt(i, tmpMat);
      }
      trafficMesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
