import type { InteractHint } from '../types/game';

/**
 * スマホ横持ちプレイ用バーチャルコントローラー（左下ジョイスティック＋右下アクションボタン）
 * および縦画面時の「ワンタップ横向き・全画面」＆「仮想横向きモード（90度回転＋入力座標補正）」制御。
 */

export class TouchControls {
  private appRoot: HTMLElement;
  private container: HTMLElement;
  private joyZone: HTMLElement;
  private joyKnob: HTMLElement;
  private actionBtn: HTMLButtonElement;
  private actionIconEl: HTMLElement;
  private actionLabelEl: HTMLElement;
  private rotateOverlay: HTMLElement;
  private forceLandscapeBtn: HTMLButtonElement | null;
  private exitVirtualBtns: HTMLButtonElement[];

  private isTouchDevice = false;
  private sawTouchInput = false;
  private virtualLandscape = false;
  private activePointerId: number | null = null;
  private originX = 0;
  private originY = 0;
  private readonly maxRadius = 42;

  private onMove: (x: number, y: number) => void;
  private onAction: () => void;
  private onOrientationLockChange: (isPortraitBlocked: boolean) => void;
  private onVirtualLandscapeChange: (active: boolean) => void;
  private onTryNativeFullscreen: () => Promise<boolean>;

  private portraitBlocked = false;

  constructor(opts: {
    onMove: (x: number, y: number) => void;
    onAction: () => void;
    onOrientationLockChange: (isPortraitBlocked: boolean) => void;
    onVirtualLandscapeChange: (active: boolean) => void;
    onTryNativeFullscreen: () => Promise<boolean>;
  }) {
    this.onMove = opts.onMove;
    this.onAction = opts.onAction;
    this.onOrientationLockChange = opts.onOrientationLockChange;
    this.onVirtualLandscapeChange = opts.onVirtualLandscapeChange;
    this.onTryNativeFullscreen = opts.onTryNativeFullscreen;

    this.appRoot = document.getElementById('app')!;
    this.container = document.getElementById('touch-controls')!;
    this.joyZone = document.getElementById('virtual-joystick')!;
    this.joyKnob = document.getElementById('joystick-knob')!;
    this.actionBtn = document.getElementById('touch-action-btn') as HTMLButtonElement;
    this.actionIconEl = document.getElementById('touch-action-icon')!;
    this.actionLabelEl = document.getElementById('touch-action-label')!;
    this.rotateOverlay = document.getElementById('rotate-overlay')!;
    this.forceLandscapeBtn = document.getElementById('btn-force-landscape') as HTMLButtonElement | null;
    this.exitVirtualBtns = Array.from(
      document.querySelectorAll<HTMLButtonElement>('.btn-exit-virtual-landscape')
    );

    this.detectTouchCapability();
    this.bindJoystickEvents();
    this.bindActionButton();
    this.bindLandscapeButtons();
    this.updateOrientationState();

    window.addEventListener('resize', () => {
      this.detectTouchCapability();
      this.updateOrientationState();
    });
    window.addEventListener('orientationchange', () => {
      window.setTimeout(() => {
        this.detectTouchCapability();
        this.updateOrientationState();
      }, 90);
    });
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
    return this.isTouchDevice || this.virtualLandscape;
  }

  public isVirtualLandscape(): boolean {
    return this.virtualLandscape;
  }

  public isPortraitBlocked(): boolean {
    return this.portraitBlocked;
  }

  private detectTouchCapability(): void {
    const primaryCoarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    const touchPts = (navigator.maxTouchPoints ?? 0) > 0;
    const mobileViewport = Math.min(window.innerWidth, window.innerHeight) <= 560;
    const detected =
      primaryCoarse || this.sawTouchInput || this.virtualLandscape || (touchPts && mobileViewport);

    this.isTouchDevice = detected;
    this.container.classList.toggle('touch-visible', detected);
  }

  private setVirtualLandscape(active: boolean): void {
    if (this.virtualLandscape === active) return;
    this.virtualLandscape = active;
    this.appRoot.classList.toggle('virtual-landscape', active);
    document.body.classList.toggle('virtual-landscape-body', active);
    for (const btn of this.exitVirtualBtns) {
      btn.classList.toggle('hidden', !active);
    }
    this.detectTouchCapability();
    this.updateOrientationState();
    this.onVirtualLandscapeChange(active);
  }

  private bindLandscapeButtons(): void {
    this.forceLandscapeBtn?.addEventListener('click', async () => {
      // Stage 1: Try native Fullscreen API + screen.orientation.lock('landscape') with hard timeout guard
      await Promise.race([
        this.onTryNativeFullscreen().catch(() => false),
        new Promise<boolean>((r) => window.setTimeout(() => r(false), 450)),
      ]);

      // Brief settle window to see if the OS/browser genuinely rotated into native landscape
      await new Promise((r) => window.setTimeout(r, 120));

      if (window.innerWidth > window.innerHeight) {
        // Native landscape succeeded!
        this.setVirtualLandscape(false);
        this.updateOrientationState();
      } else {
        // Stage 2: Smooth 90° Virtual Landscape Mode fallback (iPhone Safari / locked OS / webviews!)
        this.setVirtualLandscape(true);
      }
    });

    for (const btn of this.exitVirtualBtns) {
      btn.addEventListener('click', () => {
        this.setVirtualLandscape(false);
      });
    }
  }

  private updateOrientationState(): void {
    const isPortrait = window.innerHeight > window.innerWidth;

    // If user physically rotated device to real landscape, automatically exit Virtual Landscape Mode!
    if (!isPortrait && this.virtualLandscape) {
      this.virtualLandscape = false;
      this.appRoot.classList.remove('virtual-landscape');
      document.body.classList.remove('virtual-landscape-body');
      for (const btn of this.exitVirtualBtns) {
        btn.classList.add('hidden');
      }
      this.onVirtualLandscapeChange(false);
    }

    const shouldBlock = this.isTouchDevice && isPortrait && !this.virtualLandscape;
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
    const rawDx = cx - this.originX;
    const rawDy = cy - this.originY;

    // Exact 90° CW inverse rotation compensation when Virtual Landscape Mode is active!
    const dx = this.virtualLandscape ? rawDy : rawDx;
    const dy = this.virtualLandscape ? -rawDx : rawDy;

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
    if (!this.isTouchActive()) return;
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
