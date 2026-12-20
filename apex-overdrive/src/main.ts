import './style.css';
import { GameApp } from './game/GameApp';

const canvasHost = document.getElementById('canvas-host')!;
const hudHost = document.getElementById('hud-layer')!;
const menuHost = document.getElementById('menu-layer')!;

const app = new GameApp(canvasHost, hudHost, menuHost);

window.addEventListener('beforeunload', () => {
  app.dispose();
});
