import type { InteractHint } from '../types/game';

/**
 * スマホ横持ちプレイ用バーチャルコントローラー（左下ジョイスティック＋右下アクションボタン）
 * および縦画面（ポートレート）時の横向き案内制御。
 * タッチ端末検出時に自動表示され、マルチタッチ（移動しながらアクション）に対応。
 */

export class TouchControls {
  private container: HTMLElement;
  private joyZone: HTMLElement;
  private joyKnob: HTMLElement;
  private actionBtn: HTMLButtonElement;
  private actionIconEl: HTMLElement;
  private actionLabelEl: HTMLElement;
  private rotateOverlay: HTMLElement;

  private isTouchDevice = false;
  private sawTouchInput = false;
  private activePointerId: number | null = null;
  private originX = 0;
  private originY = 0;
  private readonly maxRadius = 42;

  private onMove: (x: number, y: number) => void;
  private onAction: () => void;
  private onOrientationLockChange: (isPortraitBlocked: boolean) => void;

  private portraitBlocked = false;

  constructor(opts: {
    onMove: (x: number, y: number) => void;
    onAction: () => void;
    onOrientationLockChange: (isPortraitBlocked: boolean) => void;
  }) {
    this.onMove = opts.onMove;
    this.onAction = opts.onAction;
    this.onOrientationLockChange = opts.onOrientationLockChange;

    this.container = document.getElementById('touch-controls')!;
    this.joyZone = document.getElementById('virtual-joystick')!;
    this.joyKnob = document.getElementById('joystick-knob')!;
    this.actionBtn = document.getElementById('touch-action-btn') as HTMLButtonElement;
    this.actionIconEl = document.getElementById('touch-action-icon')!;
    this.actionLabelEl = document.getElementById('touch-action-label')!;
    this.rotateOverlay = document.getElementById('rotate-overlay')!;

    this.detectTouchCapability();
    this.bindJoystickEvents();
    this.bindActionButton();
    this.updateOrientationState();

    window.addEventListener('resize', () => {
      this.detectTouchCapability();
      this.updateOrientationState();
    });
    window.addEventListener('orientationchange', () => {
      window.setTimeout(() => {
        this.detectTouchCapability();
        this.updateOrientationState();
      }, 80);
    });
    // Also reveal seamlessly if a hybrid laptop user actually touches the screen
    window.addEventListener(
      'pointerdown',
      (e) => {
        if (e.pointerType === 'touch' && !this.sawTouchInput) {
          this.sawTouchInput = true;
          this.detectTouchCapability();
          this.updateOrientationState();
        }
      },
      { passive: true }
    );
  }

  public isTouchActive(): boolean {
    return this.isTouchDevice;
  }

  public isPortraitBlocked(): boolean {
    return this.portraitBlocked;
  }

  private detectTouchCapability(): void {
    // Primary pointer is coarse on phones/tablets & mobile DevTools, while staying false on PC mouse/trackpad
    const primaryCoarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    const touchPts = (navigator.maxTouchPoints ?? 0) > 0;
    const mobileViewport = Math.min(window.innerWidth, window.innerHeight) <= 560;
    const detected = primaryCoarse || this.sawTouchInput || (touchPts && mobileViewport);

    this.isTouchDevice = detected;
    this.container.classList.toggle('touch-visible', detected);
  }

  private updateOrientationState(): void {
    const isPortrait = window.innerHeight > window.innerWidth;
    const shouldBlock = this.isTouchDevice && isPortrait;
    this.rotateOverlay.classList.toggle('hidden', !shouldBlock);
    if (shouldBlock !== this.portraitBlocked) {
      this.portraitBlocked = shouldBlock;
      if (shouldBlock) {
        this.resetJoystick();
      }
      this.onOrientationLockChange(shouldBlock);
    }
  }

  private bindJoystickEvents(): void {
    this.joyZone.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.activePointerId !== null) return;
      this.activePointerId = e.pointerId;
      this.joyZone.setPointerCapture(e.pointerId);
      const rect = this.joyZone.getBoundingClientRect();
      this.originX = rect.left + rect.width / 2;
      this.originY = rect.top + rect.height / 2;
      this.joyZone.classList.add('active');
      this.updateKnobFromPoint(e.clientX, e.clientY);
    });

    this.joyZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.activePointerId) return;
      e.preventDefault();
      e.stopPropagation();
      this.updateKnobFromPoint(e.clientX, e.clientY);
    });

    const release = (e: PointerEvent) => {
      if (e.pointerId !== this.activePointerId) return;
      e.preventDefault();
      e.stopPropagation();
      this.resetJoystick();
    };

    this.joyZone.addEventListener('pointerup', release);
    this.joyZone.addEventListener('pointercancel', release);
  }

  private updateKnobFromPoint(cx: number, cy: number): void {
    const dx = cx - this.originX;
    const dy = cy - this.originY;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(this.maxRadius, dist);
    const angle = Math.atan2(dy, dx);
    const kx = dist > 0.001 ? Math.cos(angle) * clamped : 0;
    const ky = dist > 0.001 ? Math.sin(angle) * clamped : 0;

    this.joyKnob.style.transform = `translate(${kx.toFixed(1)}px, ${ky.toFixed(1)}px)`;

    const normX = kx / this.maxRadius;
    const normY = ky / this.maxRadius;
    if (Math.hypot(normX, normY) < 0.14) {
      this.onMove(0, 0);
    } else {
      this.onMove(normX, normY);
    }
  }

  public resetJoystick(): void {
    this.activePointerId = null;
    this.joyZone.classList.remove('active');
    this.joyKnob.style.transform = 'translate(0px, 0px)';
    this.onMove(0, 0);
  }

  private bindActionButton(): void {
    this.actionBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.actionBtn.classList.add('pressed');
      this.onAction();
    });
    const unpress = () => this.actionBtn.classList.remove('pressed');
    this.actionBtn.addEventListener('pointerup', unpress);
    this.actionBtn.addEventListener('pointercancel', unpress);
    this.actionBtn.addEventListener('pointerleave', unpress);
  }

  public updateActionHint(hint: InteractHint | null, busy: boolean): void {
    if (!this.isTouchDevice) return;
    if (busy) {
      this.actionIconEl.textContent = '⏳';
      this.actionLabelEl.textContent = '作業中';
      this.actionBtn.classList.remove('has-action');
      return;
    }
    if (hint) {
      this.actionIconEl.textContent = hint.shortIcon ?? '✨';
      this.actionLabelEl.textContent = hint.shortLabel ?? '決定';
      this.actionBtn.classList.add('has-action');
    } else {
      this.actionIconEl.textContent = '🐾';
      this.actionLabelEl.textContent = 'アクション';
      this.actionBtn.classList.remove('has-action');
    }
  }
}
