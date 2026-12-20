import { CarLivery, CarSpec } from '../types/game';

export const CAR_SPECS: CarSpec[] = [
  {
    id: 'spectre',
    code: 'V-01',
    name: 'SPECTRE',
    cnName: '幽灵原型',
    tagline: '均衡型街道/磁轨混合超跑 · LMP1 鲨鱼鳍',
    primaryColor: '#38d9f5',
    accentColor: '#7ce8ff',
    bodyColor: '#121b2b',
    topSpeed: 1.0,
    accel: 1.0,
    handling: 1.0,
    driftChargeRate: 1.0,
    maglevBonus: 1.0,
  },
  {
    id: 'crimson',
    code: 'X-09',
    name: 'CRIMSON APEX',
    cnName: '赤红极点',
    tagline: '暴力直道加速 · GT3 风刀四出尾喉',
    primaryColor: '#ff3366',
    accentColor: '#ff8a3d',
    bodyColor: '#1e0e18',
    topSpeed: 1.055,
    accel: 1.07,
    handling: 0.94,
    driftChargeRate: 0.96,
    maglevBonus: 0.98,
  },
  {
    id: 'aether',
    code: 'M-77',
    name: 'AETHER PULSE',
    cnName: '以太脉冲',
    tagline: '磁悬浮特化 · 环形主喷双立翼',
    primaryColor: '#a864ff',
    accentColor: '#ffd166',
    bodyColor: '#16132b',
    topSpeed: 0.985,
    accel: 1.01,
    handling: 1.08,
    driftChargeRate: 1.18,
    maglevBonus: 1.08,
  },
];

export const CAR_LIVERIES: CarLivery[] = [
  {
    id: 'factory',
    name: 'FACTORY',
    cnName: '原厂',
    swatch: 'linear-gradient(135deg, #1b283d, #38d9f5)',
    bodyColor: null,
    primaryColor: null,
    accentColor: null,
  },
  {
    id: 'stealth',
    name: 'STEALTH CARBON',
    cnName: '暗影碳纤',
    swatch: 'linear-gradient(135deg, #0d1016, #64748b)',
    bodyColor: '#0e1118',
    primaryColor: '#94a3b8',
    accentColor: '#e2e8f0',
  },
  {
    id: 'solaris',
    name: 'SOLARIS GOLD',
    cnName: '赤日流金',
    swatch: 'linear-gradient(135deg, #271a0c, #f59e0b)',
    bodyColor: '#1f160d',
    primaryColor: '#f59e0b',
    accentColor: '#fde68a',
  },
  {
    id: 'crimson',
    name: 'VALKYRIE RED',
    cnName: '烈焰绯红',
    swatch: 'linear-gradient(135deg, #2d0d16, #ff3366)',
    bodyColor: '#240b14',
    primaryColor: '#ff3366',
    accentColor: '#ff8a5b',
  },
  {
    id: 'aether',
    name: 'ORBITAL TEAL',
    cnName: '苍穹冰青',
    swatch: 'linear-gradient(135deg, #0a2029, #56f0d8)',
    bodyColor: '#0d1f29',
    primaryColor: '#56f0d8',
    accentColor: '#b9f6ec',
  },
];

export function getCarSpecById(id: string): CarSpec {
  return CAR_SPECS.find((c) => c.id === id) ?? CAR_SPECS[0];
}

export function applyLiveryToSpec(spec: CarSpec, liveryId?: string | null): CarSpec {
  if (!liveryId || liveryId === 'factory') return spec;
  const liv = CAR_LIVERIES.find((l) => l.id === liveryId);
  if (!liv) return spec;
  return {
    ...spec,
    bodyColor: liv.bodyColor ?? spec.bodyColor,
    primaryColor: liv.primaryColor ?? spec.primaryColor,
    accentColor: liv.accentColor ?? spec.accentColor,
  };
}
