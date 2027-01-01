import { getAllLoadedSprites, getCatSprite } from '../assets/spriteLoader';
import { getCatById, PLAYABLE_CATS } from '../data/cats';
import { DIFFICULTIES, SHIFT_DURATION_SECONDS } from '../data/difficulty';
import {
  formatEnvironmentBadge,
  type HangoutAmbientMode,
  type HangoutAmbientTrack,
  type IslandEnvironment,
} from '../data/islandWeather';
import { TABLES } from '../data/mapLayout';
import { BUSINESS_HOURS_LABEL } from '../data/menus';
import {
  clearRankings,
  loadAllRankings,
  type RecordRankingOutcome,
} from '../data/ranking';
import type { GameSnapshot } from '../engine/gameEngine';
import type { NetRole } from '../net/multiplayerManager';
import { getIngredientById, PASSCODE_INGREDIENTS } from '../net/passcode';
import type { LobbyMember } from '../net/protocol';
import {
  PLAYER_SLOT_COLORS,
  type ActiveBroadcastState,
  type ActiveRegisterSession,
  type DailyMenu,
  type DifficultyKey,
  type EvaluationResult,
  type FridgeRightPrompt,
  type GameMode,
  type LunchSet,
  type PlayerCarryItem,
  type PlayerSlot,
  type ScreenId,
  type SeasonalEventMenu,
  type StaffAwardItem,
} from '../types/game';

interface TicketDom {
  root: HTMLDivElement;
  seatEl: HTMLSpanElement;
  choiceEl: HTMLSpanElement;
  tagEl: HTMLSpanElement;
  sideEl: HTMLSpanElement;
  soupEl: HTMLSpanElement;
  mainEl: HTMLSpanElement;
  cookBarEl: HTMLDivElement;
  cookFillEl: HTMLDivElement;
}

interface TicketViewModel {
  key: string;
  cardClass: string;
  badge: string;
  choice: 'A' | 'B' | 'EVENT' | 'CAFE';
  choiceText: string;
  tagText: string;
  tagClass: string;
  sideText: string;
  sideClass: string;
  soupText: string;
  soupClass: string;
  mainText: string;
  mainClass: string;
  showCookBar: boolean;
  cookPct: number;
  cookDone: boolean;
}

export class UIController {
  private screens: Record<ScreenId, HTMLElement>;
  private toastTimer: number | null = null;
  private ticketDomMap = new Map<string, TicketDom>();
  private lastRegRenderKey = '';
  private lastFridgePromptKey = '';
  private lastBroadcastKey = '';
  private lastMakanaiStateKey = '';
  private onLobbySelfCardClick?: () => void;
  private resultPage: 'summary' | 'awards' = 'summary';
  private resultIsCoop = false;
  private activeRankingDiff: DifficultyKey = 'normal';
  private rankingResetArmed = false;
  private rankingResetTimer: number | null = null;

  constructor() {
    this.screens = {
      title: document.getElementById('screen-title')!,
      lobby: document.getElementById('screen-lobby')!,
      menu: document.getElementById('screen-menu')!,
      play: document.getElementById('screen-play')!,
      result: document.getElementById('screen-result')!,
    };
    this.bindResultPageControls();
    this.bindRankingModalControls();
    this.bindHowtoModalControls();
  }

  private bindHowtoModalControls(): void {
    const modal = document.getElementById('howto-modal');
    document.getElementById('btn-open-howto')?.addEventListener('click', () => {
      this.openHowtoModal();
    });
    document.getElementById('btn-close-howto')?.addEventListener('click', () => {
      this.closeHowtoModal();
    });
    modal?.addEventListener('click', (e) => {
      if (e.target === modal) this.closeHowtoModal();
    });
  }

  public openHowtoModal(): void {
    document.getElementById('howto-modal')?.classList.remove('hidden');
  }

  public closeHowtoModal(): void {
    document.getElementById('howto-modal')?.classList.add('hidden');
  }

  public isHowtoModalOpen(): boolean {
    const modal = document.getElementById('howto-modal');
    return Boolean(modal && !modal.classList.contains('hidden'));
  }

  private bindResultPageControls(): void {
    document.getElementById('tab-res-summary')?.addEventListener('click', () => {
      this.setResultPage('summary');
    });
    document.getElementById('tab-res-awards')?.addEventListener('click', () => {
      if (this.resultIsCoop) this.setResultPage('awards');
    });
    const flipPage = () => {
      if (!this.resultIsCoop) return;
      this.setResultPage(this.resultPage === 'summary' ? 'awards' : 'summary');
    };
    document.getElementById('btn-res-prev')?.addEventListener('click', flipPage);
    document.getElementById('btn-res-next')?.addEventListener('click', flipPage);
  }

  public setResultPage(page: 'summary' | 'awards'): void {
    const target: 'summary' | 'awards' = this.resultIsCoop ? page : 'summary';
    this.resultPage = target;
    document
      .getElementById('result-page-summary')
      ?.classList.toggle('hidden', target !== 'summary');
    document
      .getElementById('result-page-awards')
      ?.classList.toggle('hidden', target !== 'awards');
    document
      .getElementById('tab-res-summary')
      ?.classList.toggle('res-tab-active', target === 'summary');
    document
      .getElementById('tab-res-awards')
      ?.classList.toggle('res-tab-active', target === 'awards');
  }

  private bindRankingModalControls(): void {
    const modal = document.getElementById('ranking-modal');
    document.getElementById('btn-close-ranking')?.addEventListener('click', () => {
      this.closeRankingModal();
    });
    modal?.addEventListener('click', (e) => {
      if (e.target === modal) this.closeRankingModal();
    });

    const diffTabs = Array.from(document.querySelectorAll<HTMLButtonElement>('.rank-diff-tab'));
    diffTabs.forEach((btn) => {
      btn.addEventListener('click', () => {
        const diff = (btn.dataset.rankDiff as DifficultyKey) || 'normal';
        this.disarmRankingReset();
        this.renderRankingModal(diff);
      });
    });

    const resetBtn = document.getElementById('btn-ranking-reset');
    resetBtn?.addEventListener('click', () => {
      if (!this.rankingResetArmed) {
        this.rankingResetArmed = true;
        resetBtn.textContent = '⚠️ もう一度押すとこの難易度をリセット';
        resetBtn.classList.add('is-armed');
        if (this.rankingResetTimer !== null) window.clearTimeout(this.rankingResetTimer);
        this.rankingResetTimer = window.setTimeout(() => this.disarmRankingReset(), 4000);
        return;
      }
      clearRankings(this.activeRankingDiff);
      this.disarmRankingReset();
      this.renderRankingModal(this.activeRankingDiff);
    });
  }

  private disarmRankingReset(): void {
    this.rankingResetArmed = false;
    if (this.rankingResetTimer !== null) {
      window.clearTimeout(this.rankingResetTimer);
      this.rankingResetTimer = null;
    }
    const resetBtn = document.getElementById('btn-ranking-reset');
    if (resetBtn) {
      resetBtn.textContent = '🗑️ この難易度の記録をリセット';
      resetBtn.classList.remove('is-armed');
    }
  }

  public openRankingModal(initialDiff: DifficultyKey = 'normal'): void {
    this.disarmRankingReset();
    this.renderRankingModal(initialDiff);
    document.getElementById('ranking-modal')?.classList.remove('hidden');
  }

  public closeRankingModal(): void {
    this.disarmRankingReset();
    document.getElementById('ranking-modal')?.classList.add('hidden');
  }

  public isRankingModalOpen(): boolean {
    const modal = document.getElementById('ranking-modal');
    return Boolean(modal && !modal.classList.contains('hidden'));
  }

  public renderRankingModal(diff: DifficultyKey): void {
    this.activeRankingDiff = diff;
    const diffTabs = Array.from(document.querySelectorAll<HTMLButtonElement>('.rank-diff-tab'));
    diffTabs.forEach((btn) => {
      btn.classList.toggle('rank-diff-active', btn.dataset.rankDiff === diff);
    });

    const listEl = document.getElementById('ranking-list');
    if (!listEl) return;
    const all = loadAllRankings();
    const entries = all[diff] ?? [];
    listEl.innerHTML = '';

    if (entries.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'ranking-empty';
      empty.textContent = 'まだ記録がありません。営業して最高売上ランキングを残そうにゃ🐾';
      listEl.appendChild(empty);
      return;
    }

    const medals = ['🥇', '🥈', '🥉', '4', '5'];
    entries.forEach((entry, i) => {
      const row = document.createElement('div');
      row.className = `ranking-row ${i === 0 ? 'rank-row-1' : ''}`;

      const pos = document.createElement('span');
      pos.className = `rank-pos ${i < 3 ? 'is-medal' : ''}`;
      pos.textContent = medals[i] ?? String(i + 1);

      const sales = document.createElement('strong');
      sales.className = 'rank-sales';
      sales.textContent = `¥${entry.salesYen.toLocaleString()}`;

      const grade = document.createElement('span');
      grade.className = `rank-grade-pill grade-${entry.rank.toLowerCase()}`;
      grade.textContent = entry.rank;

      const title = document.createElement('span');
      title.className = 'rank-title-text';
      title.textContent = entry.titleName;

      const players = document.createElement('span');
      players.className = 'rank-players-pill';
      players.textContent = `${entry.playerCount}人`;

      const date = document.createElement('span');
      date.className = 'rank-date-text';
      date.textContent = entry.dateText;

      row.append(pos, sales, grade, title, players, date);
      listEl.appendChild(row);
    });
  }

  public setOnLobbySelfCardClick(cb: () => void): void {
    this.onLobbySelfCardClick = cb;
  }

  private drawCatPortrait(
    canvas: HTMLCanvasElement | null,
    catId: string,
    pad = 4
  ): void {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const sprite = getCatSprite(catId);
    if (!sprite) return;
    const { bounds } = sprite;
    const availW = Math.max(8, canvas.width - pad * 2);
    const availH = Math.max(8, canvas.height - pad * 2);
    const scale = Math.min(availW / bounds.w, availH / bounds.h);
    const dw = bounds.w * scale;
    const dh = bounds.h * scale;
    ctx.drawImage(
      sprite.canvas,
      bounds.x,
      bounds.y,
      bounds.w,
      bounds.h,
      (canvas.width - dw) / 2,
      (canvas.height - dh) / 2,
      dw,
      dh
    );
  }

  /** 全12種のキャラクター選択ポップアップを初期化（画像ロード後に呼び出し） */
  public initCatPicker(
    initialCatId: string,
    onSelect: (catId: string) => void
  ): void {
    const grid = document.getElementById('cat-picker-grid');
    const modal = document.getElementById('cat-picker-modal');
    if (!grid) return;
    grid.innerHTML = '';

    for (const cat of PLAYABLE_CATS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cat-pick-card';
      btn.dataset.catId = cat.id;

      const check = document.createElement('span');
      check.className = 'cat-pick-check';
      check.textContent = '✓';

      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 64;
      this.drawCatPortrait(c, cat.id, 4);

      const label = document.createElement('span');
      label.className = 'cat-pick-name';
      label.textContent = cat.name;

      btn.append(check, c, label);
      btn.addEventListener('click', () => {
        onSelect(cat.id);
        this.closeCatPicker();
      });
      grid.appendChild(btn);
    }

    document.getElementById('btn-close-cat-picker')?.addEventListener('click', () => {
      this.closeCatPicker();
    });
    modal?.addEventListener('click', (e) => {
      if (e.target === modal) {
        this.closeCatPicker();
      }
    });

    this.updateSelectedCatPreviews(initialCatId);
  }

  public openCatPicker(currentCatId: string): void {
    this.updateSelectedCatPreviews(currentCatId);
    document.getElementById('cat-picker-modal')?.classList.remove('hidden');
  }

  public closeCatPicker(): void {
    document.getElementById('cat-picker-modal')?.classList.add('hidden');
  }

  public isCatPickerOpen(): boolean {
    const modal = document.getElementById('cat-picker-modal');
    return Boolean(modal && !modal.classList.contains('hidden'));
  }

  public updateSelectedCatPreviews(catId: string): void {
    const cat = getCatById(catId);
    this.drawCatPortrait(
      document.getElementById('title-selected-cat-canvas') as HTMLCanvasElement | null,
      cat.id,
      3
    );
    const titleName = document.getElementById('title-selected-cat-name');
    if (titleName) titleName.textContent = cat.name;

    this.drawCatPortrait(
      document.getElementById('lobby-selected-cat-canvas') as HTMLCanvasElement | null,
      cat.id,
      3
    );
    const lobbyName = document.getElementById('lobby-selected-cat-name');
    if (lobbyName) lobbyName.textContent = cat.name;

    const cards = document.querySelectorAll<HTMLButtonElement>('.cat-pick-card');
    cards.forEach((card) => {
      card.classList.toggle('selected', card.dataset.catId === cat.id);
    });
  }

  public initIngredientGrid(onPick: (ingredientId: string) => void): void {
    const grid = document.getElementById('ingredient-grid');
    if (!grid) return;
    grid.innerHTML = '';
    for (const item of PASSCODE_INGREDIENTS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ing-btn';
      btn.dataset.ingId = item.id;
      btn.innerHTML = `<span class="ing-emoji">${item.emoji}</span><span class="ing-label">${item.label}</span>`;
      btn.addEventListener('click', () => onPick(item.id));
      grid.appendChild(btn);
    }
  }

  public showLobbyPasscodeStep(mode: 'host' | 'guest', selected: string[]): void {
    this.showScreen('lobby');
    document.getElementById('lobby-step-passcode')?.classList.remove('hidden');
    document.getElementById('lobby-step-waiting')?.classList.add('hidden');
    const title = document.getElementById('lobby-title');
    if (title) {
      title.textContent =
        mode === 'host'
          ? '🏠 部屋をつくる：食材3つを選ぼう'
          : '🚪 部屋に入る：友達と同じ食材3つを選ぼう';
    }
    const submitBtn = document.getElementById('btn-pass-submit') as HTMLButtonElement | null;
    if (submitBtn) {
      submitBtn.textContent =
        mode === 'host'
          ? 'このあいことばで部屋をつくる'
          : 'このあいことばの部屋に入る';
      submitBtn.disabled = selected.length < 3;
    }
    this.renderPasscodeSlots(selected);
  }

  public renderPasscodeSlots(selected: string[]): void {
    for (let i = 0; i < 3; i++) {
      const slot = document.getElementById(`pass-slot-${i}`);
      if (!slot) continue;
      if (selected[i]) {
        const ing = getIngredientById(selected[i]);
        slot.innerHTML = `<span class="ps-em">${ing.emoji}</span><span class="ps-lb">${ing.label}</span>`;
        slot.classList.add('filled');
      } else {
        slot.textContent = '？';
        slot.classList.remove('filled');
      }
    }
    const submitBtn = document.getElementById('btn-pass-submit') as HTMLButtonElement | null;
    if (submitBtn) {
      submitBtn.disabled = selected.length < 3;
    }
  }

  public setLobbyStatus(text: string, isError = false): void {
    const ids = ['lobby-error-msg', 'waiting-status-msg'];
    for (const id of ids) {
      const el = document.getElementById(id);
      if (!el) continue;
      el.textContent = text;
      el.classList.toggle('hidden', !text);
      el.classList.toggle('is-error', isError);
    }
  }

  public renderWaitingLobby(
    info: {
      role: NetRole;
      mySlot: PlayerSlot;
      passcode: string[];
      difficulty: DifficultyKey;
      members: LobbyMember[];
    },
    switchToLobbyScreen = true
  ): void {
    if (switchToLobbyScreen) {
      this.showScreen('lobby');
      document.getElementById('lobby-step-passcode')?.classList.add('hidden');
      document.getElementById('lobby-step-waiting')?.classList.remove('hidden');
    }

    const title = document.getElementById('lobby-title');
    if (title) {
      title.textContent =
        info.role === 'host'
          ? '🏠 待機ロビー（あなたがホスト・1P）'
          : `🚪 待機ロビー（あなたは ${info.mySlot}P）`;
    }

    const iconsEl = document.getElementById('waiting-passcode-icons');
    if (iconsEl) {
      iconsEl.innerHTML = info.passcode
        .map((id) => {
          const ing = getIngredientById(id);
          return `<span class="wpb-chip"><strong>${ing.emoji}</strong>${ing.label}</span>`;
        })
        .join('');
    }

    const joinedCount = info.members.filter((m) => m.connected).length;
    const countPill = document.getElementById('waiting-count-pill');
    if (countPill) countPill.textContent = `参加中 ${joinedCount} / 4人`;

    const regBanner = document.getElementById('waiting-register-rule-banner');
    if (regBanner) regBanner.classList.toggle('hidden', joinedCount < 3);

    const grid = document.getElementById('waiting-members-grid');
    if (grid) {
      grid.innerHTML = '';
      for (const m of info.members) {
        const isMe = m.slot === info.mySlot;
        const card = document.createElement('div');
        card.className = `member-card member-p${m.slot} ${m.connected ? 'member-joined' : 'member-empty'} ${isMe ? 'member-self' : ''}`;
        if (isMe) {
          card.title = 'タップして自分のキャラクターを変更';
          card.addEventListener('click', () => this.onLobbySelfCardClick?.());
        }

        const dot = document.createElement('div');
        dot.className = 'member-ring-dot';

        const avatarWrap = document.createElement('div');
        avatarWrap.className = 'member-avatar-wrap';
        if (m.connected) {
          const c = document.createElement('canvas');
          c.width = 40;
          c.height = 40;
          this.drawCatPortrait(c, m.catId, 3);
          avatarWrap.appendChild(c);
        } else {
          const ph = document.createElement('span');
          ph.className = 'member-avatar-empty';
          ph.textContent = '🐾';
          avatarWrap.appendChild(ph);
        }

        const infoBox = document.createElement('div');
        infoBox.className = 'member-info';
        const strong = document.createElement('strong');
        strong.textContent = `${m.slot}P${isMe ? '（自分）' : ''}`;
        const sub = document.createElement('span');
        sub.textContent = m.connected
          ? getCatById(m.catId).name
          : '募集中…';
        infoBox.append(strong, sub);

        card.append(dot, avatarWrap, infoBox);
        grid.appendChild(card);
      }
    }

    // Difficulty pills: host can change; guest sees synced selection disabled
    const diffPills = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-lobby-diff]'));
    diffPills.forEach((btn) => {
      btn.classList.toggle('wd-selected', btn.dataset.lobbyDiff === info.difficulty);
      btn.disabled = info.role !== 'host';
    });

    const startBtn = document.getElementById('btn-lobby-start') as HTMLButtonElement | null;
    if (startBtn) {
      startBtn.classList.toggle('hidden', info.role !== 'host');
      startBtn.textContent =
        joinedCount >= 2
          ? `🍳 みんな（${joinedCount}人）で営業スタート！`
          : '🍳 営業スタート（メニューへ）';
    }

    const hangoutBtn = document.getElementById('btn-lobby-hangout') as HTMLButtonElement | null;
    if (hangoutBtn) {
      hangoutBtn.classList.toggle('hidden', info.role !== 'host');
      hangoutBtn.textContent =
        joinedCount >= 2
          ? `🍵 みんな（${joinedCount}人）で食堂で過ごす`
          : '🍵 食堂で過ごす（くつろぎ）';
    }
  }

  public setMenuRoleMode(role: NetRole, playerCount = 1): void {
    const hostActions = document.getElementById('chalk-host-actions');
    const guestWait = document.getElementById('chalk-guest-wait');
    if (hostActions) hostActions.classList.toggle('hidden', role === 'guest');
    if (guestWait) guestWait.classList.toggle('hidden', role !== 'guest');

    const startBtn = document.getElementById('btn-start-game');
    if (startBtn) {
      startBtn.textContent =
        playerCount > 1
          ? `みんなで営業スタート！（${playerCount}人協力）`
          : 'のれんを出して営業スタート！';
    }

    const regNote = document.getElementById('menu-register-rule-note');
    if (regNote) regNote.classList.toggle('hidden', playerCount < 3);
  }

  public showScreen(id: ScreenId): void {
    (Object.keys(this.screens) as ScreenId[]).forEach((k) => {
      this.screens[k].classList.toggle('screen-active', k === id);
    });
    if (id !== 'play') {
      document.getElementById('menu-popover')?.classList.add('hidden');
    }
  }

  public setAssetStatus(text: string, ready: boolean): void {
    const el = document.getElementById('asset-loading-status');
    const btn = document.getElementById('btn-to-menu') as HTMLButtonElement | null;
    const hangoutBtn = document.getElementById('btn-to-hangout-solo') as HTMLButtonElement | null;
    if (el) el.textContent = text;
    if (btn) btn.disabled = !ready;
    if (hangoutBtn) hangoutBtn.disabled = !ready;
  }

  public populateTitleCastPreview(): void {
    const container = document.getElementById('title-cast-preview');
    if (!container) return;
    container.innerHTML = '';

    const shortLabels: Record<string, string> = {
      player: 'しろねこ',
      chef: '料理長',
      yumi: 'ゆみねこ',
      umioyaji: 'うみおやじ',
      over: 'オーバーねこ',
      turi: 'つりねこ',
      keki: 'ケーキ屋ねこ',
      kagamimoti: 'かがみもち',
      lemoneko: 'れもんねこ',
      osusowake: 'おすそわけ',
      kaki: 'かきねこ',
      shop: 'ショップねこ',
      tokei: 'とけいねこ',
    };

    const sprites = getAllLoadedSprites();
    for (const sp of sprites) {
      const cat = getCatById(sp.id);
      const wrap = document.createElement('div');
      wrap.className = 'cast-chip';
      wrap.title = cat.name;

      const c = document.createElement('canvas');
      c.width = 56;
      c.height = 56;
      const ctx = c.getContext('2d');
      if (ctx) {
        const { bounds } = sp;
        const scale = Math.min(48 / bounds.w, 48 / bounds.h);
        const dw = bounds.w * scale;
        const dh = bounds.h * scale;
        ctx.drawImage(
          sp.canvas,
          bounds.x,
          bounds.y,
          bounds.w,
          bounds.h,
          (56 - dw) / 2,
          (56 - dh) / 2,
          dw,
          dh
        );
      }

      const name = document.createElement('span');
      name.textContent = shortLabels[sp.id] ?? cat.name;
      wrap.appendChild(c);
      wrap.appendChild(name);
      container.appendChild(wrap);
    }
  }

  public updateMenuBoard(
    menu: DailyMenu,
    difficultyKey: DifficultyKey,
    seasonalEvent: SeasonalEventMenu | null = null
  ): void {
    const diff = DIFFICULTIES[difficultyKey];
    const setText = (id: string, txt: string) => {
      const el = document.getElementById(id);
      if (el) el.textContent = txt;
    };
    const setHtml = (id: string, html: string) => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = html;
    };

    setText('menu-business-hours', BUSINESS_HOURS_LABEL);
    setText('menu-diff-badge', `難易度：${diff.label}（${diff.subtitle}）`);

    const seasonalStrip = document.getElementById('menu-seasonal-strip');
    if (seasonalStrip) {
      if (seasonalEvent) {
        seasonalStrip.classList.remove('hidden');
        setText('menu-seasonal-icon', seasonalEvent.icon);
        setText(
          'menu-seasonal-text',
          `✨ 本日の季節メニュー（${seasonalEvent.seasonTag}）：${seasonalEvent.name} ※一番右の冷蔵庫から直接提供OK！`
        );
      } else {
        seasonalStrip.classList.add('hidden');
      }
    }

    const applyTray = (prefix: 'a' | 'b', lunch: LunchSet) => {
      setText(`menu-${prefix}-main`, lunch.mainName);
      setText(`menu-${prefix}-side`, lunch.sideName);
      setText(`menu-${prefix}-soup`, menu.soupName);
      setText(
        `menu-${prefix}-tray-tip`,
        lunch.requiresDressing
          ? 'サラダ（要ドレ）＋スープ＋メイン'
          : '小鉢＋スープ＋メイン'
      );
      setText(
        `menu-${prefix}-side-src`,
        lunch.requiresDressing ? '❄️ 冷蔵庫 → 🥗調理台ドレ' : '❄️ 冷蔵庫からそのまま'
      );
      setHtml(`menu-${prefix}-side-svg`, buildTraySideSvg(lunch));
      setHtml(`menu-${prefix}-soup-svg`, buildTraySoupSvg(menu.soupColor));
      setHtml(`menu-${prefix}-main-svg`, buildTrayMainSvg(lunch.mainColor));
    };

    applyTray('a', menu.lunchA);
    applyTray('b', menu.lunchB);

    // Sync click-to-peek chalkboard popover
    setText('hud-menu-a-main', menu.lunchA.mainShort);
    setText(
      'hud-menu-a-side',
      `${menu.lunchA.sideShort}${menu.lunchA.requiresDressing ? '（ドレ要）' : ''}`
    );
    setText('hud-menu-b-main', menu.lunchB.mainShort);
    setText(
      'hud-menu-b-side',
      `${menu.lunchB.sideShort}${menu.lunchB.requiresDressing ? '（ドレ要）' : ''}`
    );
    setText('hud-menu-soup', menu.soupShort);
  }

  /** ランチ営業 vs 食堂で過ごすモードのHUD切り替え */
  public setPlayModeUi(mode: GameMode, role: NetRole): void {
    const isHangout = mode === 'hangout';
    const stage = document.getElementById('canvas-stage');
    stage?.classList.toggle('in-hangout', isHangout);

    document.getElementById('hud-hangout-pill')?.classList.toggle('hidden', !isHangout);
    document.getElementById('btn-hangout-ambient')?.classList.toggle('hidden', !isHangout);
    document
      .getElementById('btn-hangout-to-shift')
      ?.classList.toggle('hidden', !isHangout || role === 'guest');
    document.getElementById('btn-hangout-title')?.classList.toggle('hidden', !isHangout);
    if (isHangout) {
      document.getElementById('menu-popover')?.classList.add('hidden');
      this.clearOrderTickets();
    }
  }

  /** くつろぐモード専用・環境音トグルボタンの表示更新（自動／波の音／雨の音） */
  public updateHangoutAmbientButton(
    mode: HangoutAmbientMode,
    resolvedTrack: HangoutAmbientTrack
  ): void {
    const btn = document.getElementById('btn-hangout-ambient');
    if (!btn) return;
    const icon = resolvedTrack === 'rain' ? '☔' : '🌊';
    let label: string;
    if (mode === 'auto') {
      label = `${icon} 環境音: 自動（${resolvedTrack === 'rain' ? '雨' : '波'}）`;
    } else if (mode === 'wave') {
      label = '🌊 環境音: 波の音';
    } else {
      label = '☔ 環境音: 雨の音';
    }
    if (btn.textContent !== label) {
      btn.textContent = label;
    }
    btn.dataset.ambientMode = mode;
    btn.dataset.ambientTrack = resolvedTrack;
    btn.classList.toggle('is-manual', mode !== 'auto');
  }

  public showToast(msg: string): void {
    const el = document.getElementById('toast-banner');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      el.classList.add('hidden');
    }, 3800);
  }

  public setPauseVisible(visible: boolean): void {
    const el = document.getElementById('pause-overlay');
    if (el) el.classList.toggle('hidden', !visible);
  }

  public toggleMenuPopover(): void {
    document.getElementById('menu-popover')?.classList.toggle('hidden');
  }

  /**
   * 最小限のフローティングHUD更新（左上：進行中注文伝票、右上：時計＆提供数、下部中央：持ち物＆近接ガイド）
   */
  public updateHud(snapshot: GameSnapshot): void {
    const setText = (id: string, txt: string) => {
      const el = document.getElementById(id);
      if (el && el.textContent !== txt) el.textContent = txt;
    };

    if (snapshot.mode === 'hangout') {
      // Hangout mode: hide shift timer/score/tickets and show ONLY carry & gentle context guide!
      const carryInfo = formatCarry(snapshot.player.carry);
      setText('hud-carry-emoji', carryInfo.icon);
      setText('hud-carry-text', carryInfo.label);
      const carryPill = document.getElementById('hud-carry-pill');
      if (carryPill) {
        carryPill.classList.toggle('is-holding', snapshot.player.carry.kind !== 'empty');
      }
      const actionPill = document.getElementById('hud-action-pill');
      if (actionPill) {
        if (snapshot.activeHint && !snapshot.player.busyAction) {
          if (actionPill.textContent !== snapshot.activeHint.actionText) {
            actionPill.textContent = snapshot.activeHint.actionText;
          }
          actionPill.classList.remove('hidden');
        } else {
          actionPill.classList.add('hidden');
        }
      }
      return;
    }

    // 1. Top-Right compact Clock & Score pill
    setText('hud-clock', snapshot.clockText);
    const remSec = Math.ceil(snapshot.remainingSec);
    const mm = Math.floor(remSec / 60);
    const ss = remSec % 60;
    setText('hud-remaining', `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`);

    const bar = document.getElementById('hud-time-bar');
    if (bar) {
      const pct = Math.min(100, (snapshot.elapsedSec / SHIFT_DURATION_SECONDS) * 100);
      bar.style.width = `${pct.toFixed(1)}%`;
    }
    setText('hud-served', String(snapshot.metrics.mealsServed));

    // 2. Top-Left Overcooked-style floating Order Tickets (Diff-based DOM update: ZERO flicker!)
    const ticketsEl = document.getElementById('hud-tickets');
    if (ticketsEl) {
      const models: TicketViewModel[] = [];
      const seenKeys = new Set<string>();
      const seenLunchTables = new Set<number>();

      // 2a. Order memos in player's pocket waiting to tell Chef
      for (const memo of snapshot.player.memos) {
        if (memo.menuChoice === 'EVENT') continue;
        const key = `lunch-${memo.tableId}`;
        seenKeys.add(key);
        seenLunchTables.add(memo.tableId);
        const badge = TABLES.find((t) => t.id === memo.tableId)?.badge ?? String(memo.tableId);
        const lunch = memo.menuChoice === 'A' ? snapshot.menu.lunchA : snapshot.menu.lunchB;
        models.push({
          key,
          cardClass: 'order-ticket ticket-memo',
          badge,
          choice: memo.menuChoice,
          choiceText: memo.menuChoice,
          tagText: '📝 料理長へ',
          tagClass: 'ot-tag',
          sideText: lunch.sideType === 'salad' ? '🥗' : '🥢',
          sideClass: 'ot-ic todo',
          soupText: '🍲',
          soupClass: 'ot-ic todo',
          mainText: '🍳',
          mainClass: 'ot-ic todo',
          showCookBar: false,
          cookPct: 0,
          cookDone: false,
        });
      }

      // 2b. Trays on stainless prep counters
      for (const tray of snapshot.trays) {
        const key = `lunch-${tray.tableId}`;
        seenKeys.add(key);
        seenLunchTables.add(tray.tableId);
        const badge = TABLES.find((t) => t.id === tray.tableId)?.badge ?? String(tray.tableId);
        const chefOrd = snapshot.chefOrders.find((o) => o.tableId === tray.tableId);
        const sideDone = tray.sideState === 'salad_dressed' || tray.sideState === 'kobachi_done';
        const complete = sideDone && tray.hasSoup && tray.hasMain;
        const cookPct = tray.hasMain
          ? 100
          : chefOrd?.status === 'cooking'
            ? Math.round(chefOrd.cookProgress * 100)
            : chefOrd?.status === 'ready_waiting_tray'
              ? 100
              : 0;

        const sideClass = sideDone
          ? 'ot-ic ok'
          : tray.sideState === 'salad_undressed'
            ? 'ot-ic warn'
            : 'ot-ic todo';
        const sideText =
          tray.sideState === 'salad_undressed'
            ? '🥗ドレ'
            : tray.requiredSide === 'salad'
              ? sideDone
                ? '🥗✓'
                : '🥗'
              : sideDone
                ? '🥢✓'
                : '🥢';

        models.push({
          key,
          cardClass: complete ? 'order-ticket ticket-ready' : 'order-ticket',
          badge,
          choice: tray.menuChoice === 'B' ? 'B' : 'A',
          choiceText: tray.menuChoice === 'B' ? 'B' : 'A',
          tagText: complete ? '✨配膳OK' : '準備中',
          tagClass: complete ? 'ot-tag ready' : 'ot-tag prep',
          sideText,
          sideClass,
          soupText: tray.hasSoup ? '🍲✓' : '🍲',
          soupClass: tray.hasSoup ? 'ot-ic ok' : 'ot-ic todo',
          mainText: tray.hasMain ? '🍳✓' : '🍳',
          mainClass: tray.hasMain ? 'ot-ic ok' : 'ot-ic todo',
          showCookBar: true,
          cookPct,
          cookDone: tray.hasMain,
        });
      }

      // 2c. Orders relayed to Chef whose tray is not yet set on the prep counter
      for (const ord of snapshot.chefOrders) {
        if (ord.status === 'plated' || seenLunchTables.has(ord.tableId)) continue;
        const key = `lunch-${ord.tableId}`;
        seenKeys.add(key);
        seenLunchTables.add(ord.tableId);
        const badge = TABLES.find((t) => t.id === ord.tableId)?.badge ?? String(ord.tableId);
        const lunch = ord.menuChoice === 'A' ? snapshot.menu.lunchA : snapshot.menu.lunchB;
        const cookPct =
          ord.status === 'ready_waiting_tray'
            ? 100
            : ord.status === 'cooking'
              ? Math.round(ord.cookProgress * 100)
              : 0;
        models.push({
          key,
          cardClass: 'order-ticket ticket-need-tray',
          badge,
          choice: ord.menuChoice === 'B' ? 'B' : 'A',
          choiceText: ord.menuChoice === 'B' ? 'B' : 'A',
          tagText: '🪵おぼん未',
          tagClass: 'ot-tag',
          sideText: lunch.sideType === 'salad' ? '🥗' : '🥢',
          sideClass: 'ot-ic todo',
          soupText: '🍲',
          soupClass: 'ot-ic todo',
          mainText: '🍳',
          mainClass: cookPct >= 100 ? 'ot-ic warn' : 'ot-ic todo',
          showCookBar: true,
          cookPct,
          cookDone: false,
        });
      }

      // 2d. Seasonal Event Menu orders & 2e. Post-Meal Cafe orders
      const ev = snapshot.activeSeasonalEvent;
      for (const cust of snapshot.customers) {
        if (cust.menuChoice === 'EVENT' && cust.state === 'waiting_food' && ev) {
          const key = `event-${cust.tableId}`;
          seenKeys.add(key);
          const badge = TABLES.find((t) => t.id === cust.tableId)?.badge ?? String(cust.tableId);
          models.push({
            key,
            cardClass: 'order-ticket ticket-event',
            badge,
            choice: 'EVENT',
            choiceText: ev.icon,
            tagText: '✨季節限定',
            tagClass: 'ot-tag event',
            sideText: ev.shortName,
            sideClass: 'ot-ic warn',
            soupText: '❄️右冷蔵',
            soupClass: 'ot-ic ok',
            mainText: '',
            mainClass: 'ot-ic hidden',
            showCookBar: false,
            cookPct: 0,
            cookDone: false,
          });
        }

        if (cust.state === 'waiting_cafe' && cust.cafeOrder) {
          const ord = cust.cafeOrder;
          const key = `cafe-${cust.tableId}`;
          seenKeys.add(key);
          const badge = TABLES.find((t) => t.id === cust.tableId)?.badge ?? String(cust.tableId);
          const sweetText = ord.needsPudding
            ? ord.puddingServed
              ? '🍮✓'
              : '🍮'
            : ord.needsCake
              ? ord.cakeServed
                ? '🍰✓'
                : '🍰'
              : '';
          const hasSweet = Boolean(ord.needsPudding || ord.needsCake);
          const sweetDone = Boolean(
            (ord.needsPudding && ord.puddingServed) || (ord.needsCake && ord.cakeServed)
          );
          models.push({
            key,
            cardClass: 'order-ticket ticket-cafe',
            badge,
            choice: 'CAFE',
            choiceText: ord.needsPudding ? '🍮' : '☕',
            tagText: ord.needsPudding ? '手作りプリン' : '食後カフェ',
            tagClass: 'ot-tag cafe',
            sideText: ord.coffeeServed ? '☕✓' : '☕',
            sideClass: ord.coffeeServed ? 'ot-ic ok' : 'ot-ic warn',
            soupText: sweetText,
            soupClass: hasSweet ? (sweetDone ? 'ot-ic ok' : 'ot-ic warn') : 'ot-ic hidden',
            mainText: '',
            mainClass: 'ot-ic hidden',
            showCookBar: false,
            cookPct: 0,
            cookDone: false,
          });
        }
      }

      // Remove completed / obsolete tickets only
      for (const [k, dom] of this.ticketDomMap.entries()) {
        if (!seenKeys.has(k)) {
          dom.root.remove();
          this.ticketDomMap.delete(k);
        }
      }

      // Create new tickets once and diff-patch existing DOM nodes silently in-place!
      for (const m of models) {
        let dom = this.ticketDomMap.get(m.key);
        if (!dom) {
          dom = this.createTicketDom();
          this.ticketDomMap.set(m.key, dom);
          ticketsEl.appendChild(dom.root);
        }

        if (dom.root.className !== m.cardClass) dom.root.className = m.cardClass;
        if (dom.seatEl.textContent !== m.badge) dom.seatEl.textContent = m.badge;

        const choiceCls = `ot-choice choice-${m.choice.toLowerCase()}`;
        if (dom.choiceEl.className !== choiceCls) dom.choiceEl.className = choiceCls;
        if (dom.choiceEl.textContent !== m.choiceText) dom.choiceEl.textContent = m.choiceText;

        if (dom.tagEl.className !== m.tagClass) dom.tagEl.className = m.tagClass;
        if (dom.tagEl.textContent !== m.tagText) dom.tagEl.textContent = m.tagText;

        if (dom.sideEl.className !== m.sideClass) dom.sideEl.className = m.sideClass;
        if (dom.sideEl.textContent !== m.sideText) dom.sideEl.textContent = m.sideText;

        if (dom.soupEl.className !== m.soupClass) dom.soupEl.className = m.soupClass;
        if (dom.soupEl.textContent !== m.soupText) dom.soupEl.textContent = m.soupText;

        if (dom.mainEl.className !== m.mainClass) dom.mainEl.className = m.mainClass;
        if (dom.mainEl.textContent !== m.mainText) dom.mainEl.textContent = m.mainText;

        dom.cookBarEl.style.display = m.showCookBar ? '' : 'none';
        const fillCls = m.cookDone ? 'ot-cook-fill done' : 'ot-cook-fill';
        if (dom.cookFillEl.className !== fillCls) dom.cookFillEl.className = fillCls;
        const nextWidth = `${m.cookPct}%`;
        if (dom.cookFillEl.style.width !== nextWidth) dom.cookFillEl.style.width = nextWidth;
      }
    }

    // 3. Bottom-Center: Carried item mini-pill + Contextual action pill (ONLY when near target!)
    const carryInfo = formatCarry(snapshot.player.carry);
    setText('hud-carry-emoji', carryInfo.icon);
    setText('hud-carry-text', carryInfo.label);
    const carryPill = document.getElementById('hud-carry-pill');
    if (carryPill) {
      carryPill.classList.toggle('is-holding', snapshot.player.carry.kind !== 'empty');
    }

    const actionPill = document.getElementById('hud-action-pill');
    if (actionPill) {
      if (snapshot.activeHint && !snapshot.player.busyAction) {
        if (actionPill.textContent !== snapshot.activeHint.actionText) {
          actionPill.textContent = snapshot.activeHint.actionText;
        }
        actionPill.classList.remove('hidden');
      } else {
        actionPill.classList.add('hidden');
      }
    }
  }

  private createTicketDom(): TicketDom {
    const root = document.createElement('div');
    root.className = 'order-ticket';

    const head = document.createElement('div');
    head.className = 'ot-head';
    const seatEl = document.createElement('span');
    seatEl.className = 'ot-seat';
    const choiceEl = document.createElement('span');
    choiceEl.className = 'ot-choice';
    const tagEl = document.createElement('span');
    tagEl.className = 'ot-tag';
    head.append(seatEl, choiceEl, tagEl);

    const icons = document.createElement('div');
    icons.className = 'ot-icons';
    const sideEl = document.createElement('span');
    const soupEl = document.createElement('span');
    const mainEl = document.createElement('span');
    icons.append(sideEl, soupEl, mainEl);

    const cookBarEl = document.createElement('div');
    cookBarEl.className = 'ot-cook-bar';
    const cookFillEl = document.createElement('div');
    cookFillEl.className = 'ot-cook-fill';
    cookBarEl.appendChild(cookFillEl);

    root.append(head, icons, cookBarEl);
    return { root, seatEl, choiceEl, tagEl, sideEl, soupEl, mainEl, cookBarEl, cookFillEl };
  }

  public updateWeatherBadges(env: IslandEnvironment): void {
    const titleEl = document.getElementById('title-weather-badge');
    if (titleEl) {
      const txt = formatEnvironmentBadge(env, false);
      if (titleEl.textContent !== txt) titleEl.textContent = txt;
    }
    const hudEl = document.getElementById('hud-weather-badge');
    if (hudEl) {
      const txt = formatEnvironmentBadge(env, true);
      if (hudEl.textContent !== txt) hudEl.textContent = txt;
    }
  }

  public updateBroadcastBar(broadcast: ActiveBroadcastState | null): void {
    const bar = document.getElementById('island-broadcast-bar');
    const textEl = document.getElementById('island-broadcast-text');
    if (!bar || !textEl) return;
    const key = broadcast ? `${broadcast.id}|${broadcast.text}` : '';
    if (key === this.lastBroadcastKey) return;
    this.lastBroadcastKey = key;
    if (broadcast) {
      textEl.textContent = broadcast.text;
      bar.classList.remove('hidden');
    } else {
      bar.classList.add('hidden');
    }
  }

  public updateMakanaiUi(
    isMakanai: boolean,
    role: NetRole,
    remainingSec: number
  ): void {
    const stage = document.getElementById('canvas-stage');
    const overlay = document.getElementById('makanai-overlay');
    const skipBtn = document.getElementById('btn-skip-makanai');
    const guestPill = document.getElementById('makanai-guest-pill');
    const secCeil = Math.max(0, Math.ceil(remainingSec));
    const key = `${isMakanai}|${role}|${isMakanai ? secCeil : 0}`;
    if (key === this.lastMakanaiStateKey) return;
    this.lastMakanaiStateKey = key;

    stage?.classList.toggle('in-makanai', isMakanai);
    overlay?.classList.toggle('hidden', !isMakanai);
    if (!isMakanai) return;

    const isGuest = role === 'guest';
    const hangoutBtn = document.getElementById('btn-makanai-hangout');
    if (hangoutBtn) {
      hangoutBtn.classList.toggle('hidden', isGuest);
    }
    if (skipBtn) {
      skipBtn.classList.toggle('hidden', isGuest);
      skipBtn.textContent = secCeil > 0 ? `リザルトへ進む ▶ (${secCeil})` : 'リザルトへ進む ▶';
    }
    if (guestPill) {
      guestPill.classList.toggle('hidden', !isGuest);
      guestPill.textContent = secCeil > 0 ? `🍽️ まかないタイム中… (${secCeil}秒)` : '🍽️ まかないタイム中…';
    }
  }

  public setEmoteCooldownVisual(onCooldown: boolean): void {
    const bar = document.getElementById('emote-bar');
    if (bar) {
      bar.classList.toggle('is-cooldown', onCooldown);
    }
  }

  public clearOrderTickets(): void {
    for (const dom of this.ticketDomMap.values()) {
      dom.root.remove();
    }
    this.ticketDomMap.clear();
  }

  /** 一番右の冷蔵庫（季節メニュー／ケーキ／手作りプリンから選ぶ軽量ピッカー） */
  public updateFridgeRightPicker(
    prompt: FridgeRightPrompt | null,
    localSlot: PlayerSlot
  ): void {
    const el = document.getElementById('fridge-right-picker');
    if (!el) return;
    const isMine = Boolean(prompt && prompt.slot === localSlot);
    const key =
      isMine && prompt
        ? `${prompt.slot}|${prompt.eventMenu?.id ?? ''}|${prompt.hasCake ? 1 : 0}|${prompt.puddingStock?.recipeId ?? ''}`
        : '';
    if (key === this.lastFridgePromptKey) return;
    this.lastFridgePromptKey = key;

    el.classList.toggle('hidden', !isMine);
    if (isMine && prompt) {
      const evBtn = document.getElementById('btn-fridge-pick-event');
      if (evBtn) {
        evBtn.classList.toggle('hidden', !prompt.eventMenu);
        if (prompt.eventMenu) {
          evBtn.textContent = `${prompt.eventMenu.icon} ${prompt.eventMenu.shortName}`;
        }
      }
      const cakeBtn = document.getElementById('btn-fridge-pick-cake');
      if (cakeBtn) {
        cakeBtn.classList.toggle('hidden', !prompt.hasCake);
      }
      const pudBtn = document.getElementById('btn-fridge-pick-pudding');
      if (pudBtn) {
        pudBtn.classList.toggle('hidden', !prompt.puddingStock);
        if (prompt.puddingStock) {
          pudBtn.textContent = '🍮 手作りプリン';
        }
      }
    }
  }

  /**
   * 3人マルチプレイ限定・レジ会計パネルの差分更新（毎フレーム再描画しない！）
   */
  public updateRegisterPanel(
    session: ActiveRegisterSession | null,
    localSlot: PlayerSlot
  ): void {
    const panel = document.getElementById('register-panel');
    const bottomHud = document.getElementById('hud-bottom-center');
    if (!panel) return;

    const isMine = Boolean(session && session.operatorSlot === localSlot);
    if (!isMine || !session) {
      if (this.lastRegRenderKey !== '') {
        this.lastRegRenderKey = '';
        panel.classList.add('hidden');
        bottomHud?.classList.remove('hidden');
      }
      return;
    }

    const renderKey = `${session.customerUid}|${session.wrongAttempts}|${session.correctionMessage ?? ''}|${session.queueCount}`;
    if (renderKey === this.lastRegRenderKey) return;
    const prevUid = this.lastRegRenderKey.split('|')[0];
    this.lastRegRenderKey = renderKey;

    panel.classList.remove('hidden');
    bottomHud?.classList.add('hidden');

    const queueEl = document.getElementById('reg-queue-pill');
    if (queueEl) {
      if (session.queueCount > 1) {
        queueEl.textContent = `待ち ${session.queueCount}組`;
        queueEl.classList.remove('hidden');
      } else {
        queueEl.classList.add('hidden');
      }
    }

    const nameEl = document.getElementById('reg-cat-name');
    if (nameEl) nameEl.textContent = session.catName;
    const iconEl = document.getElementById('reg-hint-icon');
    if (iconEl) iconEl.textContent = session.hintIcon;
    const lineEl = document.getElementById('reg-dialogue-text');
    if (lineEl) lineEl.textContent = `「${session.dialogueLine}」`;

    const corrEl = document.getElementById('reg-correction-box');
    if (corrEl) {
      if (session.correctionMessage) {
        corrEl.textContent = `🐾 ${session.correctionMessage}`;
        corrEl.classList.remove('hidden');
      } else {
        corrEl.textContent = '';
        corrEl.classList.add('hidden');
      }
    }

    // Draw customer cat portrait only when switching to a different customer
    if (prevUid !== String(session.customerUid)) {
      const catCanvas = document.getElementById('reg-cat-canvas') as HTMLCanvasElement | null;
      const sprite = getCatSprite(session.catId);
      if (catCanvas && sprite) {
        const ctx = catCanvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, catCanvas.width, catCanvas.height);
          const { bounds } = sprite;
          const scale = Math.min(68 / bounds.w, 68 / bounds.h);
          const dw = bounds.w * scale;
          const dh = bounds.h * scale;
          ctx.drawImage(
            sprite.canvas,
            bounds.x,
            bounds.y,
            bounds.w,
            bounds.h,
            (catCanvas.width - dw) / 2,
            (catCanvas.height - dh) / 2,
            dw,
            dh
          );
        }
      }
    }
  }

  public showResult(
    result: EvaluationResult,
    role: NetRole = 'solo',
    isCoop = false,
    rankOutcome?: RecordRankingOutcome
  ): void {
    this.showScreen('result');
    this.resultIsCoop = isCoop || (result.playerCount ?? 1) > 1;

    const pageNav = document.getElementById('result-page-nav');
    if (pageNav) pageNav.classList.toggle('hidden', !this.resultIsCoop);
    this.setResultPage('summary');

    const kicker = document.getElementById('result-title-kicker');
    if (kicker) kicker.textContent = this.resultIsCoop ? 'チームの称号' : '本日の称号';

    // Sync action buttons on BOTH Page 1 (Summary) and Page 2 (Staff Awards)
    const backLabel = role === 'guest' ? 'タイトルへ戻る（退出）' : 'タイトルへ戻る';
    for (const suffix of ['', '-2']) {
      const retryBtn = document.getElementById(`btn-retry${suffix}`);
      const hangoutBtn = document.getElementById(`btn-result-hangout${suffix}`);
      const lobbyBtn = document.getElementById(`btn-result-lobby${suffix}`);
      const backBtn = document.getElementById(`btn-back-title${suffix}`);
      const guestWait = document.getElementById(`result-guest-wait${suffix}`);
      if (retryBtn) retryBtn.classList.toggle('hidden', role === 'guest');
      if (hangoutBtn) hangoutBtn.classList.toggle('hidden', role === 'guest');
      if (lobbyBtn) lobbyBtn.classList.toggle('hidden', role !== 'host');
      if (backBtn) backBtn.textContent = backLabel;
      if (guestWait) guestWait.classList.toggle('hidden', role !== 'guest');
    }

    const chefCanvas = document.getElementById('result-chef-canvas') as HTMLCanvasElement | null;
    const chefSprite = getCatSprite('chef');
    if (chefCanvas && chefSprite) {
      const ctx = chefCanvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, chefCanvas.width, chefCanvas.height);
        const grad = ctx.createRadialGradient(120, 110, 15, 120, 110, 105);
        grad.addColorStop(0, 'rgba(255, 224, 150, 0.55)');
        grad.addColorStop(1, 'rgba(255, 224, 150, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, chefCanvas.width, chefCanvas.height);

        const { bounds } = chefSprite;
        const scale = Math.min(200 / bounds.w, 175 / bounds.h);
        const dw = bounds.w * scale;
        const dh = bounds.h * scale;
        ctx.drawImage(
          chefSprite.canvas,
          bounds.x,
          bounds.y,
          bounds.w,
          bounds.h,
          (chefCanvas.width - dw) / 2,
          (chefCanvas.height - dh) / 2 + 4,
          dw,
          dh
        );
      }
    }

    const seal = document.getElementById('result-rank-seal');
    if (seal) {
      seal.textContent = result.rank;
      seal.className = `rank-seal rank-${result.rank.toLowerCase()}`;
    }

    const setText = (id: string, txt: string) => {
      const el = document.getElementById(id);
      if (el) el.textContent = txt;
    };

    setText('result-chef-comment', `「${result.chefComment}」`);
    setText('result-title-plaque', `★ ${result.titleName} ★`);
    setText('result-title-reason', result.titleReason);
    setText('res-served', `${result.metrics.mealsServed}食`);
    setText('res-checkout', `${result.metrics.checkoutsCompleted}組`);
    setText('res-score', `${result.totalScore}点`);
    const localSelfCount = result.metrics.localSelfCleanupsCompleted ?? 0;
    setText('res-local-cleanup', `${localSelfCount}回`);
    document
      .getElementById('res-local-cleanup-note')
      ?.classList.toggle('is-warm', localSelfCount > 0);

    // Always display today's sales in both Solo & Multiplayer!
    const salesChip = document.getElementById('res-sales-chip');
    if (salesChip) {
      salesChip.classList.remove('hidden');
      setText('res-sales', `¥${(result.metrics.totalSalesYen || 0).toLocaleString()}`);
    }

    // Show celebratory NEW RECORD / TOP 5 badge when ranked!
    const newRecBadge = document.getElementById('res-new-record-badge');
    if (newRecBadge) {
      if (rankOutcome?.isNewTop1) {
        newRecBadge.textContent = '🎉 NEW RECORD!';
        newRecBadge.classList.remove('hidden');
      } else if (rankOutcome?.placedRank != null) {
        newRecBadge.textContent = `🎉 TOP${rankOutcome.placedRank}入賞!`;
        newRecBadge.classList.remove('hidden');
      } else {
        newRecBadge.classList.add('hidden');
      }
    }

    // Render Page 2: Multiplayer Staff Awards
    if (this.resultIsCoop) {
      this.renderStaffAwards(result.staffAwards ?? []);
    }

    const eff = document.getElementById('result-effects');
    if (eff) {
      eff.innerHTML = '';
      const icons =
        result.rank === 'S'
          ? ['✨', '🍋', '🍊', '🌸', '⭐']
          : result.rank === 'A'
            ? ['✨', '🍋', '⭐', '🍵']
            : result.rank === 'B'
              ? ['🍊', '🍵', '♪']
              : ['🍵', '🐾', '☁️'];
      for (let i = 0; i < 16; i++) {
        const span = document.createElement('span');
        span.className = 'result-confetti';
        span.textContent = icons[i % icons.length];
        span.style.left = `${(i * 6.4 + 3) % 96}%`;
        span.style.animationDelay = `${(i % 6) * 0.45}s`;
        span.style.fontSize = `${16 + (i % 3) * 5}px`;
        eff.appendChild(span);
      }
    }
  }

  private renderStaffAwards(awards: StaffAwardItem[]): void {
    const grid = document.getElementById('result-awards-grid');
    if (!grid) return;
    grid.innerHTML = '';

    if (awards.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'awards-empty-card';
      empty.textContent = '🐾 これからみんなで大活躍の予感！次の営業で各部門の表彰をめざそう♪';
      grid.appendChild(empty);
      return;
    }

    const slotColorNames: Record<PlayerSlot, string> = {
      1: '1P 赤',
      2: '2P 青',
      3: '3P 黄',
      4: '4P 緑',
    };

    for (const award of awards) {
      const card = document.createElement('div');
      card.className = 'award-card';
      card.dataset.awardKey = award.key;

      const head = document.createElement('div');
      head.className = 'award-card-head';
      const titleEl = document.createElement('span');
      titleEl.className = 'award-card-title';
      titleEl.textContent = `${award.icon} ${award.title}`;
      const countEl = document.createElement('span');
      countEl.className = 'award-card-count';
      countEl.textContent = `${award.count}${award.unit}`;
      head.append(titleEl, countEl);

      const winnersRow = document.createElement('div');
      winnersRow.className = `award-winners-row ${award.winners.length > 1 ? 'is-tie' : ''}`;

      for (const w of award.winners.slice(0, 2)) {
        const wBox = document.createElement('div');
        wBox.className = 'award-winner-chip';

        const c = document.createElement('canvas');
        c.width = 48;
        c.height = 48;
        this.drawCatPortrait(c, w.catId, 3);

        const meta = document.createElement('div');
        meta.className = 'award-winner-meta';
        const pill = document.createElement('span');
        pill.className = `award-slot-pill slot-p${w.slot}`;
        pill.style.background = PLAYER_SLOT_COLORS[w.slot].badgeBg;
        pill.textContent = slotColorNames[w.slot];
        const catName = document.createElement('strong');
        catName.textContent = getCatById(w.catId).name;
        meta.append(pill, catName);

        wBox.append(c, meta);
        winnersRow.appendChild(wBox);
      }

      if (award.winners.length > 2) {
        const more = document.createElement('span');
        more.className = 'award-more-pill';
        more.textContent = `+${award.winners.length - 2}名`;
        winnersRow.appendChild(more);
      }

      card.append(head, winnersRow);
      grid.appendChild(card);
    }
  }
}

function formatCarry(carry: PlayerCarryItem): { icon: string; label: string } {
  switch (carry.kind) {
    case 'empty':
      return { icon: '🐾', label: 'てぶら' };
    case 'tea':
      return { icon: '🍵', label: 'あたたかいお茶' };
    case 'mikan':
      return {
        icon: '🍊',
        label:
          carry.peelStage === 0
            ? '島みかん（皮つき）'
            : carry.peelStage === 1
              ? '島みかん（皮むき中 1/2）'
              : '島みかん（むけたよ♪）',
      };
    case 'side':
      return {
        icon: carry.sideType === 'salad' ? '🥗' : '🥢',
        label: carry.label,
      };
    case 'soup':
      return { icon: '🍲', label: carry.label };
    case 'tray_ready': {
      const badge = TABLES.find((t) => t.id === carry.tableId)?.badge ?? carry.tableId;
      return { icon: '🍱', label: `${badge}番席のおぼん（${carry.menuChoice}）` };
    }
    case 'event_dish':
      return { icon: carry.icon, label: `${carry.label}（季節限定）` };
    case 'coffee':
      return { icon: '☕', label: '淹れたてコーヒー' };
    case 'cake':
      return { icon: '🍰', label: '手作りケーキ' };
    case 'cafe_set':
      return { icon: '☕🍰', label: 'コーヒー＆ケーキセット' };
    case 'pudding':
      return { icon: '🍮', label: carry.name };
    case 'cafe_pudding_set':
      return { icon: '☕🍮', label: 'コーヒー＆手作りプリン' };
    case 'dirty_dishes':
      return { icon: '🍽️', label: '食べ終わった食器（洗い場へ）' };
    case 'clean_dishes':
      return { icon: '✨', label: 'ピカピカ食器（食器戸棚へ）' };
  }
}

/** 軽量SVG：茶色い木のおぼん上の副菜（小鉢 or サラダ＋ドレッシングボトル） */
function buildTraySideSvg(lunch: LunchSet): string {
  if (lunch.requiresDressing) {
    return `<svg viewBox="0 0 64 46" class="tray-svg" aria-hidden="true">
      <ellipse cx="26" cy="36" rx="18" ry="6" fill="rgba(45,24,10,0.25)"/>
      <path d="M9 24 C9 34, 43 34, 43 24 Z" fill="#faf6ee" stroke="#c8b79d" stroke-width="1.5"/>
      <ellipse cx="26" cy="24" rx="17" ry="6.5" fill="#f3ecde" stroke="#c8b79d" stroke-width="1.2"/>
      <circle cx="19" cy="21" r="6" fill="#6ab54e"/>
      <circle cx="27" cy="18" r="6.5" fill="#7dc95a"/>
      <circle cx="33" cy="22" r="5.5" fill="#5da642"/>
      <circle cx="24" cy="23" r="3" fill="#eb653e"/>
      <circle cx="30" cy="19" r="2.2" fill="#f7c93e"/>
      <circle cx="21" cy="18" r="2" fill="#f7c93e"/>
      <g transform="translate(45, 7) rotate(14)">
        <rect x="2" y="9" width="10" height="19" rx="3" fill="#f5be36" stroke="#8f5b12" stroke-width="1.2"/>
        <rect x="4" y="3" width="6" height="6" rx="1.5" fill="#fff7df" stroke="#8f5b12" stroke-width="1.1"/>
        <path d="M4 16 h6" stroke="#fff7df" stroke-width="1.6"/>
      </g>
    </svg>`;
  }
  return `<svg viewBox="0 0 64 46" class="tray-svg" aria-hidden="true">
    <ellipse cx="32" cy="36" rx="17" ry="5.5" fill="rgba(45,24,10,0.25)"/>
    <path d="M16 23 C16 34, 48 34, 48 23 Z" fill="#62788a" stroke="#3f5261" stroke-width="1.5"/>
    <ellipse cx="32" cy="23" rx="16" ry="5.5" fill="#7c93a6" stroke="#3f5261" stroke-width="1.2"/>
    <ellipse cx="32" cy="21" rx="11" ry="4.8" fill="#a67342"/>
    <circle cx="28" cy="20" r="2.3" fill="#d9944a"/>
    <circle cx="35" cy="21" r="2.1" fill="#6a9e48"/>
    <circle cx="31" cy="22.5" r="2" fill="#c97b38"/>
  </svg>`;
}

/** 軽量SVG：茶色い木のおぼん上のスープ椀 */
function buildTraySoupSvg(soupColor: string): string {
  return `<svg viewBox="0 0 64 46" class="tray-svg" aria-hidden="true">
    <ellipse cx="32" cy="37" rx="17" ry="5.5" fill="rgba(45,24,10,0.25)"/>
    <path d="M15 22 C15 35, 49 35, 49 22 Z" fill="#4f301e" stroke="#2d190e" stroke-width="1.5"/>
    <ellipse cx="32" cy="22" rx="17" ry="6" fill="#693e25" stroke="#2d190e" stroke-width="1.2"/>
    <ellipse cx="32" cy="22" rx="14" ry="4.5" fill="${soupColor}"/>
    <circle cx="28" cy="21.5" r="1.8" fill="#68a84b"/>
    <circle cx="36" cy="22.5" r="1.6" fill="#fff3d1"/>
    <path d="M26 14 Q24 9 27 6 M33 13 Q31 8 34 5 M39 14 Q37 9 40 6" fill="none" stroke="rgba(255,250,235,0.75)" stroke-width="1.6" stroke-linecap="round"/>
  </svg>`;
}

/** 軽量SVG：茶色い木のおぼん上のメイン皿（島レモン添え） */
function buildTrayMainSvg(mainColor: string): string {
  return `<svg viewBox="0 0 86 44" class="tray-svg" aria-hidden="true">
    <ellipse cx="43" cy="34" rx="34" ry="7.5" fill="rgba(45,24,10,0.24)"/>
    <ellipse cx="43" cy="26" rx="34" ry="11.5" fill="#faf6ee" stroke="#c8b79d" stroke-width="1.6"/>
    <ellipse cx="43" cy="25" rx="26" ry="8" fill="#f2eadc"/>
    <rect x="23" y="16" width="32" height="14" rx="6" fill="${mainColor}" stroke="rgba(60,30,10,0.35)" stroke-width="1.2"/>
    <circle cx="32" cy="22" r="4.5" fill="${mainColor}"/>
    <circle cx="44" cy="21" r="5" fill="${mainColor}"/>
    <circle cx="59" cy="25" r="5.2" fill="#f7de4f" stroke="#d9b41e" stroke-width="1.2"/>
    <circle cx="24" cy="26" r="3.6" fill="#6ab54e"/>
  </svg>`;
}
