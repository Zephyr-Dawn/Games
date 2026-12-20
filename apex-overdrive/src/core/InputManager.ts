import { InputState } from '../types/game';

export interface InputActions {
  onToggleCamera?: () => void;
  onReset?: () => void;
  onToggleMute?: () => void;
  onTogglePause?: () => void;
}

export class InputManager {
  private readonly keys = new Set<string>();
  private smoothSteer = 0;
  private smoothThrottle = 0;
  private smoothBrake = 0;
  private actions: InputActions = {};

  constructor() {
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
  }

  setActions(actions: InputActions): void {
    this.actions = actions;
  }

  dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
  }

  sample(dt: number): InputState {
    const up = this.keys.has('KeyW') || this.keys.has('ArrowUp');
    const down = this.keys.has('KeyS') || this.keys.has('ArrowDown');
    const left = this.keys.has('KeyA') || this.keys.has('ArrowLeft');
    const right = this.keys.has('KeyD') || this.keys.has('ArrowRight');

    let targetThrottle = up ? 1 : 0;
    let targetBrake = down ? 1 : 0;
    let targetSteer = (right ? 1 : 0) - (left ? 1 : 0);
    let drift = this.keys.has('Space');
    let nitro = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    let airBrakeLeft = this.keys.has('KeyQ');
    let airBrakeRight = this.keys.has('KeyE');

    // Merge Gamepad API if connected
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = pads.find((p) => p && p.connected);
    if (pad) {
      const deadzone = 0.14;
      const lx = pad.axes[0] ?? 0;
      if (Math.abs(lx) > deadzone) {
        const sign = Math.sign(lx);
        const norm = (Math.abs(lx) - deadzone) / (1 - deadzone);
        targetSteer = sign * Math.pow(norm, 1.35);
      }
      const rt = pad.buttons[7]?.value ?? 0;
      const lt = pad.buttons[6]?.value ?? 0;
      if (rt > 0.05) targetThrottle = Math.max(targetThrottle, rt);
      if (lt > 0.05) targetBrake = Math.max(targetBrake, lt);
      if (pad.buttons[0]?.pressed || pad.buttons[2]?.pressed) drift = true;
      if (pad.buttons[1]?.pressed || pad.buttons[5]?.pressed) nitro = true;
      if (pad.buttons[4]?.pressed) airBrakeLeft = true;
      if (pad.buttons[3]?.pressed) airBrakeRight = true;
    }

    // Progressive keyboard steering: gentle attack for fine adjustments, crisp release
    const steerRate = Math.abs(targetSteer) > Math.abs(this.smoothSteer) ? 5.2 : 13.5;
    this.smoothSteer = damp(this.smoothSteer, targetSteer, steerRate, dt);
    this.smoothThrottle = damp(this.smoothThrottle, targetThrottle, 12.0, dt);
    this.smoothBrake = damp(this.smoothBrake, targetBrake, 14.0, dt);

    const s = this.smoothSteer;
    const progressiveSteer = Math.sign(s) * (0.55 * Math.abs(s) + 0.45 * s * s);

    return {
      throttle: this.smoothThrottle,
      brake: this.smoothBrake,
      steer: progressiveSteer,
      drift,
      nitro,
      airBrakeLeft,
      airBrakeRight,
    };
  }

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }

    if (!this.keys.has(code)) {
      if (code === 'KeyC') this.actions.onToggleCamera?.();
      if (code === 'KeyR') this.actions.onReset?.();
      if (code === 'KeyM') this.actions.onToggleMute?.();
      if (code === 'Escape' || code === 'KeyP') this.actions.onTogglePause?.();
    }

    this.keys.add(code);
  };

  private readonly handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private readonly handleBlur = (): void => {
    this.keys.clear();
  };
}

function damp(current: number, target: number, rate: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-rate * dt));
}
