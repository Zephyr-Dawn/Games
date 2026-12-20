import { FIXED_DT, MAX_FRAME_DT } from '../config/physics';

export interface LoopCallbacks {
  onFixedUpdate: (dt: number) => void;
  onRender: (frameDt: number, alpha: number, fps: number) => void;
}

export class FixedLoop {
  private rafId: number | null = null;
  private lastTime = 0;
  private accumulator = 0;
  private running = false;

  private fpsAccum = 0;
  private fpsFrames = 0;
  private fps = 60;

  constructor(private readonly callbacks: LoopCallbacks) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    this.accumulator = 0;
    this.tick(this.lastTime);
  }

  stop(): void {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  get currentFps(): number {
    return this.fps;
  }

  private readonly tick = (now: number): void => {
    if (!this.running) return;
    this.rafId = requestAnimationFrame(this.tick);

    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const frameDt = Math.min(Math.max(rawDt, 0), MAX_FRAME_DT);

    this.fpsAccum += rawDt;
    this.fpsFrames += 1;
    if (this.fpsAccum >= 0.4) {
      this.fps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    this.accumulator += frameDt;
    let steps = 0;
    while (this.accumulator >= FIXED_DT && steps < 8) {
      this.callbacks.onFixedUpdate(FIXED_DT);
      this.accumulator -= FIXED_DT;
      steps += 1;
    }

    const alpha = Math.min(this.accumulator / FIXED_DT, 1);
    this.callbacks.onRender(frameDt, alpha, this.fps);
  };
}
