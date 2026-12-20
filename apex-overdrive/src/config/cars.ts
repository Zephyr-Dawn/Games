import { CarSpec } from '../types/game';

export const CAR_SPECS: CarSpec[] = [
  {
    id: 'spectre',
    code: 'V-01',
    name: 'SPECTRE',
    cnName: '幽灵原型',
    tagline: '均衡型街道/磁轨混合超跑',
    primaryColor: '#00f0ff',
    accentColor: '#3bf7ff',
    bodyColor: '#101828',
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
    tagline: '暴力直道加速与超高极速',
    primaryColor: '#ff2a6d',
    accentColor: '#ff8a3d',
    bodyColor: '#190d17',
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
    tagline: '磁悬浮特化 · 极速蓄能漂移',
    primaryColor: '#b84dff',
    accentColor: '#ffd166',
    bodyColor: '#131129',
    topSpeed: 0.985,
    accel: 1.01,
    handling: 1.08,
    driftChargeRate: 1.18,
    maglevBonus: 1.08,
  },
];

export function getCarSpecById(id: string): CarSpec {
  return CAR_SPECS.find((c) => c.id === id) ?? CAR_SPECS[0];
}
