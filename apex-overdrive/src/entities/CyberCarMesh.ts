import * as THREE from 'three';
import { CarSpec, VehicleState } from '../types/game';
import { TrackSpline } from '../track/TrackSpline';

interface WheelPod {
  steerPivot: THREE.Group;
  morphPivot: THREE.Group;
  spinGroup: THREE.Group;
  hoverCone: THREE.Mesh;
  hoverRingMat: THREE.MeshBasicMaterial;
  rotorMat: THREE.MeshStandardMaterial;
  wishboneUpper: THREE.Mesh;
  wishboneLower: THREE.Mesh;
  caliper: THREE.Mesh;
  isFront: boolean;
}

/**
 * Helper: extruded side-profile geometry where Shape (x, y) maps directly
 * to car local (z, y), symmetric across width X (-Z forward, +Z rear).
 */
function extrudeSideProfile(
  shape: THREE.Shape,
  width: number,
  bevelThickness = 0.06,
  bevelSize = 0.05,
  bevelSegments = 2
): THREE.BufferGeometry {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelThickness,
    bevelSize,
    bevelSegments,
    curveSegments: 10,
  });
  geo.translate(0, 0, -width * 0.5);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

export class CyberCarMesh {
  readonly root = new THREE.Group();
  readonly bodyGroup = new THREE.Group();
  readonly carSpec: CarSpec;

  private readonly wheelPods: WheelPod[] = [];
  private readonly wingLeft: THREE.Group;
  private readonly wingRight: THREE.Group;
  private readonly exhaustLeft: THREE.Mesh;
  private readonly exhaustRight: THREE.Mesh;
  private readonly exhaustMat: THREE.MeshBasicMaterial;
  private readonly brakeLightMat: THREE.MeshStandardMaterial;
  private readonly neonTrimMat: THREE.MeshStandardMaterial;
  private readonly reactorMat: THREE.MeshStandardMaterial;
  private readonly underglowMat: THREE.MeshBasicMaterial;
  private readonly hoverConeMat: THREE.MeshBasicMaterial;
  private readonly disposables: Array<{ dispose: () => void }> = [];

  private readonly basisMat = new THREE.Matrix4();
  private readonly carForward = new THREE.Vector3();
  private readonly carRight = new THREE.Vector3();
  private readonly negForward = new THREE.Vector3();
  private readonly tempQuat = new THREE.Quaternion();
  private readonly localEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly extraQuat = new THREE.Quaternion();

  constructor(carSpec: CarSpec, envMap?: THREE.Texture | null) {
    this.carSpec = carSpec;
    this.root.add(this.bodyGroup);

    const bodyMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(carSpec.bodyColor),
      roughness: 0.22,
      metalness: 0.84,
      envMap: envMap ?? null,
      envMapIntensity: 0.85,
    });
    const darkCarbonMat = new THREE.MeshStandardMaterial({
      color: '#111622',
      roughness: 0.42,
      metalness: 0.68,
    });
    const brushedTitaniumMat = new THREE.MeshStandardMaterial({
      color: '#526076',
      roughness: 0.28,
      metalness: 0.9,
      envMap: envMap ?? null,
      envMapIntensity: 0.78,
    });
    const canopyMat = new THREE.MeshStandardMaterial({
      color: '#0b1424',
      roughness: 0.2,
      metalness: 0.82,
      envMap: envMap ?? null,
      envMapIntensity: 0.65,
      transparent: true,
      opacity: 0.86,
      emissive: new THREE.Color(carSpec.primaryColor),
      emissiveIntensity: 0.04,
    });
    this.neonTrimMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(carSpec.primaryColor),
      emissive: new THREE.Color(carSpec.primaryColor),
      emissiveIntensity: 1.75,
      roughness: 0.2,
      metalness: 0.2,
    });
    this.reactorMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(carSpec.primaryColor),
      emissive: new THREE.Color(carSpec.primaryColor),
      emissiveIntensity: 1.45,
      roughness: 0.2,
      metalness: 0.4,
    });
    const accentTrimMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(carSpec.accentColor),
      emissive: new THREE.Color(carSpec.accentColor),
      emissiveIntensity: 1.65,
      roughness: 0.25,
    });
    this.brakeLightMat = new THREE.MeshStandardMaterial({
      color: '#ff2855',
      emissive: '#ff1e4d',
      emissiveIntensity: 1.85,
      roughness: 0.2,
    });
    const caliperMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(carSpec.accentColor),
      roughness: 0.32,
      metalness: 0.55,
    });
    this.exhaustMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(carSpec.primaryColor),
      transparent: true,
      opacity: 0.86,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const glowCanvas = document.createElement('canvas');
    glowCanvas.width = 128;
    glowCanvas.height = 256;
    const gCtx = glowCanvas.getContext('2d')!;
    const rg = gCtx.createRadialGradient(64, 128, 8, 64, 128, 120);
    rg.addColorStop(0, 'rgba(255,255,255,0.72)');
    rg.addColorStop(0.45, 'rgba(255,255,255,0.2)');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    gCtx.fillStyle = rg;
    gCtx.fillRect(0, 0, 128, 256);
    const glowTex = new THREE.CanvasTexture(glowCanvas);
    glowTex.needsUpdate = true;

    this.underglowMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(carSpec.primaryColor),
      map: glowTex,
      transparent: true,
      opacity: 0.3,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.hoverConeMat = new THREE.MeshBasicMaterial({
      color: '#4de6ff',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.disposables.push(
      bodyMat,
      darkCarbonMat,
      brushedTitaniumMat,
      canopyMat,
      this.neonTrimMat,
      this.reactorMat,
      accentTrimMat,
      this.brakeLightMat,
      caliperMat,
      this.exhaustMat,
      glowTex,
      this.underglowMat,
      this.hoverConeMat
    );

    const addPart = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      pos: [number, number, number] = [0, 0, 0],
      rot?: [number, number, number],
      parent: THREE.Object3D = this.bodyGroup
    ): THREE.Mesh => {
      this.disposables.push(geo);
      const m = new THREE.Mesh(geo, mat);
      m.position.set(pos[0], pos[1], pos[2]);
      if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
      parent.add(m);
      return m;
    };

    // === 1. Sculpted Central Monocoque Chassis ===
    const chassisShape = new THREE.Shape();
    chassisShape.moveTo(-2.48, 0.25);
    chassisShape.lineTo(-2.36, 0.42);
    chassisShape.quadraticCurveTo(-1.82, 0.64, -1.08, 0.72);
    chassisShape.lineTo(-0.35, 0.75);
    chassisShape.lineTo(1.25, 0.78);
    chassisShape.quadraticCurveTo(1.98, 0.8, 2.34, 0.74);
    chassisShape.lineTo(2.38, 0.56);
    chassisShape.lineTo(2.14, 0.28);
    chassisShape.lineTo(1.42, 0.22);
    chassisShape.lineTo(-1.75, 0.22);
    chassisShape.lineTo(-2.48, 0.25);
    addPart(extrudeSideProfile(chassisShape, 1.38, 0.08, 0.06, 2), bodyMat);

    // Lower carbon splitter & ground-effect floor
    const skirtShape = new THREE.Shape();
    skirtShape.moveTo(-2.54, 0.19);
    skirtShape.lineTo(-1.78, 0.19);
    skirtShape.lineTo(1.88, 0.19);
    skirtShape.lineTo(2.26, 0.25);
    skirtShape.lineTo(2.22, 0.3);
    skirtShape.lineTo(-2.48, 0.27);
    skirtShape.closePath();
    addPart(extrudeSideProfile(skirtShape, 1.96, 0.03, 0.02, 2), darkCarbonMat);

    // Recessed front intake grille & splitter trim blade
    addPart(new THREE.BoxGeometry(1.56, 0.16, 0.12), darkCarbonMat, [0, 0.32, -2.43]);
    addPart(new THREE.BoxGeometry(1.8, 0.024, 0.04), this.neonTrimMat, [0, 0.23, -2.55]);
    // Hood heat-extractor louver vents
    for (const vx of [-0.36, 0.36]) {
      addPart(new THREE.BoxGeometry(0.32, 0.03, 0.52), darkCarbonMat, [vx, 0.65, -1.55], [0.18, 0, 0]);
    }

    // === 2. Sculpted Flared Widebody Side Pods / Fender Haunches ===
    const haunchShape = new THREE.Shape();
    haunchShape.moveTo(-2.08, 0.32);
    haunchShape.quadraticCurveTo(-1.62, 0.85, -0.98, 0.78);
    haunchShape.quadraticCurveTo(-0.35, 0.64, 0.28, 0.66);
    haunchShape.quadraticCurveTo(0.85, 0.82, 1.48, 0.91);
    haunchShape.quadraticCurveTo(2.08, 0.88, 2.26, 0.64);
    haunchShape.lineTo(2.12, 0.34);
    haunchShape.lineTo(-1.95, 0.32);
    haunchShape.closePath();
    const haunchGeo = extrudeSideProfile(haunchShape, 0.34, 0.055, 0.05, 2);
    this.disposables.push(haunchGeo);

    for (const side of [-1, 1]) {
      const m = new THREE.Mesh(haunchGeo, bodyMat);
      m.position.set(side * 0.86, 0, 0);
      this.bodyGroup.add(m);
      // Carbon bargeboard & side intake duct
      addPart(new THREE.BoxGeometry(0.11, 0.26, 0.74), darkCarbonMat, [side * 1.0, 0.52, 0.36], [0.06, side * -0.1, 0]);
      addPart(new THREE.BoxGeometry(0.08, 0.14, 0.62), darkCarbonMat, [side * 1.02, 0.34, -0.78], [0, side * 0.08, 0]);
      // Crisp side skirt accent
      addPart(new THREE.BoxGeometry(0.028, 0.032, 1.78), this.neonTrimMat, [side * 1.02, 0.28, -0.05]);
      // L-shaped LED DRL headlight optics
      addPart(new THREE.BoxGeometry(0.46, 0.09, 0.14), darkCarbonMat, [side * 0.64, 0.52, -2.28], [0.16, side * 0.22, 0]);
      addPart(new THREE.BoxGeometry(0.4, 0.032, 0.05), accentTrimMat, [side * 0.64, 0.53, -2.35], [0.16, side * 0.22, 0]);
      addPart(new THREE.BoxGeometry(0.04, 0.085, 0.05), accentTrimMat, [side * 0.82, 0.5, -2.32], [0.16, side * 0.22, 0]);
      // Aero wing mirror blade
      addPart(new THREE.BoxGeometry(0.24, 0.042, 0.14), darkCarbonMat, [side * 0.9, 0.84, -0.58], [0, side * 0.24, side * 0.15]);
    }

    // === 3. Teardrop Cockpit Canopy + Visible Interior Details ===
    // Interior bucket seat headrest, steering yoke & dash HUD bar
    addPart(new THREE.BoxGeometry(0.84, 0.26, 0.95), darkCarbonMat, [0, 0.62, -0.18]);
    addPart(new THREE.BoxGeometry(0.32, 0.26, 0.12), darkCarbonMat, [0, 0.92, 0.22], [-0.22, 0, 0]);
    addPart(new THREE.BoxGeometry(0.28, 0.06, 0.04), brushedTitaniumMat, [0, 0.83, -0.45]);
    addPart(new THREE.BoxGeometry(0.62, 0.028, 0.04), this.neonTrimMat, [0, 0.87, -0.56]);

    const canopyShape = new THREE.Shape();
    canopyShape.moveTo(-1.12, 0.72);
    canopyShape.quadraticCurveTo(-0.58, 1.16, 0.06, 1.15);
    canopyShape.quadraticCurveTo(0.86, 1.1, 1.56, 0.78);
    canopyShape.lineTo(-1.12, 0.72);
    addPart(extrudeSideProfile(canopyShape, 1.08, 0.065, 0.045, 2), canopyMat);

    // Subtle dark structural canopy roof halo
    addPart(new THREE.BoxGeometry(0.76, 0.04, 0.92), darkCarbonMat, [0, 1.15, 0.14]);

    // === 4. Engine Bay, Louvers, Venturi Diffuser & Tail ===
    addPart(new THREE.BoxGeometry(0.62, 0.05, 0.78), this.reactorMat, [0, 0.79, 1.38], [-0.14, 0, 0]);
    for (let i = 0; i < 4; i++) {
      addPart(new THREE.BoxGeometry(0.86, 0.03, 0.14), darkCarbonMat, [0, 0.86 - i * 0.032, 1.12 + i * 0.21], [-0.36, 0, 0]);
    }
    for (const dx of [-0.68, -0.34, 0, 0.34, 0.68]) {
      addPart(new THREE.BoxGeometry(0.038, 0.25, 0.42), darkCarbonMat, [dx, 0.31, 2.22], [0.18, 0, 0]);
    }
    addPart(new THREE.BoxGeometry(1.94, 0.16, 0.24), brushedTitaniumMat, [0, 0.56, 2.28]);

    // === 5. Distinct Signature Aero Kit per Hypercar ID ===
    this.wingLeft = new THREE.Group();
    this.wingLeft.position.set(-0.56, 1.06, 2.04);
    this.bodyGroup.add(this.wingLeft);
    this.wingRight = new THREE.Group();
    this.wingRight.position.set(0.56, 1.06, 2.04);
    this.bodyGroup.add(this.wingRight);

    const wingBladeShape = new THREE.Shape();
    wingBladeShape.moveTo(-0.22, 0.02);
    wingBladeShape.quadraticCurveTo(0.02, 0.075, 0.24, 0.055);
    wingBladeShape.lineTo(0.24, 0.015);
    wingBladeShape.quadraticCurveTo(0.0, -0.01, -0.22, 0.02);
    const wingBladeGeo = extrudeSideProfile(wingBladeShape, 0.92, 0.01, 0.01, 2);
    this.disposables.push(wingBladeGeo);

    const exhaustGeo = new THREE.ConeGeometry(0.2, 1.85, 12, 1, true);
    exhaustGeo.translate(0, -0.925, 0);
    exhaustGeo.rotateX(-Math.PI / 2);
    this.disposables.push(exhaustGeo);

    if (carSpec.id === 'crimson') {
      // CRIMSON APEX: GT3 front dive-plane canards + wide swan-neck mega wing + quad exhausts + triple tail blades
      for (const side of [-1, 1]) {
        addPart(new THREE.BoxGeometry(0.32, 0.028, 0.28), darkCarbonMat, [side * 1.04, 0.44, -2.06], [0.22, side * -0.18, side * -0.28]);
        addPart(new THREE.BoxGeometry(0.3, 0.024, 0.22), darkCarbonMat, [side * 1.02, 0.62, -1.98], [0.24, side * -0.16, side * -0.25]);
      }
      // Triple-bar crimson rear blade taillights
      addPart(new THREE.BoxGeometry(1.9, 0.04, 0.06), this.brakeLightMat, [0, 0.77, 2.38]);
      addPart(new THREE.BoxGeometry(1.64, 0.032, 0.06), this.brakeLightMat, [0, 0.69, 2.38]);
      addPart(new THREE.BoxGeometry(1.24, 0.026, 0.06), this.brakeLightMat, [0, 0.62, 2.38]);

      // Wide GT3 swan-neck mega wing & tall endplates (welded flush to chassis & blade)
      for (const [wg, side] of [[this.wingLeft, -1], [this.wingRight, 1]] as const) {
        addPart(new THREE.BoxGeometry(0.065, 0.52, 0.28), brushedTitaniumMat, [side * 0.12, -0.14, -0.02], [0.16, 0, side * -0.16], wg);
        const blade = new THREE.Mesh(wingBladeGeo, bodyMat);
        blade.scale.set(0.95, 1.0, 1.12);
        blade.position.set(side * 0.24, 0.1, 0.06);
        wg.add(blade);
        addPart(new THREE.BoxGeometry(0.88, 0.024, 0.03), this.neonTrimMat, [side * 0.24, 0.15, 0.31], undefined, wg);
        addPart(new THREE.BoxGeometry(0.04, 0.42, 0.58), darkCarbonMat, [side * 0.68, 0.12, 0.06], [0.08, 0, 0], wg);
      }

      // Quad circular titanium exhaust tips
      const roundNozGeo = new THREE.CylinderGeometry(0.095, 0.115, 0.24, 12);
      roundNozGeo.rotateX(Math.PI / 2);
      this.disposables.push(roundNozGeo);
      for (const nx of [-0.56, -0.32, 0.32, 0.56]) {
        const noz = new THREE.Mesh(roundNozGeo, brushedTitaniumMat);
        noz.position.set(nx, 0.52, 2.34);
        this.bodyGroup.add(noz);
      }
      this.exhaustLeft = new THREE.Mesh(exhaustGeo, this.exhaustMat);
      this.exhaustLeft.position.set(-0.44, 0.52, 2.4);
      this.exhaustRight = new THREE.Mesh(exhaustGeo, this.exhaustMat);
      this.exhaustRight.position.set(0.44, 0.52, 2.4);
      this.bodyGroup.add(this.exhaustLeft, this.exhaustRight);
    } else if (carSpec.id === 'aether') {
      // AETHER PULSE: sleek fairing shrouds + twin vertical aero tail-fins + central ring turbine
      for (const side of [-1, 1]) {
        // Cantilevered twin vertical tail fins
        const tailFinShape = new THREE.Shape();
        tailFinShape.moveTo(0.85, 0.86);
        tailFinShape.quadraticCurveTo(1.55, 1.32, 2.28, 1.24);
        tailFinShape.lineTo(2.16, 0.78);
        tailFinShape.closePath();
        addPart(extrudeSideProfile(tailFinShape, 0.055, 0.015, 0.01, 2), bodyMat, [side * 0.62, 0, 0]);
        addPart(new THREE.BoxGeometry(0.025, 0.03, 0.78), this.neonTrimMat, [side * 0.62, 1.25, 1.88], [-0.08, 0, 0]);
        // Sculpted aero wheel fairing bridge
        addPart(new THREE.BoxGeometry(0.16, 0.07, 1.05), bodyMat, [side * 1.08, 0.82, 1.28], [-0.04, 0, side * 0.14]);
      }
      // Curved split floating wing
      for (const [wg, side] of [[this.wingLeft, -1], [this.wingRight, 1]] as const) {
        addPart(new THREE.BoxGeometry(0.05, 0.28, 0.2), brushedTitaniumMat, [side * 0.1, -0.1, 0], [0.22, 0, 0], wg);
        const blade = new THREE.Mesh(wingBladeGeo, bodyMat);
        blade.position.set(side * 0.22, 0.04, 0.06);
        blade.rotation.z = side * 0.16;
        wg.add(blade);
        addPart(new THREE.BoxGeometry(0.88, 0.022, 0.03), this.neonTrimMat, [side * 0.22, 0.09, 0.28], undefined, wg);
      }
      // Tail LED bar
      addPart(new THREE.BoxGeometry(1.9, 0.042, 0.06), this.brakeLightMat, [0, 0.73, 2.38]);
      // Central ring-turbine plasma thruster
      const ringGeo = new THREE.TorusGeometry(0.32, 0.055, 10, 20);
      this.disposables.push(ringGeo);
      const turbineRing = new THREE.Mesh(ringGeo, brushedTitaniumMat);
      turbineRing.position.set(0, 0.54, 2.36);
      const innerCore = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.03, 8, 16), this.reactorMat);
      innerCore.position.set(0, 0.54, 2.41);
      this.bodyGroup.add(turbineRing, innerCore);
      this.exhaustLeft = new THREE.Mesh(exhaustGeo, this.exhaustMat);
      this.exhaustLeft.position.set(-0.08, 0.54, 2.4);
      this.exhaustRight = new THREE.Mesh(exhaustGeo, this.exhaustMat);
      this.exhaustRight.position.set(0.08, 0.54, 2.4);
      this.bodyGroup.add(this.exhaustLeft, this.exhaustRight);
    } else {
      // SPECTRE: signature LMP1 shark-fin + dihedral split active wing + twin hexagonal nozzles
      const finShape = new THREE.Shape();
      finShape.moveTo(0.18, 1.08);
      finShape.quadraticCurveTo(0.95, 1.15, 1.92, 0.84);
      finShape.lineTo(1.88, 0.76);
      finShape.lineTo(0.18, 0.96);
      finShape.closePath();
      addPart(extrudeSideProfile(finShape, 0.085, 0.015, 0.01, 2), darkCarbonMat);
      addPart(new THREE.BoxGeometry(0.024, 0.03, 1.16), this.neonTrimMat, [0, 1.04, 1.12], [-0.21, 0, 0]);

      addPart(new THREE.BoxGeometry(1.88, 0.048, 0.06), this.brakeLightMat, [0, 0.74, 2.38]);
      addPart(new THREE.BoxGeometry(0.64, 0.036, 0.06), this.brakeLightMat, [-0.64, 0.66, 2.38]);
      addPart(new THREE.BoxGeometry(0.64, 0.036, 0.06), this.brakeLightMat, [0.64, 0.66, 2.38]);

      for (const [wg, side] of [[this.wingLeft, -1], [this.wingRight, 1]] as const) {
        addPart(new THREE.BoxGeometry(0.055, 0.34, 0.26), brushedTitaniumMat, [side * 0.06, -0.15, -0.04], [0.28, 0, 0], wg);
        const blade = new THREE.Mesh(wingBladeGeo, bodyMat);
        blade.position.set(side * 0.22, 0.04, 0.06);
        blade.rotation.z = side * 0.04;
        wg.add(blade);
        addPart(new THREE.BoxGeometry(0.9, 0.02, 0.03), this.neonTrimMat, [side * 0.22, 0.085, 0.29], undefined, wg);
        addPart(new THREE.BoxGeometry(0.035, 0.24, 0.5), darkCarbonMat, [side * 0.68, 0.06, 0.08], [0.1, 0, 0], wg);
      }

      const hexNozzleGeo = new THREE.CylinderGeometry(0.17, 0.21, 0.26, 6);
      hexNozzleGeo.rotateX(Math.PI / 2);
      const innerRingGeo = new THREE.TorusGeometry(0.13, 0.02, 8, 6);
      this.disposables.push(hexNozzleGeo, innerRingGeo);
      for (const nx of [-0.44, 0.44]) {
        const noz = new THREE.Mesh(hexNozzleGeo, brushedTitaniumMat);
        noz.position.set(nx, 0.52, 2.33);
        this.bodyGroup.add(noz);
        const inner = new THREE.Mesh(innerRingGeo, this.reactorMat);
        inner.position.set(nx, 0.52, 2.45);
        this.bodyGroup.add(inner);
      }
      this.exhaustLeft = new THREE.Mesh(exhaustGeo, this.exhaustMat);
      this.exhaustLeft.position.set(-0.44, 0.52, 2.38);
      this.exhaustRight = new THREE.Mesh(exhaustGeo, this.exhaustMat);
      this.exhaustRight.position.set(0.44, 0.52, 2.38);
      this.bodyGroup.add(this.exhaustLeft, this.exhaustRight);
    }

    // Soft radial underglow decal
    const glowGeo = new THREE.PlaneGeometry(2.5, 5.1);
    glowGeo.rotateX(-Math.PI / 2);
    this.disposables.push(glowGeo);
    const underglow = new THREE.Mesh(glowGeo, this.underglowMat);
    underglow.position.y = 0.06;
    this.bodyGroup.add(underglow);

    // === 6. Upgraded 4 Transforming Wheel Pods (Wishbone Arms + Thermal Glow Rotors) ===
    const tireProfile = [
      new THREE.Vector2(0.24, -0.16),
      new THREE.Vector2(0.35, -0.165),
      new THREE.Vector2(0.4, -0.12),
      new THREE.Vector2(0.41, 0),
      new THREE.Vector2(0.4, 0.12),
      new THREE.Vector2(0.35, 0.165),
      new THREE.Vector2(0.24, 0.16),
    ];
    const tireGeo = new THREE.LatheGeometry(tireProfile, 18);
    tireGeo.rotateZ(Math.PI / 2);
    const rimLipGeo = new THREE.TorusGeometry(0.275, 0.024, 8, 16);
    rimLipGeo.rotateY(Math.PI / 2);
    const hubGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.34, 10);
    hubGeo.rotateZ(Math.PI / 2);
    const spokeGeo = new THREE.BoxGeometry(0.06, 0.24, 0.055);
    const rotorGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.04, 12);
    rotorGeo.rotateZ(Math.PI / 2);
    const caliperGeo = new THREE.BoxGeometry(0.09, 0.14, 0.085);
    const statorGeo = new THREE.TorusGeometry(0.34, 0.028, 8, 16);
    statorGeo.rotateY(Math.PI / 2);
    const armGeo = new THREE.BoxGeometry(0.46, 0.036, 0.055);
    const hoverConeGeo = new THREE.ConeGeometry(0.38, 0.68, 12, 1, true);
    this.disposables.push(tireGeo, rimLipGeo, hubGeo, spokeGeo, rotorGeo, caliperGeo, statorGeo, armGeo, hoverConeGeo);

    const podCoords: Array<{ x: number; y: number; z: number; isFront: boolean }> = [
      { x: -1.04, y: 0.4, z: -1.36, isFront: true },
      { x: 1.04, y: 0.4, z: -1.36, isFront: true },
      { x: -1.09, y: 0.42, z: 1.32, isFront: false },
      { x: 1.09, y: 0.42, z: 1.32, isFront: false },
    ];

    for (const pc of podCoords) {
      const outerSign = pc.x > 0 ? 1 : -1;

      // Double-wishbone suspension arms connecting chassis to pod
      const wishboneUpper = new THREE.Mesh(armGeo, brushedTitaniumMat);
      wishboneUpper.position.set(outerSign * 0.82, pc.y + 0.1, pc.z);
      const wishboneLower = new THREE.Mesh(armGeo, brushedTitaniumMat);
      wishboneLower.position.set(outerSign * 0.82, pc.y - 0.1, pc.z);
      this.bodyGroup.add(wishboneUpper, wishboneLower);

      const steerPivot = new THREE.Group();
      steerPivot.position.set(pc.x, pc.y, pc.z);
      this.bodyGroup.add(steerPivot);

      const morphPivot = new THREE.Group();
      steerPivot.add(morphPivot);

      const spinGroup = new THREE.Group();
      morphPivot.add(spinGroup);

      spinGroup.add(new THREE.Mesh(tireGeo, darkCarbonMat));

      const rotorMat = new THREE.MeshStandardMaterial({
        color: '#6b778a',
        roughness: 0.3,
        metalness: 0.85,
        emissive: new THREE.Color('#ff4400'),
        emissiveIntensity: 0,
      });
      this.disposables.push(rotorMat);
      const rotor = new THREE.Mesh(rotorGeo, rotorMat);
      rotor.position.x = outerSign * 0.02;
      spinGroup.add(rotor);

      const caliper = new THREE.Mesh(caliperGeo, caliperMat);
      caliper.position.set(outerSign * 0.06, 0.14, 0.14);
      morphPivot.add(caliper);

      const hoverRingMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(carSpec.primaryColor),
      });
      this.disposables.push(hoverRingMat);

      const rimLip = new THREE.Mesh(rimLipGeo, brushedTitaniumMat);
      rimLip.position.x = outerSign * 0.13;
      spinGroup.add(rimLip);

      const stator = new THREE.Mesh(statorGeo, hoverRingMat);
      stator.position.x = outerSign * 0.06;
      spinGroup.add(stator);

      spinGroup.add(new THREE.Mesh(hubGeo, brushedTitaniumMat));

      for (let s = 0; s < 5; s++) {
        const ang = (s / 5) * Math.PI * 2;
        const spoke = new THREE.Mesh(spokeGeo, brushedTitaniumMat);
        spoke.position.set(outerSign * 0.11, Math.cos(ang) * 0.14, Math.sin(ang) * 0.14);
        spoke.rotation.x = -ang;
        spoke.rotation.y = outerSign * 0.22;
        spinGroup.add(spoke);
      }

      const hoverCone = new THREE.Mesh(hoverConeGeo, this.hoverConeMat);
      hoverCone.position.set(0, -0.34, 0);
      steerPivot.add(hoverCone);

      this.wheelPods.push({
        steerPivot,
        morphPivot,
        spinGroup,
        hoverCone,
        hoverRingMat,
        rotorMat,
        wishboneUpper,
        wishboneLower,
        caliper,
        isFront: pc.isFront,
      });
    }
  }

  updateFromState(state: VehicleState, track: TrackSpline, elapsedSec: number): void {
    const frame = track.sampleAt(state.s);

    this.root.position
      .copy(frame.position)
      .addScaledVector(frame.right, state.d)
      .addScaledVector(frame.up, state.h);

    const cosH = Math.cos(state.heading);
    const sinH = Math.sin(state.heading);
    this.carForward
      .copy(frame.tangent)
      .multiplyScalar(cosH)
      .addScaledVector(frame.right, sinH)
      .normalize();
    this.carRight
      .copy(frame.right)
      .multiplyScalar(cosH)
      .addScaledVector(frame.tangent, -sinH)
      .normalize();
    this.negForward.copy(this.carForward).negate();

    this.basisMat.makeBasis(this.carRight, frame.up, this.negForward);
    this.tempQuat.setFromRotationMatrix(this.basisMat);
    this.root.quaternion.copy(this.tempQuat);

    this.localEuler.set(state.visualPitch, state.visualYaw, state.visualRoll, 'YXZ');
    this.extraQuat.setFromEuler(this.localEuler);
    this.bodyGroup.quaternion.copy(this.extraQuat);

    // Subtle visual fade/pullback for eliminated cars in Elimination mode
    this.bodyGroup.scale.setScalar(state.eliminated ? 0.86 : 1.0);

    this.applyVisualEffects(
      state.morphFactor,
      state.wheelSpin,
      state.steerVisual,
      state.isBoosting,
      state.isOverdrive,
      state.miniTurboTimer > 0 || state.boostPadTimer > 0,
      state.vs,
      elapsedSec,
      state.brakingIntensity
    );
  }

  updateShowcase(elapsedSec: number, morphPreview: number, revBoost = 0): void {
    this.root.position.set(0, 0.2 + morphPreview * 0.45 + Math.sin(elapsedSec * 2.4) * 0.035, 0);
    this.root.rotation.set(0, elapsedSec * 0.22, 0);
    this.bodyGroup.quaternion.identity();
    this.bodyGroup.scale.setScalar(1.0);
    this.applyVisualEffects(
      morphPreview,
      elapsedSec * (5 + revBoost * 18) * (1 - morphPreview),
      Math.sin(elapsedSec * 0.9) * 0.14,
      revBoost > 0.35,
      false,
      revBoost > 0.1,
      40 + revBoost * 70,
      elapsedSec,
      0
    );
  }

  private applyVisualEffects(
    morph: number,
    wheelSpin: number,
    steer: number,
    isBoosting: boolean,
    isOverdrive: boolean,
    isPadOrMiniTurbo: boolean,
    speed: number,
    elapsedSec: number,
    brakingIntensity: number
  ): void {
    const colorPrimary = new THREE.Color(this.carSpec.primaryColor);
    const maglevGlow = new THREE.Color('#a46eff');
    const podColor = colorPrimary.clone().lerp(maglevGlow, morph * 0.72);
    const isBraking = brakingIntensity > 0.2;

    for (let i = 0; i < this.wheelPods.length; i++) {
      const pod = this.wheelPods[i];
      const sideSign = i % 2 === 0 ? 1 : -1;
      const outSign = i % 2 === 0 ? -1 : 1;

      pod.morphPivot.rotation.z = morph * (Math.PI * 0.5) * sideSign;
      const baseX = outSign * (pod.isFront ? 1.04 : 1.09);
      pod.steerPivot.position.x = baseX + outSign * morph * 0.24;
      pod.steerPivot.position.y = (pod.isFront ? 0.4 : 0.42) + morph * 0.08;
      pod.caliper.visible = morph < 0.55;

      // Articulate double-wishbone arms extending outward during maglev transformation
      pod.wishboneUpper.position.x = outSign * (0.82 + morph * 0.12);
      pod.wishboneUpper.rotation.z = outSign * morph * 0.26;
      pod.wishboneLower.position.x = outSign * (0.82 + morph * 0.12);
      pod.wishboneLower.rotation.z = outSign * morph * 0.12;

      // Brake disc thermal glow when braking hard!
      pod.rotorMat.emissiveIntensity = brakingIntensity * 1.9;

      if (pod.isFront) {
        pod.steerPivot.rotation.y = -steer * 0.34 * (1 - morph * 0.65);
      }
      pod.spinGroup.rotation.x = -wheelSpin;
      pod.hoverRingMat.color.copy(podColor);

      const coneFlicker = 0.86 + 0.16 * Math.sin(elapsedSec * 44 + i * 1.3);
      pod.hoverCone.visible = morph > 0.06;
      pod.hoverCone.scale.set(0.92 + morph * 0.2, (0.28 + morph * 0.95) * coneFlicker, 0.92 + morph * 0.2);
    }

    this.hoverConeMat.opacity = Math.max(0, (morph - 0.05) * 0.48);
    this.hoverConeMat.color.copy(isOverdrive ? new THREE.Color('#ff3d8d') : new THREE.Color('#4de6ff'));

    // Active dihedral split rear wing (tight controlled flare stays welded to chassis)
    const flare = morph * 0.11 + (isBoosting ? 0.06 : 0);
    this.wingLeft.position.x = -0.52 - flare;
    this.wingRight.position.x = 0.52 + flare;
    this.wingLeft.rotation.z = flare * 0.28;
    this.wingRight.rotation.z = -flare * 0.28;
    const brakeTilt = isBraking ? 0.34 : 0;
    this.wingLeft.rotation.x = brakeTilt;
    this.wingRight.rotation.x = brakeTilt;

    // Exhaust flames
    const flicker = 0.84 + 0.3 * Math.sin(elapsedSec * 52);
    const speedFactor = Math.min(Math.max(speed / 95, 0.1), 1.3);
    let flameScaleZ = (0.28 + speedFactor * 0.52) * flicker;
    let flameScaleXY = 0.6 + speedFactor * 0.22;
    if (isOverdrive) {
      flameScaleZ = 1.9 * flicker;
      flameScaleXY = 1.28;
      this.exhaustMat.color.set('#ff3d8d');
    } else if (isBoosting || isPadOrMiniTurbo) {
      flameScaleZ = 1.45 * flicker;
      flameScaleXY = 1.12;
      this.exhaustMat.color.set('#38f5d2');
    } else {
      this.exhaustMat.color.copy(podColor);
    }
    this.exhaustLeft.scale.set(flameScaleXY, flameScaleXY, flameScaleZ);
    this.exhaustRight.scale.set(flameScaleXY, flameScaleXY, flameScaleZ);

    this.brakeLightMat.emissiveIntensity = isBraking ? 2.6 : isBoosting ? 2.0 : 1.4;
    this.brakeLightMat.emissive.set(isBoosting && !isBraking ? '#38d9f5' : '#ff1e4d');
    this.underglowMat.color.copy(isOverdrive ? new THREE.Color('#ff3d8d') : podColor);
    this.underglowMat.opacity = 0.18 + morph * 0.22 + (isBoosting ? 0.14 : 0);
    this.neonTrimMat.emissive.copy(isOverdrive ? new THREE.Color('#ff3d8d') : colorPrimary);
    this.neonTrimMat.emissiveIntensity = isOverdrive ? 2.4 : isBoosting ? 2.1 : 1.65;
    this.reactorMat.emissive.copy(isOverdrive ? new THREE.Color('#ff3d8d') : colorPrimary);
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}
