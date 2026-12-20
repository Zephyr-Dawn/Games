import * as THREE from 'three';

function createCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  isColor = true,
  maxAnisotropy = 16
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.min(16, Math.max(1, maxAnisotropy));
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createStreetRoadTexture(maxAnisotropy = 16): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(512, 512);
  ctx.fillStyle = '#141923';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle asphalt mineral grain
  for (let i = 0; i < 8500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 18 + Math.floor(Math.random() * 22);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Brushed longitudinal tire-wear grooves
  for (const laneCenter of [100, 210, 302, 412]) {
    const g = ctx.createLinearGradient(laneCenter - 26, 0, laneCenter + 26, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.5, 'rgba(8,10,14,0.42)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(laneCenter - 26, 0, 52, 512);
  }

  // Restrained concrete shoulder aprons
  ctx.fillStyle = '#1d2433';
  ctx.fillRect(0, 0, 34, 512);
  ctx.fillRect(478, 0, 34, 512);

  // Crisp highway shoulder stripes (ice-cyan + white, restrained brightness)
  ctx.fillStyle = '#5fcbe8';
  ctx.fillRect(28, 0, 7, 512);
  ctx.fillRect(477, 0, 7, 512);

  // Clean white dashed lane dividers
  ctx.fillStyle = 'rgba(220, 232, 245, 0.72)';
  for (let y = 0; y < 512; y += 128) {
    ctx.fillRect(168, y + 20, 5, 62);
    ctx.fillRect(339, y + 20, 5, 62);
  }

  // Center double guiding stripes
  ctx.fillStyle = 'rgba(130, 198, 235, 0.65)';
  ctx.fillRect(250, 0, 4, 512);
  ctx.fillRect(258, 0, 4, 512);

  return finalizeTexture(canvas, 1, 1, true, maxAnisotropy);
}

export function createStreetRoughnessTexture(maxAnisotropy = 16): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(256, 256);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);
  // Damp reflective patches (darker = glossier)
  for (let i = 0; i < 45; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const r = 10 + Math.random() * 26;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, 'rgba(34,34,34,0.58)');
    g.addColorStop(1, 'rgba(128,128,128,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, r * 0.55, r * 1.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  return finalizeTexture(canvas, 1, 1, false, maxAnisotropy);
}

export function createMaglevRoadTexture(maxAnisotropy = 16): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(512, 512);
  // Machined dark titanium deck (high contrast, low glare)
  ctx.fillStyle = '#0f1422';
  ctx.fillRect(0, 0, 512, 512);

  // Brushed panel seams
  ctx.strokeStyle = 'rgba(110, 140, 185, 0.24)';
  ctx.lineWidth = 2;
  for (let y = 0; y <= 512; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }
  for (let x = 0; x <= 512; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }

  // Subtle metallic plate rivets
  ctx.fillStyle = 'rgba(140, 175, 220, 0.14)';
  for (let y = 32; y < 512; y += 64) {
    for (let x = 32; x < 512; x += 64) {
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Precision machined twin magnetic induction rails (ice-blue + subtle violet core)
  const drawRail = (cx: number) => {
    ctx.fillStyle = '#1b263b';
    ctx.fillRect(cx - 24, 0, 48, 512);
    const g = ctx.createLinearGradient(cx - 18, 0, cx + 18, 0);
    g.addColorStop(0, 'rgba(56, 217, 245, 0)');
    g.addColorStop(0.5, 'rgba(56, 217, 245, 0.72)');
    g.addColorStop(1, 'rgba(56, 217, 245, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - 18, 0, 36, 512);
    ctx.fillStyle = '#d4f6ff';
    ctx.fillRect(cx - 2, 0, 4, 512);
  };
  drawRail(128);
  drawRail(384);

  // Clean outer structural titanium curb with thin violet guide
  ctx.fillStyle = '#20293d';
  ctx.fillRect(0, 0, 26, 512);
  ctx.fillRect(486, 0, 26, 512);
  ctx.fillStyle = '#9c6eff';
  ctx.fillRect(22, 0, 8, 512);
  ctx.fillRect(482, 0, 8, 512);

  // Clean directional induction chevrons
  ctx.strokeStyle = 'rgba(130, 115, 255, 0.65)';
  ctx.lineWidth = 7;
  for (let y = 64; y < 512; y += 128) {
    ctx.beginPath();
    ctx.moveTo(202, y + 26);
    ctx.lineTo(256, y - 16);
    ctx.lineTo(310, y + 26);
    ctx.stroke();
  }

  return finalizeTexture(canvas, 1, 1, true, maxAnisotropy);
}

export function createBoostPadTexture(maxAnisotropy = 16): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(256, 512);
  ctx.fillStyle = '#07222b';
  ctx.fillRect(0, 0, 256, 512);

  ctx.fillStyle = '#22e6b0';
  ctx.fillRect(0, 0, 12, 512);
  ctx.fillRect(244, 0, 12, 512);

  for (let y = 40; y < 512; y += 128) {
    ctx.strokeStyle = '#26f0ba';
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.moveTo(34, y + 58);
    ctx.lineTo(128, y - 14);
    ctx.lineTo(222, y + 58);
    ctx.stroke();

    ctx.strokeStyle = '#dffef5';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(48, y + 52);
    ctx.lineTo(128, y - 6);
    ctx.lineTo(208, y + 52);
    ctx.stroke();
  }

  return finalizeTexture(canvas, 1, 1, true, maxAnisotropy);
}

export function createStartLineTexture(maxAnisotropy = 16): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(512, 128);
  const cols = 16;
  const rows = 4;
  const cw = 512 / cols;
  const rh = 128 / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#eef5fc' : '#162033';
      ctx.fillRect(c * cw, r * rh, cw, rh);
    }
  }
  ctx.fillStyle = '#38d9f5';
  ctx.fillRect(0, 0, 512, 6);
  ctx.fillRect(0, 122, 512, 6);
  return finalizeTexture(canvas, 1, 1, true, maxAnisotropy);
}

export function createChevronSignTexture(color = '#f59e0b', maxAnisotropy = 16): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(256, 128);
  ctx.fillStyle = 'rgba(14, 18, 28, 0.94)';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = color;
  ctx.lineWidth = 5;
  ctx.strokeRect(4, 4, 248, 120);

  ctx.strokeStyle = color;
  ctx.lineWidth = 16;
  for (const offset of [-64, 0, 64]) {
    ctx.beginPath();
    ctx.moveTo(100 + offset, 28);
    ctx.lineTo(156 + offset, 64);
    ctx.lineTo(100 + offset, 100);
    ctx.stroke();
  }
  return finalizeTexture(canvas, 1, 1, true, maxAnisotropy);
}

export function createHazardChevronTexture(maxAnisotropy = 16): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(256, 128);
  ctx.fillStyle = '#181c24';
  ctx.fillRect(0, 0, 256, 128);

  ctx.fillStyle = '#f59e0b';
  const stripeW = 36;
  for (let x = -128; x < 384; x += stripeW * 2) {
    ctx.beginPath();
    ctx.moveTo(x, 128);
    ctx.lineTo(x + stripeW, 128);
    ctx.lineTo(x + stripeW + 64, 0);
    ctx.lineTo(x + 64, 0);
    ctx.closePath();
    ctx.fill();
  }
  ctx.strokeStyle = '#0f131a';
  ctx.lineWidth = 10;
  ctx.strokeRect(0, 0, 256, 128);
  return finalizeTexture(canvas, 1, 1, true, maxAnisotropy);
}

export function createOverheadSignTexture(
  text: string,
  sub: string,
  accent = '#38d9f5',
  maxAnisotropy = 16
): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(512, 128);
  ctx.fillStyle = '#0f1726';
  ctx.fillRect(0, 0, 512, 128);

  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 506, 122);

  ctx.fillStyle = accent;
  ctx.fillRect(10, 12, 10, 104);
  ctx.fillRect(10, 110, 492, 6);

  ctx.fillStyle = '#e8f1fa';
  ctx.font = 'bold 34px "Segoe UI", system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 34, 48);

  ctx.fillStyle = accent;
  ctx.font = '600 20px "Segoe UI", "Microsoft YaHei", system-ui, sans-serif';
  ctx.fillText(sub, 34, 88);

  const tex = new THREE.CanvasTexture(canvas);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.min(16, Math.max(1, maxAnisotropy));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createBuildingTexture(variant: 0 | 1 | 2, maxAnisotropy = 16): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(512, 1024);
  const baseColors = ['#0c121e', '#111622', '#0e1724'];
  const mullionColors = ['#182233', '#1c2435', '#172638'];
  const spandrelColors = ['#141c2b', '#181e2c', '#131e2e'];
  // Realistic subdued architectural office lighting (warm tungsten + cool white + muted slate-blue)
  const windowPalettes = [
    ['#ffe4b8', '#d7e9ff', '#5a7ea3', '#8ca9c9'],
    ['#d7e9ff', '#ffdfb0', '#607d9e', '#b4cae0'],
    ['#c9e2f8', '#ffe8c2', '#527394', '#7ea2c2'],
  ];

  ctx.fillStyle = baseColors[variant];
  ctx.fillRect(0, 0, 512, 1024);

  const facadeGrad = ctx.createLinearGradient(0, 0, 512, 0);
  facadeGrad.addColorStop(0, 'rgba(30, 48, 72, 0.25)');
  facadeGrad.addColorStop(0.5, 'rgba(10, 16, 26, 0.08)');
  facadeGrad.addColorStop(1, 'rgba(30, 48, 72, 0.28)');
  ctx.fillStyle = facadeGrad;
  ctx.fillRect(0, 0, 512, 1024);

  // Structural vertical mullions
  ctx.fillStyle = mullionColors[variant];
  for (let x = 0; x < 512; x += 32) {
    ctx.fillRect(x, 0, 4, 1024);
  }
  ctx.fillStyle = '#090e17';
  ctx.fillRect(0, 0, 14, 1024);
  ctx.fillRect(498, 0, 14, 1024);

  const palette = windowPalettes[variant];
  for (let y = 0; y < 1024; y += 24) {
    ctx.fillStyle = spandrelColors[variant];
    ctx.fillRect(0, y, 512, 7);

    if (y % 240 === 0) {
      ctx.fillStyle = '#0a0f18';
      ctx.fillRect(14, y + 7, 484, 17);
      continue;
    }

    const floorLitChance = 0.22 + (Math.sin(y * 0.07 + variant * 2.1) * 0.5 + 0.5) * 0.28;
    for (let x = 16; x < 496; x += 32) {
      if (Math.random() < floorLitChance) {
        const col = palette[Math.floor(Math.random() * palette.length)];
        ctx.fillStyle = col;
        ctx.globalAlpha = 0.22 + Math.random() * 0.42;
        ctx.fillRect(x + 2, y + 8, 22, 13);
      } else {
        ctx.fillStyle = '#1b283d';
        ctx.globalAlpha = 0.36;
        ctx.fillRect(x + 2, y + 8, 22, 13);
      }
    }
    ctx.globalAlpha = 1;
  }

  // Subtle architectural band accent near crown (no garish neon edges)
  ctx.fillStyle = 'rgba(130, 195, 235, 0.36)';
  ctx.fillRect(14, 52, 484, 4);

  return finalizeTexture(canvas, 1, 2, true, maxAnisotropy);
}
