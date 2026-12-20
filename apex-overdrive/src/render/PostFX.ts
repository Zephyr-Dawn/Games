import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { GraphicsQuality } from '../types/game';

const SpeedWarpShader = {
  uniforms: {
    tDiffuse: { value: null },
    uSpeedNorm: { value: 0.0 },
    uBoost: { value: 0.0 },
    uTime: { value: 0.0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uSpeedNorm;
    uniform float uBoost;
    uniform float uTime;
    varying vec2 vUv;

    float hash(float n) {
      return fract(sin(n) * 43758.5453123);
    }

    void main() {
      vec2 centered = vUv - 0.5;
      float dist = length(centered);

      // Zero chromatic aberration during cruise -> razor-sharp buildings & textures!
      float caStrength = uBoost * 0.0032 * pow(dist, 2.2);
      vec2 dir = dist > 0.0001 ? centered / dist : vec2(0.0);

      vec3 col;
      if (caStrength > 0.00005) {
        float r = texture2D(tDiffuse, vUv + dir * caStrength).r;
        float g = texture2D(tDiffuse, vUv).g;
        float b = texture2D(tDiffuse, vUv - dir * caStrength).b;
        col = vec3(r, g, b);
      } else {
        col = texture2D(tDiffuse, vUv).rgb;
      }

      // Subtle radial speed lines restricted strictly to outer frame periphery
      float linePower = clamp((uSpeedNorm - 0.65) * 0.55 + uBoost * 0.72, 0.0, 1.0);
      if (linePower > 0.02) {
        float angle = atan(centered.y, centered.x);
        float bucket = floor((angle + 3.1415926) * 28.0);
        float rnd = hash(bucket + floor(uTime * 18.0) * 13.7);
        float streak = smoothstep(0.86, 0.99, rnd) * smoothstep(0.38, 0.72, dist);
        vec3 lineCol = mix(vec3(0.35, 0.85, 1.0), vec3(1.0, 0.45, 0.75), uBoost);
        col += lineCol * streak * linePower * 0.28;
      }

      // Clean subtle vignette
      float vig = 1.0 - smoothstep(0.48, 0.96, dist) * (0.2 + uBoost * 0.12);
      col *= vig;

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export class PostFX {
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly warpPass: ShaderPass;
  private quality: GraphicsQuality = 'high';

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera
  ) {
    const size = new THREE.Vector2();
    renderer.getSize(size);

    this.composer = new EffectComposer(renderer);
    this.composer.setPixelRatio(Math.min(renderer.getPixelRatio(), 1.5));
    this.composer.addPass(new RenderPass(scene, camera));

    // Tight high-threshold bloom: only HDR emitters glow, buildings stay razor-sharp
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, size.x), Math.max(1, size.y)),
      0.28,
      0.24,
      0.92
    );
    this.composer.addPass(this.bloomPass);

    this.warpPass = new ShaderPass(SpeedWarpShader);
    this.composer.addPass(this.warpPass);

    this.composer.addPass(new OutputPass());
  }

  setQuality(quality: GraphicsQuality): void {
    this.quality = quality;
  }

  resize(width: number, height: number): void {
    this.composer.setPixelRatio(Math.min(this.renderer.getPixelRatio(), 1.5));
    this.composer.setSize(width, height);
    this.bloomPass.setSize(width, height);
  }

  render(speedNorm: number, boostAmount: number, elapsedSec: number): void {
    if (this.quality === 'low') {
      this.renderer.render(this.scene, this.camera);
      return;
    }
    this.warpPass.uniforms.uSpeedNorm.value = speedNorm;
    this.warpPass.uniforms.uBoost.value = boostAmount;
    this.warpPass.uniforms.uTime.value = elapsedSec;
    this.bloomPass.strength = 0.26 + boostAmount * 0.18;
    this.composer.render();
  }

  dispose(): void {
    this.bloomPass.dispose();
    this.composer.dispose();
  }
}
