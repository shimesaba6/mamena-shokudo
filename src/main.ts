import './style.css';
import { loadAllCatSprites } from './assets/spriteLoader';
import { SoundEngine } from './audio/soundEngine';
import {
  DEFAULT_PLAYER_CAT_ID,
  getCatById,
  loadSavedPlayerCatId,
  savePlayerCatId,
} from './data/cats';
import { DIFFICULTIES } from './data/difficulty';
import {
  createDefaultEnvironment,
  fetchOsakishimojimaWeather,
  resolveHangoutAmbientTrack,
  type HangoutAmbientMode,
  type IslandEnvironment,
} from './data/islandWeather';
import { STATIONS } from './data/mapLayout';
import { generateDailyMenu } from './data/menus';
import { recordShiftSales } from './data/ranking';
import { getActiveSeasonalEvent } from './data/seasonalEvents';
import { createEmptyMetrics } from './engine/evaluator';
import { GameEngine, type GameSnapshot } from './engine/gameEngine';
import { MultiplayerManager, type NetRole } from './net/multiplayerManager';
import { pickRandomPasscode } from './net/passcode';
import type { NetWorldSnapshot } from './net/protocol';
import { OverlayRenderer } from './render/overlayRenderer';
import { ThreeGameRenderer } from './render/three/threeGameRenderer';
import type {
  CatEmoteKind,
  ChefEntity,
  CustomerEntity,
  DailyMenu,
  DifficultyKey,
  EvaluationResult,
  PlayerEntity,
  PlayerSlot,
  ScreenId,
  SeasonalEventMenu,
} from './types/game';
import { BabanukiUiController } from './ui/babanukiUi';
import { PuddingUiController } from './ui/puddingUi';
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
  let activePlayMode: 'shift' | 'hangout' = 'shift';
  let selectedDifficulty: DifficultyKey = 'normal';
  let selectedCatId: string = loadSavedPlayerCatId();
  let currentMenu: DailyMenu = generateDailyMenu();
  let localSeasonalEvent: SeasonalEventMenu | null = getActiveSeasonalEvent();
  let activeSeasonalEvent: SeasonalEventMenu | null = localSeasonalEvent;
  let localEnvironment: IslandEnvironment = createDefaultEnvironment();
  let currentWeatherEnv: IslandEnvironment = localEnvironment;
  let hangoutAmbientMode: HangoutAmbientMode = 'auto';
  let userPaused = false;
  let localEmoteCooldownUntil = 0;
  let pendingOpenPuddingOnArrive = false;

  const syncHangoutAmbientAudio = (fadeSec = 1.0) => {
    const track = resolveHangoutAmbientTrack(hangoutAmbientMode, currentWeatherEnv.weather);
    ui.updateHangoutAmbientButton(hangoutAmbientMode, track);
    if (currentScreen === 'play' && activePlayMode === 'hangout' && !userPaused) {
      sound.startHangoutAmbient(track, fadeSec);
    }
  };

  // Apply default sunny/current-season environment & real-date seasonal event menu!
  engine.setEnvironment(localEnvironment);
  engine.setSeasonalEvent(localSeasonalEvent);
  renderer3D.setEnvironment(localEnvironment);
  ui.updateWeatherBadges(localEnvironment);
  ui.updateHangoutAmbientButton(
    hangoutAmbientMode,
    resolveHangoutAmbientTrack(hangoutAmbientMode, localEnvironment.weather)
  );
  void fetchOsakishimojimaWeather().then((fetched) => {
    localEnvironment = fetched;
    // Update local/host environment (Guests sync Host's environment during multiplayer!)
    if (net.role !== 'guest') {
      currentWeatherEnv = localEnvironment;
      engine.setEnvironment(localEnvironment);
      renderer3D.setEnvironment(localEnvironment);
      ui.updateWeatherBadges(localEnvironment);
      ui.updateHangoutAmbientButton(
        hangoutAmbientMode,
        resolveHangoutAmbientTrack(hangoutAmbientMode, localEnvironment.weather)
      );
      if (currentScreen === 'play' && !engine.paused && !engine.finished) {
        if (activePlayMode === 'hangout') {
          syncHangoutAmbientAudio(1.0);
        } else {
          sound.setRainAmbient(localEnvironment.weather === 'rainy');
        }
      }
    }
  });

  // Co-op lobby & guest sync state
  let lobbyFlowMode: 'host' | 'guest' = 'host';
  let passcodeSelection: string[] = [];
  let latestGuestNetState: NetWorldSnapshot | null = null;
  let lastGuestSeq = 0;
  let netBroadcastAccum = 0;
  let resultSyncAccum = 0;
  let resultShownForShift = false;
  const guestKeysHeld = new Set<string>();
  let guestAnalogX = 0;
  let guestAnalogY = 0;

  const syncStageSize = () => {
    // Use offsetWidth/offsetHeight (un-transformed logical dimensions) so 90° virtual landscape sizes cleanly!
    const w = stage.offsetWidth || stage.clientWidth || window.innerWidth;
    const h = stage.offsetHeight || stage.clientHeight || window.innerHeight;
    renderer3D.resize(w, h);
    overlay.resize(w, h);
    renderer3D.setTouchControlsActive(touchControls.isTouchActive());
    renderer3D.setVirtualLandscape(touchControls.isVirtualLandscape());
    stage.classList.toggle('has-touch-ui', touchControls.isTouchActive());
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

  const raceTimeout = <T>(p: Promise<T> | void, ms: number): Promise<void> =>
    Promise.race([
      Promise.resolve(p).then(() => undefined).catch(() => undefined),
      new Promise<void>((r) => window.setTimeout(r, ms)),
    ]);

  const enterFullscreen = async (): Promise<boolean> => {
    if (!supportsFullscreenApi()) return false;
    try {
      if (!isFullscreenActive()) {
        if (fsRoot.requestFullscreen) {
          await raceTimeout(fsRoot.requestFullscreen(), 350);
        } else if (fsRoot.webkitRequestFullscreen) {
          await raceTimeout(fsRoot.webkitRequestFullscreen(), 350);
        } else if (fsRoot.msRequestFullscreen) {
          await raceTimeout(fsRoot.msRequestFullscreen(), 350);
        }
      }
      try {
        const ori = screen.orientation as ScreenOrientation & {
          lock?: (orientation: string) => Promise<void>;
        };
        if (ori?.lock) {
          await raceTimeout(ori.lock('landscape'), 250);
        }
      } catch {
        // Orientation lock unsupported — caller checks viewport dimensions & falls back cleanly
      }
      return isFullscreenActive();
    } catch {
      return false;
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

  /** Idempotent transition to Result screen (Host, Guest, or Solo) + local high-sales ranking save! */
  const enterResultScreen = (result: EvaluationResult, role: NetRole, isCoop: boolean) => {
    if (resultShownForShift && currentScreen === 'result') return;
    resultShownForShift = true;
    resultSyncAccum = 0;
    activePlayMode = 'shift';
    sound.stopBgm(0.8);
    sound.stopHangoutAmbient(0.8);
    if (role === 'guest') {
      sound.play('resultFanfare');
    }
    touchControls.resetJoystick();
    pendingOpenPuddingOnArrive = false;
    puddingUi.reset();
    ui.setPauseVisible(false);
    ui.closeCatPicker();
    ui.updateRegisterPanel(null, net.mySlot);
    ui.updateBroadcastBar(null);
    ui.updateMakanaiUi(false, role, 0);

    const diffKey: DifficultyKey = result.difficultyKey || selectedDifficulty;
    const rankOutcome = recordShiftSales(diffKey, result);
    currentScreen = 'result';
    ui.showResult(result, role, isCoop, rankOutcome);
  };

  const babanukiUi = new BabanukiUiController({
    onOpen: () => {
      sound.unlock();
      if (net.role === 'guest') {
        net.sendGuestBabanukiOpen();
      } else {
        engine.openBabanuki(1);
      }
    },
    onJoin: () => {
      sound.unlock();
      if (net.role === 'guest') {
        net.sendGuestBabanukiJoin();
      } else {
        engine.joinBabanuki(1);
      }
    },
    onStartNow: () => {
      sound.unlock();
      if (net.role === 'guest') {
        net.sendGuestBabanukiStartNow();
      } else {
        engine.startBabanukiNow(1);
      }
    },
    onDrawCard: (cardIndex) => {
      sound.unlock();
      if (net.role === 'guest') {
        net.sendGuestBabanukiDraw(cardIndex);
      } else {
        engine.drawBabanukiCard(1, cardIndex);
      }
    },
    onLeave: () => {
      sound.unlock();
      if (net.role === 'guest') {
        net.sendGuestBabanukiLeave();
      } else {
        engine.leaveBabanuki(1);
      }
    },
    onStandUp: () => {
      sound.unlock();
      if (net.role === 'guest') {
        net.sendGuestStandUp();
      } else {
        engine.standUpSlot(1);
      }
    },
  });

  const puddingUi = new PuddingUiController({
    getMakerName: () => {
      const catName = getCatById(selectedCatId).name;
      return net.isMultiplayer() ? `${net.mySlot}P・${catName}` : catName;
    },
    onSound: (key) => {
      sound.unlock();
      sound.play(key);
    },
    onCompleted: (result) => {
      if (net.role === 'guest') {
        net.sendGuestPuddingMade(result.recipe.id, result.recipe.name, result.stock.makerName);
      } else {
        engine.registerMadePudding(1, result.recipe.id, result.recipe.name, result.stock.makerName);
      }
    },
  });

  const tryOpenPuddingIfAtOvenStove = (): boolean => {
    if (
      currentScreen !== 'play' ||
      activePlayMode !== 'hangout' ||
      puddingUi.isOpen() ||
      babanukiUi.isOverlayOpen()
    ) {
      return false;
    }
    const hint =
      net.role === 'guest'
        ? latestGuestNetState?.players.find((p) => p.slot === net.mySlot)?.activeHint ?? null
        : engine.activeHint;
    if (
      hint?.target.kind === 'station' &&
      (hint.target.stationId === 'stove_5' || hint.target.stationId === 'oven')
    ) {
      pendingOpenPuddingOnArrive = false;
      touchControls.resetJoystick();
      engine.clearKeys();
      guestKeysHeld.clear();
      guestAnalogX = 0;
      guestAnalogY = 0;
      puddingUi.open('make');
      return true;
    }
    return false;
  };

  // ---- PeerJS Multiplayer Manager ----
  const net = new MultiplayerManager({
    onStatus: (text, isError) => {
      ui.setLobbyStatus(text, Boolean(isError));
    },
    onLobbyUpdated: (info) => {
      selectedDifficulty = info.difficulty;
      const inActiveSession =
        currentScreen === 'play' || currentScreen === 'menu' || currentScreen === 'result';
      ui.renderWaitingLobby(info, !inActiveSession);
      if (!inActiveSession) {
        currentScreen = 'lobby';
      }
    },
    onStartMenu: (menu, difficulty, playerCount, seasonalEvent) => {
      resultShownForShift = false;
      activePlayMode = 'shift';
      sound.stopHangoutAmbient(1.0);
      currentMenu = menu;
      selectedDifficulty = difficulty;
      activeSeasonalEvent = seasonalEvent ?? null;
      ui.updateMenuBoard(menu, difficulty, activeSeasonalEvent);
      ui.setMenuRoleMode('guest', playerCount);
      currentScreen = 'menu';
      ui.showScreen('menu');
    },
    onStartGame: (menu, difficulty, _playerCount, seasonalEvent) => {
      activePlayMode = 'shift';
      sound.unlock();
      sound.play('get');
      sound.stopHangoutAmbient(1.0);
      sound.startBgm(1.0);
      ui.closeCatPicker();
      ui.closeRankingModal();
      resultShownForShift = false;
      currentMenu = menu;
      selectedDifficulty = difficulty;
      activeSeasonalEvent = seasonalEvent ?? null;
      latestGuestNetState = null;
      lastGuestSeq = 0;
      guestKeysHeld.clear();
      guestAnalogX = 0;
      guestAnalogY = 0;
      ui.clearOrderTickets();
      ui.updateRegisterPanel(null, net.mySlot);
      ui.updateFridgeRightPicker(null, net.mySlot);
      ui.updateBroadcastBar(null);
      ui.updateMakanaiUi(false, 'guest', 0);
      ui.updateMenuBoard(menu, difficulty, activeSeasonalEvent);
      ui.setPlayModeUi('shift', 'guest');
      babanukiUi.reset();
      pendingOpenPuddingOnArrive = false;
      puddingUi.reset();
      renderer3D.resetForNewShift();
      currentScreen = 'play';
      ui.showScreen('play');
      ui.setPauseVisible(false);
      requestAnimationFrame(syncStageSize);
      ui.showToast(`☀️ 営業スタート！あなたは ${net.mySlot}P だにゃ♪`);
    },
    onStartHangout: (playerCount) => {
      activePlayMode = 'hangout';
      userPaused = false;
      sound.unlock();
      sound.play('get');
      sound.stopBgm(1.0);
      ui.closeCatPicker();
      ui.closeRankingModal();
      ui.closeHowtoModal();
      resultShownForShift = false;
      latestGuestNetState = null;
      lastGuestSeq = 0;
      guestKeysHeld.clear();
      guestAnalogX = 0;
      guestAnalogY = 0;
      ui.clearOrderTickets();
      ui.updateRegisterPanel(null, net.mySlot);
      ui.updateBroadcastBar(null);
      ui.updateMakanaiUi(false, 'guest', 0);
      ui.setPlayModeUi('hangout', 'guest');
      babanukiUi.reset();
      pendingOpenPuddingOnArrive = false;
      puddingUi.reset();
      renderer3D.resetForNewShift();
      currentScreen = 'play';
      ui.showScreen('play');
      ui.setPauseVisible(false);
      syncHangoutAmbientAudio(1.0);
      requestAnimationFrame(syncStageSize);
      ui.showToast(`🍵 みんなでまめな食堂くつろぎタイム！（${playerCount}人・あなたは ${net.mySlot}P）`);
    },
    onWorldState: (state) => {
      // Fail-safe result transition from periodic snapshot (guards against dropped one-shot game_result!)
      if (currentScreen === 'play' && (state.phase === 'result' || state.finished) && state.resultData) {
        enterResultScreen(state.resultData, 'guest', true);
        return;
      }
      if (state.seq <= lastGuestSeq) return;
      lastGuestSeq = state.seq;
      latestGuestNetState = state;
      if (state.environment) {
        currentWeatherEnv = state.environment;
        ui.updateWeatherBadges(state.environment);
        if (currentScreen === 'play') {
          if (activePlayMode === 'hangout' || state.mode === 'hangout') {
            activePlayMode = 'hangout';
            syncHangoutAmbientAudio(1.0);
          } else {
            sound.setRainAmbient(state.environment.weather === 'rainy');
          }
        }
      }
      for (const sfx of state.sounds) {
        sound.play(sfx);
      }
      if (state.toast) {
        ui.showToast(state.toast);
      }
    },
    onGameResult: (result) => {
      if (currentScreen === 'play') {
        enterResultScreen(result, 'guest', true);
      }
    },
    onReturnLobby: () => {
      resultShownForShift = false;
      activePlayMode = 'shift';
      sound.stopBgm(0.6);
      sound.stopHangoutAmbient(1.0);
      touchControls.resetJoystick();
      pendingOpenPuddingOnArrive = false;
      puddingUi.reset();
      ui.updateRegisterPanel(null, net.mySlot);
      currentScreen = 'lobby';
      ui.showScreen('lobby');
    },
    onGuestInput: (slot, ix, iy) => {
      engine.setRemotePlayerInput(slot, ix, iy);
    },
    onGuestAction: (slot) => {
      engine.triggerPlayerInteract(slot);
    },
    onGuestClick: (slot, wx, wz) => {
      engine.handlePlayerMapClick(slot, wx, wz);
    },
    onGuestRegisterPay: (slot, amount) => {
      engine.submitRegisterPrice(slot, amount);
    },
    onGuestRegisterClose: (slot) => {
      engine.closeRegisterSession(slot);
    },
    onGuestEmote: (slot, kind) => {
      engine.triggerPlayerEmote(slot, kind);
    },
    onGuestBabanukiOpen: (slot) => {
      engine.openBabanuki(slot);
    },
    onGuestBabanukiJoin: (slot) => {
      engine.joinBabanuki(slot);
    },
    onGuestBabanukiStartNow: (slot) => {
      engine.startBabanukiNow(slot);
    },
    onGuestBabanukiDraw: (slot, cardIndex) => {
      engine.drawBabanukiCard(slot, cardIndex);
    },
    onGuestBabanukiLeave: (slot) => {
      engine.leaveBabanuki(slot);
    },
    onGuestStandUp: (slot) => {
      engine.standUpSlot(slot);
    },
    onGuestFridgePick: (slot, pick) => {
      engine.resolveFridgeRightPick(slot, pick);
    },
    onGuestPuddingMade: (slot, recipeId, name, makerName) => {
      engine.registerMadePudding(slot, recipeId, name, makerName);
    },
    onGuestDisconnected: (slot) => {
      if (currentScreen === 'play' && !engine.finished) {
        engine.removeGuestPlayer(slot);
      } else {
        ui.setLobbyStatus(`${slot}P がお部屋から退出しました`);
      }
    },
    onHostDisconnected: () => {
      activePlayMode = 'shift';
      sound.stopBgm(0.6);
      sound.stopHangoutAmbient(1.0);
      touchControls.resetJoystick();
      pendingOpenPuddingOnArrive = false;
      puddingUi.reset();
      ui.updateRegisterPanel(null, net.mySlot);
      net.leaveRoom();
      ui.showToast('ホストとの接続が切れました。タイトルへ戻ります');
      currentScreen = 'title';
      ui.showScreen('title');
    },
  });

  // ---- Touch Controls + 1-Tap Landscape / Virtual 90° Mode ----
  const touchControls = new TouchControls({
    onMove: (x, y) => {
      if (currentScreen !== 'play' || puddingUi.isOpen()) {
        engine.setAnalogInput(0, 0);
        guestAnalogX = 0;
        guestAnalogY = 0;
        return;
      }
      if (Math.abs(x) > 0.15 || Math.abs(y) > 0.15) {
        pendingOpenPuddingOnArrive = false;
      }
      if (net.role === 'guest') {
        guestAnalogX = x;
        guestAnalogY = y;
      } else if (!engine.paused && !engine.finished) {
        engine.setAnalogInput(x, y);
      } else {
        engine.setAnalogInput(0, 0);
      }
    },
    onAction: () => {
      if (currentScreen !== 'play' || puddingUi.isOpen()) return;
      sound.unlock();
      if (tryOpenPuddingIfAtOvenStove()) return;
      if (net.role === 'guest') {
        net.sendGuestAction();
      } else if (!engine.paused && !engine.finished) {
        engine.triggerKeyboardInteract();
      }
    },
    onOrientationLockChange: (isPortraitBlocked) => {
      if (currentScreen === 'play' && net.role !== 'guest' && !engine.finished) {
        engine.setPaused(isPortraitBlocked || userPaused);
      }
      if (!isPortraitBlocked && currentScreen === 'play') {
        requestAnimationFrame(syncStageSize);
      }
    },
    onVirtualLandscapeChange: (active) => {
      renderer3D.setVirtualLandscape(active);
      requestAnimationFrame(syncStageSize);
      window.setTimeout(syncStageSize, 80);
    },
    onTryNativeFullscreen: async () => {
      sound.unlock();
      return enterFullscreen();
    },
  });

  stage.addEventListener('contextmenu', (e) => e.preventDefault());

  ui.setAssetStatus('島ねこ13匹をお迎え中…', false);

  const handleSelectPlayerCat = (catId: string) => {
    sound.unlock();
    sound.play('catMeow');
    selectedCatId = catId;
    savePlayerCatId(catId);
    ui.updateSelectedCatPreviews(catId);
    if (net.isMultiplayer()) {
      net.setLocalCat(catId);
    }
  };

  try {
    await loadAllCatSprites();
    renderer3D.initCharacterStands();
    ui.populateTitleCastPreview();
    ui.initCatPicker(selectedCatId, handleSelectPlayerCat);
    ui.setOnLobbySelfCardClick(() => {
      sound.unlock();
      sound.play('orderPop');
      ui.openCatPicker(selectedCatId);
    });
    ui.setAssetStatus('全13匹の島ねこ準備OK！いつでも開店できます🐾', true);
  } catch (err) {
    console.error(err);
    ui.setAssetStatus('一部画像の読み込みに失敗しました。再読み込みをお試しください。', true);
  }

  document.getElementById('btn-open-cat-picker-title')?.addEventListener('click', () => {
    sound.unlock();
    sound.play('orderPop');
    ui.openCatPicker(selectedCatId);
  });

  document.getElementById('btn-open-cat-picker-lobby')?.addEventListener('click', () => {
    sound.unlock();
    sound.play('orderPop');
    ui.openCatPicker(selectedCatId);
  });

  document.getElementById('btn-open-ranking-title')?.addEventListener('click', () => {
    sound.unlock();
    sound.play('orderPop');
    ui.openRankingModal(selectedDifficulty);
  });

  engine.setCallbacks(
    (msg) => ui.showToast(msg),
    (result) => {
      if (net.role === 'host') {
        // Send BOTH dedicated GAME_RESULT and a 'result'-phase world_state snapshot immediately!
        net.broadcastGameResult(result);
        net.broadcastWorldState(engine.buildNetSnapshot());
      }
      enterResultScreen(result, net.role, net.isMultiplayer());
    }
  );

  const primeAudioOnce = () => {
    sound.unlock();
  };
  window.addEventListener('pointerdown', primeAudioOnce, { passive: true, once: true });

  // ---- Title Screen Mode Toggle (Solo vs Co-op) ----
  const tabSolo = document.getElementById('tab-mode-solo');
  const tabCoop = document.getElementById('tab-mode-coop');
  const panelSolo = document.getElementById('panel-mode-solo');
  const panelCoop = document.getElementById('panel-mode-coop');

  tabSolo?.addEventListener('click', () => {
    sound.unlock();
    sound.play('orderPop');
    tabSolo.classList.add('mode-tab-active');
    tabCoop?.classList.remove('mode-tab-active');
    panelSolo?.classList.remove('hidden');
    panelCoop?.classList.add('hidden');
  });

  tabCoop?.addEventListener('click', () => {
    sound.unlock();
    sound.play('orderPop');
    tabCoop.classList.add('mode-tab-active');
    tabSolo?.classList.remove('mode-tab-active');
    panelCoop?.classList.remove('hidden');
    panelSolo?.classList.add('hidden');
  });

  // ---- Co-op Passcode Picker & Lobby Events ----
  ui.initIngredientGrid((ingId) => {
    sound.unlock();
    sound.play('orderPop');
    if (passcodeSelection.length >= 3) return;
    passcodeSelection.push(ingId);
    ui.renderPasscodeSlots(passcodeSelection);
  });

  document.getElementById('btn-coop-host')?.addEventListener('click', () => {
    sound.unlock();
    sound.play('orderPop');
    lobbyFlowMode = 'host';
    passcodeSelection = pickRandomPasscode();
    ui.setLobbyStatus('');
    ui.showLobbyPasscodeStep('host', passcodeSelection);
    currentScreen = 'lobby';
  });

  document.getElementById('btn-coop-guest')?.addEventListener('click', () => {
    sound.unlock();
    sound.play('orderPop');
    lobbyFlowMode = 'guest';
    passcodeSelection = [];
    ui.setLobbyStatus('');
    ui.showLobbyPasscodeStep('guest', passcodeSelection);
    currentScreen = 'lobby';
  });

  document.getElementById('btn-pass-clear')?.addEventListener('click', () => {
    sound.play('orderPop');
    passcodeSelection = [];
    ui.setLobbyStatus('');
    ui.renderPasscodeSlots(passcodeSelection);
  });

  document.getElementById('btn-pass-random')?.addEventListener('click', () => {
    sound.play('orderPop');
    passcodeSelection = pickRandomPasscode();
    ui.setLobbyStatus('');
    ui.renderPasscodeSlots(passcodeSelection);
  });

  document.getElementById('btn-pass-submit')?.addEventListener('click', () => {
    if (passcodeSelection.length < 3) return;
    sound.unlock();
    sound.play('get');
    if (lobbyFlowMode === 'host') {
      net.createRoom(passcodeSelection, selectedDifficulty, selectedCatId);
    } else {
      net.joinRoom(passcodeSelection, selectedCatId);
    }
  });

  // Lobby Difficulty Selector (Host)
  const lobbyDiffBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-lobby-diff]'));
  lobbyDiffBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      if (net.role !== 'host') return;
      sound.play('orderPop');
      selectedDifficulty = (btn.dataset.lobbyDiff as DifficultyKey) || 'normal';
      net.setHostDifficulty(selectedDifficulty);
    });
  });

  document.getElementById('btn-lobby-start')?.addEventListener('click', () => {
    if (net.role !== 'host') return;
    sound.unlock();
    sound.play('orderPop');
    currentMenu = generateDailyMenu();
    activeSeasonalEvent = localSeasonalEvent;
    ui.updateMenuBoard(currentMenu, selectedDifficulty, activeSeasonalEvent);
    ui.setMenuRoleMode('host', net.getActiveSlots().length);
    net.broadcastStartMenu(currentMenu, selectedDifficulty, activeSeasonalEvent);
    currentScreen = 'menu';
    ui.showScreen('menu');
  });

  /** Start "まめな食堂で過ごすモード" (Solo OR Host Co-op 1..4P!) */
  const startHangoutGameplay = () => {
    if (net.role === 'guest') return;
    activePlayMode = 'hangout';
    currentWeatherEnv = localEnvironment;
    userPaused = false;
    resultShownForShift = false;

    // Unlock audio & start weather ambient inside the tap/click event for iOS/Android autoplay safety
    sound.unlock();
    sound.play('get');
    sound.stopBgm(1.0);

    if (touchControls.isTouchActive() && supportsFullscreenApi() && !isFullscreenActive()) {
      void enterFullscreen();
    }

    ui.closeCatPicker();
    ui.closeRankingModal();
    ui.closeHowtoModal();
    ui.clearOrderTickets();
    ui.updateRegisterPanel(null, 1);
    ui.updateBroadcastBar(null);
    ui.updateMakanaiUi(false, net.role, 0);
    ui.setPlayModeUi('hangout', net.role);
    babanukiUi.reset();
    pendingOpenPuddingOnArrive = false;
    puddingUi.reset();

    engine.setEnvironment(localEnvironment);
    renderer3D.setEnvironment(localEnvironment);
    ui.updateWeatherBadges(localEnvironment);

    const activeSlots = net.getActiveSlots();
    const slotCatIds = net.role === 'host' ? net.getSlotCatIds() : { 1: selectedCatId };
    engine.startHangout(currentMenu, activeSlots, slotCatIds);
    if (touchControls.isPortraitBlocked()) {
      engine.setPaused(true);
    }
    renderer3D.resetForNewShift();

    if (net.role === 'host') {
      net.broadcastStartHangout();
    }

    currentScreen = 'play';
    ui.showScreen('play');
    ui.setPauseVisible(false);
    syncHangoutAmbientAudio(1.0);
    requestAnimationFrame(syncStageSize);
    ui.showToast(
      activeSlots.length > 1
        ? `🍵 みんなでまめな食堂で過ごそう！（${activeSlots.length}人）お茶・みかん・ババ抜きが楽しめるよ♪`
        : '🍵 まめな食堂でくつろぎタイム！椅子に座ってお茶・みかん・ババ抜きを楽しもう♪'
    );
  };

  document.getElementById('btn-lobby-hangout')?.addEventListener('click', () => {
    if (net.role !== 'host') return;
    startHangoutGameplay();
  });

  document.getElementById('btn-to-hangout-solo')?.addEventListener('click', () => {
    net.leaveRoom();
    startHangoutGameplay();
  });

  document.getElementById('btn-makanai-hangout')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (net.role === 'guest') return;
    startHangoutGameplay();
  });

  document.getElementById('btn-result-hangout')?.addEventListener('click', () => {
    if (net.role === 'guest') return;
    startHangoutGameplay();
  });
  document.getElementById('btn-result-hangout-2')?.addEventListener('click', () => {
    if (net.role === 'guest') return;
    startHangoutGameplay();
  });

  document.getElementById('btn-back-from-menu')?.addEventListener('click', () => {
    if (net.role === 'guest') return;
    sound.play('orderPop');
    ui.closeHowtoModal();
    if (net.role === 'host') {
      net.broadcastReturnLobby();
      currentScreen = 'lobby';
      ui.showScreen('lobby');
    } else {
      currentScreen = 'title';
      ui.showScreen('title');
    }
  });

  document.getElementById('btn-hangout-to-shift')?.addEventListener('click', () => {
    if (net.role === 'guest') return;
    activePlayMode = 'shift';
    sound.unlock();
    sound.play('orderPop');
    sound.stopHangoutAmbient(1.0);
    sound.stopBgm(0.6);
    babanukiUi.reset();
    pendingOpenPuddingOnArrive = false;
    puddingUi.reset();
    currentMenu = generateDailyMenu();
    activeSeasonalEvent = localSeasonalEvent;
    ui.updateMenuBoard(currentMenu, selectedDifficulty, activeSeasonalEvent);
    ui.setMenuRoleMode(net.role, net.getActiveSlots().length);
    if (net.role === 'host') {
      net.broadcastStartMenu(currentMenu, selectedDifficulty, activeSeasonalEvent);
    }
    currentScreen = 'menu';
    ui.showScreen('menu');
  });

  const leaveLobbyToTitle = () => {
    activePlayMode = 'shift';
    sound.stopBgm(0.6);
    sound.stopHangoutAmbient(1.0);
    net.leaveRoom();
    currentScreen = 'title';
    ui.showScreen('title');
  };

  document.getElementById('btn-lobby-back')?.addEventListener('click', leaveLobbyToTitle);
  document.getElementById('btn-lobby-leave')?.addEventListener('click', leaveLobbyToTitle);

  // ---- Solo Difficulty Selector & Menu Navigation ----
  const diffButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.diff-card'));
  diffButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.unlock();
      sound.play('orderPop');
      selectedDifficulty = (btn.dataset.difficulty as DifficultyKey) || 'normal';
      diffButtons.forEach((b) => b.classList.toggle('diff-selected', b === btn));
    });
  });

  document.getElementById('btn-to-menu')?.addEventListener('click', () => {
    sound.unlock();
    sound.play('orderPop');
    net.leaveRoom();
    currentMenu = generateDailyMenu();
    activeSeasonalEvent = localSeasonalEvent;
    ui.updateMenuBoard(currentMenu, selectedDifficulty, activeSeasonalEvent);
    ui.setMenuRoleMode('solo', 1);
    currentScreen = 'menu';
    ui.showScreen('menu');
  });

  document.getElementById('btn-reroll-menu')?.addEventListener('click', () => {
    if (net.role === 'guest') return;
    sound.unlock();
    sound.play('orderPop');
    currentMenu = generateDailyMenu();
    ui.updateMenuBoard(currentMenu, selectedDifficulty, activeSeasonalEvent);
    if (net.role === 'host') {
      net.broadcastStartMenu(currentMenu, selectedDifficulty, activeSeasonalEvent);
    }
  });

  // Start 5-minute shift (Solo or Host Co-op!)
  const startGameplay = () => {
    if (net.role === 'guest') return;
    activePlayMode = 'shift';
    currentWeatherEnv = localEnvironment;
    sound.unlock();
    sound.play('get');
    sound.stopHangoutAmbient(1.0);
    sound.startBgm(1.0);

    if (touchControls.isTouchActive() && supportsFullscreenApi() && !isFullscreenActive()) {
      void enterFullscreen();
    }

    userPaused = false;
    resultShownForShift = false;
    ui.closeCatPicker();
    ui.closeRankingModal();
    ui.closeHowtoModal();
    ui.clearOrderTickets();
    ui.updateRegisterPanel(null, 1);
    ui.updateFridgeRightPicker(null, 1);
    ui.updateBroadcastBar(null);
    ui.updateMakanaiUi(false, net.role, 0);
    ui.setPlayModeUi('shift', net.role);
    babanukiUi.reset();
    pendingOpenPuddingOnArrive = false;
    puddingUi.reset();
    activeSeasonalEvent = localSeasonalEvent;
    ui.updateMenuBoard(currentMenu, selectedDifficulty, activeSeasonalEvent);
    engine.setEnvironment(localEnvironment);
    renderer3D.setEnvironment(localEnvironment);
    ui.updateWeatherBadges(localEnvironment);
    sound.setRainAmbient(localEnvironment.weather === 'rainy');
    const activeSlots = net.getActiveSlots();
    const slotCatIds = net.role === 'host' ? net.getSlotCatIds() : { 1: selectedCatId };
    engine.startNewShift(
      selectedDifficulty,
      currentMenu,
      activeSlots,
      slotCatIds,
      activeSeasonalEvent
    );
    if (touchControls.isPortraitBlocked()) {
      engine.setPaused(true);
    }
    renderer3D.resetForNewShift();

    if (net.role === 'host') {
      net.broadcastStartGame(currentMenu, selectedDifficulty, activeSeasonalEvent);
    }

    currentScreen = 'play';
    ui.showScreen('play');
    ui.setPauseVisible(false);
    requestAnimationFrame(syncStageSize);
    ui.showToast(
      activeSlots.length >= 3
        ? `☀️ ${activeSlots.length}人特別営業スタート！レジ会計（地元500円／通常800円）もみんなで担当にゃ💰`
        : activeSlots.length > 1
          ? `☀️ みんなで営業スタート！（${activeSlots.length}人協力・あなたは1P）`
          : '☀️ のれんを出しました！まめな食堂ランチ営業スタート♪'
    );
  };

  document.getElementById('btn-start-game')?.addEventListener('click', startGameplay);

  // Result buttons (shared across Page 1 Summary & Page 2 Staff Awards!)
  const handleResultRetry = () => {
    if (net.role === 'guest') return;
    sound.unlock();
    sound.play('orderPop');
    resultShownForShift = false;
    currentMenu = generateDailyMenu();
    activeSeasonalEvent = localSeasonalEvent;
    ui.updateMenuBoard(currentMenu, selectedDifficulty, activeSeasonalEvent);
    ui.setMenuRoleMode(net.role, net.getActiveSlots().length);
    if (net.role === 'host') {
      net.broadcastStartMenu(currentMenu, selectedDifficulty, activeSeasonalEvent);
    }
    currentScreen = 'menu';
    ui.showScreen('menu');
  };

  const handleResultLobby = () => {
    if (net.role !== 'host') return;
    sound.play('orderPop');
    resultShownForShift = false;
    net.broadcastReturnLobby();
    currentScreen = 'lobby';
    ui.showScreen('lobby');
  };

  const backToTitle = () => {
    activePlayMode = 'shift';
    sound.stopBgm(0.8);
    sound.stopHangoutAmbient(1.0);
    userPaused = false;
    resultShownForShift = false;
    touchControls.resetJoystick();
    ui.updateRegisterPanel(null, net.mySlot);
    ui.updateBroadcastBar(null);
    ui.updateMakanaiUi(false, 'solo', 0);
    ui.setPlayModeUi('shift', 'solo');
    babanukiUi.reset();
    pendingOpenPuddingOnArrive = false;
    puddingUi.reset();
    currentWeatherEnv = localEnvironment;
    ui.updateWeatherBadges(localEnvironment);
    net.leaveRoom();
    engine.setPaused(true);
    currentScreen = 'title';
    ui.setPauseVisible(false);
    ui.showScreen('title');
  };

  document.getElementById('btn-retry')?.addEventListener('click', handleResultRetry);
  document.getElementById('btn-retry-2')?.addEventListener('click', handleResultRetry);
  document.getElementById('btn-result-lobby')?.addEventListener('click', handleResultLobby);
  document.getElementById('btn-result-lobby-2')?.addEventListener('click', handleResultLobby);
  document.getElementById('btn-back-title')?.addEventListener('click', backToTitle);
  document.getElementById('btn-back-title-2')?.addEventListener('click', backToTitle);
  document.getElementById('btn-quit-title')?.addEventListener('click', backToTitle);
  document.getElementById('btn-hangout-title')?.addEventListener('click', backToTitle);

  // Top-right play HUD buttons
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

  // Hangout Mode ambient sound toggle (自動（実際の天気） → 波の音 → 雨の音)
  const hangoutAmbientBtn = document.getElementById('btn-hangout-ambient');
  hangoutAmbientBtn?.addEventListener('pointerdown', (e) => e.stopPropagation());
  hangoutAmbientBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    sound.unlock();
    const order: HangoutAmbientMode[] = ['auto', 'wave', 'rain'];
    const nextIdx = (order.indexOf(hangoutAmbientMode) + 1) % order.length;
    hangoutAmbientMode = order[nextIdx];
    syncHangoutAmbientAudio(1.0);
  });

  const togglePause = () => {
    if (currentScreen !== 'play') return;
    if (net.role === 'guest') {
      userPaused = !userPaused;
      ui.setPauseVisible(userPaused);
      document.getElementById('btn-finish-early')?.classList.add('hidden');
      return;
    }
    if (engine.finished) return;
    document.getElementById('btn-finish-early')?.classList.remove('hidden');
    userPaused = !userPaused;
    engine.setPaused(userPaused || touchControls.isPortraitBlocked());
    ui.setPauseVisible(userPaused);
    if (activePlayMode === 'hangout') {
      if (userPaused) {
        touchControls.resetJoystick();
        sound.stopHangoutAmbient(0.35);
      } else {
        syncHangoutAmbientAudio(0.6);
      }
      return;
    }
    if (userPaused) {
      touchControls.resetJoystick();
      sound.pauseBgm();
      sound.setRainAmbient(false);
    } else {
      sound.resumeBgm();
      sound.setRainAmbient(engine.environment.weather === 'rainy');
    }
  };

  document.getElementById('btn-pause')?.addEventListener('click', togglePause);
  document.getElementById('btn-resume')?.addEventListener('click', togglePause);
  document.getElementById('btn-finish-early')?.addEventListener('click', () => {
    if (net.role === 'guest') return;
    userPaused = false;
    ui.setPauseVisible(false);
    sound.resumeBgm();
    engine.finishShiftNow();
  });

  // Makanai Time "リザルトへ進む ▶" button (Solo & Host)
  const skipMakanaiBtn = document.getElementById('btn-skip-makanai');
  skipMakanaiBtn?.addEventListener('pointerdown', (e) => e.stopPropagation());
  skipMakanaiBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (net.role === 'guest') return;
    sound.unlock();
    engine.finishMakanaiNow();
  });

  // ---- Cat Meow Emote Actions (1: にゃー / 2: ごろごろ / 3: ぺこり) ----
  const triggerLocalEmote = (kind: CatEmoteKind) => {
    if (currentScreen !== 'play') return;
    const now = performance.now();
    if (now < localEmoteCooldownUntil) return;
    sound.unlock();
    if (net.role === 'guest') {
      localEmoteCooldownUntil = now + 1500;
      ui.setEmoteCooldownVisual(true);
      window.setTimeout(() => ui.setEmoteCooldownVisual(false), 1500);
      net.sendGuestEmote(kind);
    } else {
      if (engine.triggerPlayerEmote(1, kind)) {
        localEmoteCooldownUntil = now + 1500;
        ui.setEmoteCooldownVisual(true);
        window.setTimeout(() => ui.setEmoteCooldownVisual(false), 1500);
      }
    }
  };

  const emoteBarEl = document.getElementById('emote-bar');
  emoteBarEl?.addEventListener('pointerdown', (e) => e.stopPropagation());
  Array.from(document.querySelectorAll<HTMLButtonElement>('.emote-btn')).forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const kind = btn.dataset.emote as CatEmoteKind | undefined;
      if (kind === 'meow' || kind === 'purr' || kind === 'bow') {
        triggerLocalEmote(kind);
      }
    });
  });

  // ---- 3-Player Register Checkout Panel Controls (Host & Guest synced!) ----
  const isLocalRegisterOpen = (): boolean => {
    if (currentScreen !== 'play') return false;
    if (net.role === 'guest') {
      return Boolean(
        latestGuestNetState?.registerSession &&
          latestGuestNetState.registerSession.operatorSlot === net.mySlot
      );
    }
    return Boolean(
      engine.activeRegisterSession && engine.activeRegisterSession.operatorSlot === 1
    );
  };

  const submitLocalRegisterPay = (amount: 500 | 800) => {
    sound.unlock();
    if (net.role === 'guest') {
      net.sendGuestRegisterPay(amount);
    } else {
      engine.submitRegisterPrice(1, amount);
    }
  };

  const closeLocalRegister = () => {
    if (net.role === 'guest') {
      net.sendGuestRegisterClose();
    } else {
      engine.closeRegisterSession(1);
    }
  };

  const regPanelEl = document.getElementById('register-panel');
  regPanelEl?.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
  });
  document.getElementById('btn-reg-800')?.addEventListener('click', (e) => {
    e.stopPropagation();
    submitLocalRegisterPay(800);
  });
  document.getElementById('btn-reg-500')?.addEventListener('click', (e) => {
    e.stopPropagation();
    submitLocalRegisterPay(500);
  });
  document.getElementById('btn-reg-close')?.addEventListener('click', (e) => {
    e.stopPropagation();
    closeLocalRegister();
  });

  // ---- Rightmost Fridge Choice Picker (Seasonal Event / Cake / Homemade Pudding!) ----
  const pickRightFridge = (pick: 'event' | 'cake' | 'pudding' | 'cancel') => {
    sound.unlock();
    if (net.role === 'guest') {
      net.sendGuestFridgePick(pick);
    } else {
      engine.resolveFridgeRightPick(1, pick);
    }
  };
  document.getElementById('fridge-right-picker')?.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
  });
  document.getElementById('btn-fridge-pick-event')?.addEventListener('click', (e) => {
    e.stopPropagation();
    pickRightFridge('event');
  });
  document.getElementById('btn-fridge-pick-cake')?.addEventListener('click', (e) => {
    e.stopPropagation();
    pickRightFridge('cake');
  });
  document.getElementById('btn-fridge-pick-pudding')?.addEventListener('click', (e) => {
    e.stopPropagation();
    pickRightFridge('pudding');
  });
  document.getElementById('btn-fridge-pick-close')?.addEventListener('click', (e) => {
    e.stopPropagation();
    pickRightFridge('cancel');
  });

  // Keyboard controls (Solo, Host, AND Guest!)
  window.addEventListener('keydown', (e) => {
    if (ui.isHowtoModalOpen() && e.code === 'Escape') {
      e.preventDefault();
      ui.closeHowtoModal();
      return;
    }
    if (ui.isRankingModalOpen() && e.code === 'Escape') {
      e.preventDefault();
      ui.closeRankingModal();
      return;
    }
    if (ui.isCatPickerOpen() && e.code === 'Escape') {
      e.preventDefault();
      ui.closeCatPicker();
      return;
    }
    if (currentScreen !== 'play') return;

    if (puddingUi.isOpen()) {
      if (e.code === 'Escape') {
        e.preventDefault();
        puddingUi.close();
      }
      return;
    }

    if (babanukiUi.isOverlayOpen() && e.code === 'Escape') {
      e.preventDefault();
      if (net.role === 'guest') {
        net.sendGuestBabanukiLeave();
      } else {
        engine.leaveBabanuki(1);
      }
      return;
    }

    // Register panel keyboard shortcuts when local player has register open
    if (isLocalRegisterOpen()) {
      if (e.code === 'Escape') {
        e.preventDefault();
        closeLocalRegister();
        return;
      }
      if ((e.code === 'Digit1' || e.code === 'Numpad1') && !e.repeat) {
        e.preventDefault();
        submitLocalRegisterPay(800);
        return;
      }
      if ((e.code === 'Digit2' || e.code === 'Numpad2') && !e.repeat) {
        e.preventDefault();
        submitLocalRegisterPay(500);
        return;
      }
    }

    // Cat Emote keyboard shortcuts (1 / 2 / 3) when register panel is NOT open (works in Play & Makanai!)
    if (!isLocalRegisterOpen() && !e.repeat) {
      if (e.code === 'Digit1' || e.code === 'Numpad1') {
        e.preventDefault();
        triggerLocalEmote('meow');
        return;
      }
      if (e.code === 'Digit2' || e.code === 'Numpad2') {
        e.preventDefault();
        triggerLocalEmote('purr');
        return;
      }
      if (e.code === 'Digit3' || e.code === 'Numpad3') {
        e.preventDefault();
        triggerLocalEmote('bow');
        return;
      }
    }

    if (e.code === 'Escape' || e.code === 'KeyP') {
      e.preventDefault();
      togglePause();
      return;
    }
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

    if (net.role === 'guest') {
      if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat) {
        sound.unlock();
        if (tryOpenPuddingIfAtOvenStove()) return;
        net.sendGuestAction();
        return;
      }
      pendingOpenPuddingOnArrive = false;
      guestKeysHeld.add(e.code);
      return;
    }

    if (engine.paused || engine.finished) return;
    if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat) {
      sound.unlock();
      if (tryOpenPuddingIfAtOvenStove()) return;
      engine.triggerKeyboardInteract();
      return;
    }
    pendingOpenPuddingOnArrive = false;
    engine.setKeyState(e.code, true);
  });

  window.addEventListener('keyup', (e) => {
    engine.setKeyState(e.code, false);
    guestKeysHeld.delete(e.code);
  });

  window.addEventListener('blur', () => {
    engine.clearKeys();
    guestKeysHeld.clear();
    guestAnalogX = 0;
    guestAnalogY = 0;
    touchControls.resetJoystick();
  });

  // Three.js Raycaster pointer click / tap movement & smart interact
  canvas.addEventListener('pointerdown', (e) => {
    if (currentScreen !== 'play' || puddingUi.isOpen()) return;
    if (net.role !== 'guest' && (engine.paused || engine.finished)) return;
    e.preventDefault();
    sound.unlock();
    document.getElementById('menu-popover')?.classList.add('hidden');
    const world = renderer3D.screenToWorld(e.clientX, e.clientY);
    if (!world) return;

    // In Hangout Mode, clicking stove_5 or oven opens the Pudding Mini-Game locally once in range
    if (activePlayMode === 'hangout' && !babanukiUi.isOverlayOpen()) {
      const clickedPuddingStation = STATIONS.some(
        (st) =>
          (st.type === 'stove' || st.type === 'oven') &&
          world.x >= st.x - 0.25 &&
          world.x <= st.x + st.w + 0.25 &&
          world.y >= st.y - 0.25 &&
          world.y <= st.y + st.h + 0.25
      );
      if (clickedPuddingStation) {
        if (tryOpenPuddingIfAtOvenStove()) return;
        pendingOpenPuddingOnArrive = true;
      } else {
        pendingOpenPuddingOnArrive = false;
      }
    } else {
      pendingOpenPuddingOnArrive = false;
    }

    if (net.role === 'guest') {
      net.sendGuestClick(world.x, world.y);
    } else {
      engine.handleMapClick(world.x, world.y);
    }
  });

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

  /** Convert Host NetWorldSnapshot into renderable GameSnapshot on Guest clients */
  const buildGuestSnapshot = (st: NetWorldSnapshot, localSlot: PlayerSlot): GameSnapshot => {
    const players: PlayerEntity[] = st.players.map((np) => ({
      slot: np.slot,
      catId: np.catId || DEFAULT_PLAYER_CAT_ID,
      active: np.active,
      x: np.x,
      y: np.y,
      vx: 0,
      vy: 0,
      inputX: 0,
      inputY: 0,
      facing: np.facing,
      animTime: np.animTime,
      isMoving: np.isMoving,
      carry: np.carry,
      memos: np.memos,
      path: [],
      pendingInteractTarget: null,
      busyAction: np.busyAction,
      activeHint: np.activeHint,
      emote: np.emote ?? null,
      emoteCooldown: 0,
      footstepAccum: 0,
      seated: np.seated ?? null,
      speechText: np.speechText ?? null,
      speechTimer: np.speechText ? 1 : 0,
    }));
    const localPlayer =
      players.find((p) => p.slot === localSlot) ??
      players[0] ?? {
        slot: localSlot,
        catId: selectedCatId,
        active: true,
        x: 11,
        y: 23,
        vx: 0,
        vy: 0,
        inputX: 0,
        inputY: 0,
        facing: 1,
        animTime: 0,
        isMoving: false,
        carry: { kind: 'empty' },
        memos: [],
        path: [],
        pendingInteractTarget: null,
        busyAction: null,
        activeHint: null,
        emote: null,
        emoteCooldown: 0,
        footstepAccum: 0,
        seated: null,
        speechText: null,
        speechTimer: 0,
      };

    const chef: ChefEntity = {
      x: st.chef.x,
      y: st.chef.y,
      facing: st.chef.facing,
      state: st.chef.state,
      path: st.chef.isWalking ? [{ x: st.chef.x, y: st.chef.y }] : [],
      activeOrderId: null,
      activeCustomerUid: null,
      actionTimer: 0,
      animTime: st.chef.animTime,
      bubbleText: st.chef.bubbleText,
      bubbleTimer: st.chef.bubbleText ? 1 : 0,
    };

    const customers: CustomerEntity[] = st.customers.map((nc) => ({
      uid: nc.uid,
      catId: nc.catId,
      tableId: nc.tableId,
      seatIndex: 0,
      x: nc.x,
      y: nc.y,
      facing: nc.facing,
      state: nc.state,
      resumeState: 'waiting_tea',
      menuChoice: nc.menuChoice,
      cafeOrder: nc.cafeOrder ?? null,
      cafeBonusYen: 0,
      path: nc.isWalking ? [{ x: nc.x, y: nc.y }] : [],
      stateTimer: nc.stateTimer,
      idleTimer: 0,
      animTime: nc.animTime,
      bubbleText: nc.bubbleText,
      bubbleTimer: nc.bubbleText ? 1 : 0,
      carryKind: nc.carryKind ?? 'none',
      hadAnyDistraction: false,
      selfCleanupSinkId: null,
      selfCleanupWaitTimer: 0,
      isLocalResident: nc.isLocalResident,
      registerLineId: nc.registerLineId,
      registerArrivedAt: 0,
      seatedAt: 0,
      teaServedAt: 0,
      orderReadyAt: 0,
      orderTakenAt: 0,
      foodServedAt: 0,
      registerQueueSlot: -1,
      hadDistractionThisWait: false,
    }));

    const metrics = createEmptyMetrics();
    metrics.mealsServed = st.mealsServed;
    metrics.checkoutsCompleted = st.checkoutsCompleted;
    metrics.totalSalesYen = st.totalSalesYen;
    metrics.localSelfCleanupsCompleted = st.localSelfCleanupsCompleted ?? 0;

    return {
      mode: st.mode ?? 'shift',
      phase: st.phase,
      elapsedSec: st.elapsedSec,
      remainingSec: st.remainingSec,
      makanaiRemainingSec: st.makanaiRemainingSec ?? 0,
      clockText: st.clockText,
      isLastOrder: st.isLastOrder,
      paused: st.paused,
      finished: st.finished,
      difficulty: DIFFICULTIES[selectedDifficulty],
      menu: currentMenu,
      environment: st.environment ?? localEnvironment,
      neighborVisitor: st.neighborVisitor ?? null,
      placedGifts: st.placedGifts ?? [],
      activeBroadcast: st.activeBroadcast ?? null,
      activeSeasonalEvent: st.activeSeasonalEvent ?? activeSeasonalEvent,
      fridgeRightPrompt: st.fridgeRightPrompt ?? null,
      puddingStock: st.puddingStock ?? null,
      hangout: st.hangout ?? null,
      player: localPlayer,
      players,
      chef,
      customers,
      tables: st.tables,
      trays: st.trays,
      chefOrders: st.chefOrders,
      effects: st.effects,
      metrics,
      activeHint: localPlayer.activeHint,
      playerRegisterMode: st.playerRegisterMode,
      registerSession: st.registerSession,
    };
  };

  // Main 60fps loop
  let lastTs = performance.now();
  let hudAccum = 0;

  const frame = (ts: number) => {
    // Always schedule next frame first so an unexpected error can never permanently freeze the loop
    requestAnimationFrame(frame);

    const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
    lastTs = ts;

    // While Host is on Result screen, periodically re-sync 'result' snapshot so Guests never miss time-up!
    if (currentScreen === 'result' && net.role === 'host' && engine.finished && engine.lastResult) {
      resultSyncAccum += dt;
      if (resultSyncAccum >= 0.6) {
        resultSyncAccum = 0;
        net.broadcastWorldState(engine.buildNetSnapshot());
      }
      return;
    }

    if (currentScreen !== 'play') return;

    try {
      if (puddingUi.isOpen()) {
        puddingUi.tick(dt);
      }

      if (net.role === 'guest') {
        // Compute local guest movement vector (keyboard or virtual joystick) & send at ~25Hz
        let gx = 0;
        let gy = 0;
        if (!puddingUi.isOpen()) {
          if (guestKeysHeld.has('KeyW') || guestKeysHeld.has('ArrowUp')) gy -= 1;
          if (guestKeysHeld.has('KeyS') || guestKeysHeld.has('ArrowDown')) gy += 1;
          if (guestKeysHeld.has('KeyA') || guestKeysHeld.has('ArrowLeft')) gx -= 1;
          if (guestKeysHeld.has('KeyD') || guestKeysHeld.has('ArrowRight')) gx += 1;
          if (gx === 0 && gy === 0 && (Math.abs(guestAnalogX) > 0.12 || Math.abs(guestAnalogY) > 0.12)) {
            gx = guestAnalogX;
            gy = guestAnalogY;
          }
        }
        net.sendGuestInput(gx, gy);

        if (latestGuestNetState) {
          if (pendingOpenPuddingOnArrive) {
            tryOpenPuddingIfAtOvenStove();
          }
          const guestSnap = buildGuestSnapshot(latestGuestNetState, net.mySlot);
          const projected = renderer3D.render(dt, ts / 1000, guestSnap, net.mySlot, true);
          overlay.render(projected, ts / 1000);

          hudAccum += dt;
          if (hudAccum >= 0.08) {
            hudAccum = 0;
            ui.updateHud(guestSnap);
            ui.updateRegisterPanel(guestSnap.registerSession, net.mySlot);
            ui.updateFridgeRightPicker(guestSnap.fridgeRightPrompt, net.mySlot);
            ui.updateBroadcastBar(guestSnap.activeBroadcast);
            ui.updateMakanaiUi(
              guestSnap.phase === 'makanai',
              'guest',
              guestSnap.makanaiRemainingSec
            );
            babanukiUi.update(
              guestSnap.mode === 'hangout',
              guestSnap.hangout?.babanuki ?? null,
              guestSnap.player,
              guestSnap.players,
              net.mySlot
            );
            touchControls.updateActionHint(guestSnap.activeHint, Boolean(guestSnap.player.busyAction));
          }
        }
      } else {
        // Solo or Host (authoritative simulation)
        engine.update(dt);
        const snap = engine.getSnapshot(1);
        if (pendingOpenPuddingOnArrive) {
          tryOpenPuddingIfAtOvenStove();
        }
        const projected = renderer3D.render(dt, ts / 1000, snap, 1, false);
        overlay.render(projected, ts / 1000);

        // Broadcast Host state to Guests at ~19–20Hz (per-slot private Babanuki hands in Hangout mode!)
        if (net.role === 'host') {
          netBroadcastAccum += dt;
          if (netBroadcastAccum >= 0.052) {
            netBroadcastAccum = 0;
            const guestSlots = net.getActiveSlots().filter((s) => s !== 1);
            if (guestSlots.length > 0) {
              if (engine.mode === 'hangout') {
                net.broadcastWorldStatesPerSlot(engine.buildNetSnapshotsForSlots(guestSlots));
              } else {
                net.broadcastWorldState(engine.buildNetSnapshot());
              }
            }
          }
        }

        hudAccum += dt;
        if (hudAccum >= 0.08) {
          hudAccum = 0;
          ui.updateHud(snap);
          ui.updateRegisterPanel(snap.registerSession, 1);
          ui.updateFridgeRightPicker(snap.fridgeRightPrompt, 1);
          ui.updateBroadcastBar(snap.activeBroadcast);
          ui.updateMakanaiUi(snap.phase === 'makanai', net.role, snap.makanaiRemainingSec);
          babanukiUi.update(
            snap.mode === 'hangout',
            snap.hangout?.babanuki ?? null,
            snap.player,
            snap.players,
            1
          );
          touchControls.updateActionHint(snap.activeHint, Boolean(snap.player.busyAction));
        }
      }
    } catch (err) {
      console.error('Game frame error:', err);
    }
  };
  requestAnimationFrame(frame);
}

bootstrap();
