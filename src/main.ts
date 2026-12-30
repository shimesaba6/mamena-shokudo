import './style.css';
import { loadAllCatSprites } from './assets/spriteLoader';
import { SoundEngine } from './audio/soundEngine';
import { generateDailyMenu } from './data/menus';
import { GameEngine } from './engine/gameEngine';
import { OverlayRenderer } from './render/overlayRenderer';
import { ThreeGameRenderer } from './render/three/threeGameRenderer';
import type { DailyMenu, DifficultyKey, ScreenId } from './types/game';
import { TouchControls } from './ui/touchControls';
import { UIController } from './ui/uiController';

async function bootstrap(): Promise<void> {
  const sound = new SoundEngine();
  const ui = new UIController();
  const engine = new GameEngine(sound);

  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const overlayCanvas = document.getElementById('overlay-canvas') as HTMLCanvasElement;
  const stage = document.getElementById('canvas-stage') as HTMLElement;

  const renderer3D = new ThreeGameRenderer(canvas, engine);
  const overlay = new OverlayRenderer(overlayCanvas);

  let currentScreen: ScreenId = 'title';
  let selectedDifficulty: DifficultyKey = 'normal';
  let currentMenu: DailyMenu = generateDailyMenu();
  let userPaused = false;

  const syncStageSize = () => {
    const w = stage.clientWidth || window.innerWidth;
    const h = stage.clientHeight || window.innerHeight;
    renderer3D.resize(w, h);
    overlay.resize(w, h);
    renderer3D.setTouchControlsActive(touchControls.isTouchActive());
  };

  // ---- Cross-browser Fullscreen API + Landscape Orientation Lock + iOS PWA Hint ----
  type FsDoc = Document & {
    webkitFullscreenElement?: Element | null;
    msFullscreenElement?: Element | null;
    webkitExitFullscreen?: () => Promise<void> | void;
    msExitFullscreen?: () => Promise<void> | void;
  };
  type FsEl = HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void> | void;
    msRequestFullscreen?: () => Promise<void> | void;
  };

  const fsDoc = document as FsDoc;
  const fsRoot = document.documentElement as FsEl;

  const isFullscreenActive = (): boolean =>
    Boolean(
      fsDoc.fullscreenElement || fsDoc.webkitFullscreenElement || fsDoc.msFullscreenElement
    );

  const supportsFullscreenApi = (): boolean =>
    Boolean(
      fsRoot.requestFullscreen || fsRoot.webkitRequestFullscreen || fsRoot.msRequestFullscreen
    );

  const isStandalonePwa = (): boolean =>
    window.matchMedia?.('(display-mode: fullscreen)').matches ||
    window.matchMedia?.('(display-mode: standalone)').matches ||
    Boolean((navigator as unknown as { standalone?: boolean }).standalone);

  const enterFullscreen = async (): Promise<void> => {
    if (isFullscreenActive() || !supportsFullscreenApi()) return;
    try {
      if (fsRoot.requestFullscreen) {
        await fsRoot.requestFullscreen();
      } else if (fsRoot.webkitRequestFullscreen) {
        await fsRoot.webkitRequestFullscreen();
      } else if (fsRoot.msRequestFullscreen) {
        await fsRoot.msRequestFullscreen();
      }
      try {
        const ori = screen.orientation as ScreenOrientation & {
          lock?: (orientation: string) => Promise<void>;
        };
        await ori?.lock?.('landscape');
      } catch {
        // Orientation lock unsupported on this browser/device — safely ignored
      }
    } catch {
      // Fullscreen rejected or unsupported — safely ignored
    }
  };

  const exitFullscreen = async (): Promise<void> => {
    if (!isFullscreenActive()) return;
    try {
      if (fsDoc.exitFullscreen) {
        await fsDoc.exitFullscreen();
      } else if (fsDoc.webkitExitFullscreen) {
        await fsDoc.webkitExitFullscreen();
      } else if (fsDoc.msExitFullscreen) {
        await fsDoc.msExitFullscreen();
      }
    } catch {
      // Safely ignored
    }
  };

  const titleFsBtn = document.getElementById('btn-fullscreen-title') as HTMLButtonElement | null;
  const playFsBtn = document.getElementById('btn-fullscreen-play') as HTMLButtonElement | null;
  const iosPwaHint = document.getElementById('ios-pwa-hint');

  const updateFullscreenUi = () => {
    const active = isFullscreenActive();
    const supported = supportsFullscreenApi();
    if (titleFsBtn) {
      titleFsBtn.classList.toggle('hidden', !supported || isStandalonePwa());
      titleFsBtn.textContent = active ? '✕ 全画面解除' : '⛶ 全画面';
    }
    if (playFsBtn) {
      playFsBtn.classList.toggle('hidden', !supported || isStandalonePwa());
      playFsBtn.textContent = active ? '🗗' : '⛶';
      playFsBtn.title = active ? '全画面を解除' : '全画面表示にする';
    }

    // Show subtle 1-line iOS Safari PWA hint ONLY on iOS Safari when NOT already fullscreen/standalone
    if (iosPwaHint) {
      const ua = navigator.userAgent || '';
      const isIos =
        /iPhone|iPad|iPod/i.test(ua) ||
        (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints ?? 0) > 1);
      const showIosHint = isIos && !isStandalonePwa() && !supported;
      iosPwaHint.classList.toggle('hidden', !showIosHint);
    }
  };

  const toggleFullscreen = () => {
    sound.unlock();
    if (isFullscreenActive()) {
      void exitFullscreen();
    } else {
      void enterFullscreen();
    }
  };

  titleFsBtn?.addEventListener('click', toggleFullscreen);
  playFsBtn?.addEventListener('click', toggleFullscreen);

  const handleFullscreenChange = () => {
    updateFullscreenUi();
    if (currentScreen === 'play') {
      requestAnimationFrame(syncStageSize);
      window.setTimeout(syncStageSize, 120);
    }
  };
  document.addEventListener('fullscreenchange', handleFullscreenChange);
  document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
  updateFullscreenUi();

  const touchControls = new TouchControls({
    onMove: (x, y) => {
      if (currentScreen === 'play' && !engine.paused && !engine.finished) {
        engine.setAnalogInput(x, y);
      } else {
        engine.setAnalogInput(0, 0);
      }
    },
    onAction: () => {
      if (currentScreen === 'play' && !engine.paused && !engine.finished) {
        sound.unlock();
        engine.triggerKeyboardInteract();
      }
    },
    onOrientationLockChange: (isPortraitBlocked) => {
      if (currentScreen === 'play' && !engine.finished) {
        engine.setPaused(isPortraitBlocked || userPaused);
      }
      if (!isPortraitBlocked && currentScreen === 'play') {
        requestAnimationFrame(syncStageSize);
      }
    },
  });

  // Prevent long-press context menu on mobile inside play stage
  stage.addEventListener('contextmenu', (e) => e.preventDefault());

  ui.setAssetStatus('島ねこ13匹をお迎え中…', false);

  try {
    await loadAllCatSprites();
    renderer3D.initCharacterStands();
    ui.populateTitleCastPreview();
    ui.setAssetStatus('全13匹の島ねこ準備OK！いつでも開店できます🐾', true);
  } catch (err) {
    console.error(err);
    ui.setAssetStatus('一部画像の読み込みに失敗しました。再読み込みをお試しください。', true);
  }

  engine.setCallbacks(
    (msg) => ui.showToast(msg),
    (result) => {
      sound.stopBgm();
      touchControls.resetJoystick();
      currentScreen = 'result';
      ui.showResult(result);
    }
  );

  // Unlock iOS/Android audio immediately on first pointer/touch interaction anywhere
  const primeAudioOnce = () => {
    sound.unlock();
  };
  window.addEventListener('pointerdown', primeAudioOnce, { passive: true, once: true });

  // Difficulty selector
  const diffButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.diff-card'));
  diffButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.unlock();
      sound.play('orderPop');
      selectedDifficulty = (btn.dataset.difficulty as DifficultyKey) || 'normal';
      diffButtons.forEach((b) => b.classList.toggle('diff-selected', b === btn));
    });
  });

  // Title -> Menu chalkboard (also unlocks mobile audio on title tap!)
  document.getElementById('btn-to-menu')?.addEventListener('click', () => {
    sound.unlock();
    sound.play('orderPop');
    currentMenu = generateDailyMenu();
    ui.updateMenuBoard(currentMenu, selectedDifficulty);
    currentScreen = 'menu';
    ui.showScreen('menu');
  });

  // Reroll daily menu
  document.getElementById('btn-reroll-menu')?.addEventListener('click', () => {
    sound.unlock();
    sound.play('orderPop');
    currentMenu = generateDailyMenu();
    ui.updateMenuBoard(currentMenu, selectedDifficulty);
  });

  // Start 5-minute 3D diorama shift!
  const startGameplay = () => {
    // Synchronous iOS/Android WebAudio unlock & BGM loop start inside tap handler!
    sound.unlock();
    sound.play('get');
    sound.startBgm();

    // On mobile touch browsers that support Fullscreen API, automatically request fullscreen on start tap!
    if (touchControls.isTouchActive() && supportsFullscreenApi() && !isFullscreenActive()) {
      void enterFullscreen();
    }

    userPaused = false;
    ui.clearOrderTickets();
    ui.updateMenuBoard(currentMenu, selectedDifficulty);
    engine.startNewShift(selectedDifficulty, currentMenu);
    if (touchControls.isPortraitBlocked()) {
      engine.setPaused(true);
    }
    renderer3D.resetForNewShift();
    currentScreen = 'play';
    ui.showScreen('play');
    ui.setPauseVisible(false);
    requestAnimationFrame(syncStageSize);
    ui.showToast('☀️ のれんを出しました！まめな食堂ランチ営業スタート♪');
  };

  document.getElementById('btn-start-game')?.addEventListener('click', startGameplay);

  // Result buttons
  document.getElementById('btn-retry')?.addEventListener('click', () => {
    sound.unlock();
    sound.play('orderPop');
    currentMenu = generateDailyMenu();
    ui.updateMenuBoard(currentMenu, selectedDifficulty);
    currentScreen = 'menu';
    ui.showScreen('menu');
  });

  const backToTitle = () => {
    sound.stopBgm();
    userPaused = false;
    touchControls.resetJoystick();
    engine.setPaused(true);
    currentScreen = 'title';
    ui.setPauseVisible(false);
    ui.showScreen('title');
  };

  document.getElementById('btn-back-title')?.addEventListener('click', backToTitle);
  document.getElementById('btn-quit-title')?.addEventListener('click', backToTitle);

  // Compact top-right icon buttons
  document.getElementById('btn-peek-menu')?.addEventListener('click', () => {
    sound.unlock();
    sound.play('orderPop');
    ui.toggleMenuPopover();
  });

  const bgmBtn = document.getElementById('btn-toggle-bgm');
  bgmBtn?.addEventListener('click', () => {
    sound.unlock();
    const on = sound.toggle();
    bgmBtn.textContent = on ? '🔊' : '🔇';
  });

  const togglePause = () => {
    if (currentScreen !== 'play' || engine.finished) return;
    userPaused = !userPaused;
    engine.setPaused(userPaused || touchControls.isPortraitBlocked());
    ui.setPauseVisible(userPaused);
    if (userPaused) {
      touchControls.resetJoystick();
      sound.pauseBgm();
    } else {
      sound.resumeBgm();
    }
  };

  document.getElementById('btn-pause')?.addEventListener('click', togglePause);
  document.getElementById('btn-resume')?.addEventListener('click', togglePause);
  document.getElementById('btn-finish-early')?.addEventListener('click', () => {
    userPaused = false;
    ui.setPauseVisible(false);
    engine.finishShiftNow();
  });

  // Keyboard controls
  window.addEventListener('keydown', (e) => {
    if (currentScreen !== 'play') return;
    if (e.code === 'Escape' || e.code === 'KeyP') {
      e.preventDefault();
      togglePause();
      return;
    }
    if (engine.paused || engine.finished) return;

    if (
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight' ||
      e.code === 'Space' ||
      e.code === 'Enter'
    ) {
      e.preventDefault();
    }

    if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat) {
      sound.unlock();
      engine.triggerKeyboardInteract();
      return;
    }

    engine.setKeyState(e.code, true);
  });

  window.addEventListener('keyup', (e) => {
    engine.setKeyState(e.code, false);
  });

  window.addEventListener('blur', () => {
    engine.clearKeys();
    touchControls.resetJoystick();
  });

  // Three.js Raycaster pointer click / tap movement & smart interact
  canvas.addEventListener('pointerdown', (e) => {
    if (currentScreen !== 'play' || engine.paused || engine.finished) return;
    e.preventDefault();
    sound.unlock();
    document.getElementById('menu-popover')?.classList.add('hidden');
    const world = renderer3D.screenToWorld(e.clientX, e.clientY);
    if (world) {
      engine.handleMapClick(world.x, world.y);
    }
  });

  // Responsive full-window Resize & Orientation Listeners
  const ro = new ResizeObserver(() => {
    if (currentScreen === 'play') {
      syncStageSize();
    }
  });
  ro.observe(stage);

  window.addEventListener('resize', () => {
    if (currentScreen === 'play') {
      syncStageSize();
    }
  });
  window.addEventListener('orientationchange', () => {
    if (currentScreen === 'play') {
      window.setTimeout(syncStageSize, 100);
    }
  });
  window.visualViewport?.addEventListener('resize', () => {
    if (currentScreen === 'play') {
      syncStageSize();
    }
  });

  // Main 60fps loop
  let lastTs = performance.now();
  let hudAccum = 0;

  const frame = (ts: number) => {
    const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
    lastTs = ts;

    if (currentScreen === 'play') {
      engine.update(dt);
      const projected = renderer3D.render(dt, ts / 1000);
      overlay.render(projected, ts / 1000);

      hudAccum += dt;
      if (hudAccum >= 0.08) {
        hudAccum = 0;
        const snap = engine.getSnapshot();
        ui.updateHud(snap);
        touchControls.updateActionHint(snap.activeHint, Boolean(snap.player.busyAction));
      }
    }

    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

bootstrap();
