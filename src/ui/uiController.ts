import { getAllLoadedSprites, getCatSprite } from '../assets/spriteLoader';
import { getCatById } from '../data/cats';
import { DIFFICULTIES, SHIFT_DURATION_SECONDS } from '../data/difficulty';
import { TABLES } from '../data/mapLayout';
import type { GameSnapshot } from '../engine/gameEngine';
import type {
  DailyMenu,
  DifficultyKey,
  EvaluationResult,
  PlayerCarryItem,
  ScreenId,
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
  tableId: number;
  cardClass: string;
  badge: string;
  choice: 'A' | 'B';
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
  private ticketDomMap = new Map<number, TicketDom>();

  constructor() {
    this.screens = {
      title: document.getElementById('screen-title')!,
      menu: document.getElementById('screen-menu')!,
      play: document.getElementById('screen-play')!,
      result: document.getElementById('screen-result')!,
    };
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
    if (el) el.textContent = text;
    if (btn) btn.disabled = !ready;
  }

  public populateTitleCastPreview(): void {
    const container = document.getElementById('title-cast-preview');
    if (!container) return;
    container.innerHTML = '';

    const shortLabels: Record<string, string> = {
      player: 'ホール係',
      chef: '料理長',
      yumi: 'ゆみねこ',
      umioyaji: 'うみおやじ',
      over: 'オーバーねこ',
      turi: 'つりねこ',
      keki: 'ケーキ屋',
      kagamimoti: 'かがみもち',
      lemoneko: 'れもねこ',
      osusowake: 'おすそわけ',
      kaki: 'かきねこ',
      shop: 'ショップ',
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

  public updateMenuBoard(menu: DailyMenu, difficultyKey: DifficultyKey): void {
    const diff = DIFFICULTIES[difficultyKey];
    const setText = (id: string, txt: string) => {
      const el = document.getElementById(id);
      if (el) el.textContent = txt;
    };

    setText('menu-diff-badge', `難易度：${diff.label}（${diff.subtitle}）`);
    setText('menu-a-main', menu.lunchA.mainName);
    setText('menu-a-side', menu.lunchA.sideName);
    setText('menu-b-main', menu.lunchB.mainName);
    setText('menu-b-side', menu.lunchB.sideName);
    setText('menu-soup-name', menu.soupName);

    const aDress = document.getElementById('menu-a-dressing-row');
    const bDress = document.getElementById('menu-b-dressing-row');
    if (aDress) aDress.style.display = menu.lunchA.requiresDressing ? 'flex' : 'none';
    if (bDress) bDress.style.display = menu.lunchB.requiresDressing ? 'flex' : 'none';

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
      const seenTables = new Set<number>();

      // 2a. Order memos in player's pocket waiting to tell Chef
      for (const memo of snapshot.player.memos) {
        seenTables.add(memo.tableId);
        const badge = TABLES.find((t) => t.id === memo.tableId)?.badge ?? String(memo.tableId);
        const lunch = memo.menuChoice === 'A' ? snapshot.menu.lunchA : snapshot.menu.lunchB;
        models.push({
          tableId: memo.tableId,
          cardClass: 'order-ticket ticket-memo',
          badge,
          choice: memo.menuChoice,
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
        seenTables.add(tray.tableId);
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
          tableId: tray.tableId,
          cardClass: complete ? 'order-ticket ticket-ready' : 'order-ticket',
          badge,
          choice: tray.menuChoice,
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
        if (ord.status === 'plated' || seenTables.has(ord.tableId)) continue;
        seenTables.add(ord.tableId);
        const badge = TABLES.find((t) => t.id === ord.tableId)?.badge ?? String(ord.tableId);
        const lunch = ord.menuChoice === 'A' ? snapshot.menu.lunchA : snapshot.menu.lunchB;
        const cookPct =
          ord.status === 'ready_waiting_tray'
            ? 100
            : ord.status === 'cooking'
              ? Math.round(ord.cookProgress * 100)
              : 0;
        models.push({
          tableId: ord.tableId,
          cardClass: 'order-ticket ticket-need-tray',
          badge,
          choice: ord.menuChoice,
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

      // Remove completed / obsolete tickets only
      for (const [tid, dom] of this.ticketDomMap.entries()) {
        if (!seenTables.has(tid)) {
          dom.root.remove();
          this.ticketDomMap.delete(tid);
        }
      }

      // Create new tickets once and diff-patch existing DOM nodes silently in-place!
      for (const m of models) {
        let dom = this.ticketDomMap.get(m.tableId);
        if (!dom) {
          dom = this.createTicketDom();
          this.ticketDomMap.set(m.tableId, dom);
          ticketsEl.appendChild(dom.root);
        }

        if (dom.root.className !== m.cardClass) dom.root.className = m.cardClass;
        if (dom.seatEl.textContent !== m.badge) dom.seatEl.textContent = m.badge;

        const choiceCls = `ot-choice choice-${m.choice.toLowerCase()}`;
        if (dom.choiceEl.className !== choiceCls) dom.choiceEl.className = choiceCls;
        if (dom.choiceEl.textContent !== m.choice) dom.choiceEl.textContent = m.choice;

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
        const nextActionHtml = `<kbd>Space</kbd> ${snapshot.activeHint.actionText}`;
        if (actionPill.innerHTML !== nextActionHtml) {
          actionPill.innerHTML = nextActionHtml;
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

  public clearOrderTickets(): void {
    for (const dom of this.ticketDomMap.values()) {
      dom.root.remove();
    }
    this.ticketDomMap.clear();
  }

  public showResult(result: EvaluationResult): void {
    this.showScreen('result');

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

    setText('result-rank-headline', result.headline);
    setText('res-arrived', `${result.metrics.totalGuestsArrived}組`);
    setText('res-served', `${result.metrics.mealsServed}食`);
    setText('res-checkout', `${result.metrics.checkoutsCompleted}組`);
    setText('res-cleaned', `${result.metrics.cleanupCyclesCompleted}回`);

    const goodList = document.getElementById('result-good-list');
    if (goodList) {
      goodList.innerHTML = result.goods
        .map(
          (g) =>
            `<li>
              <div class="fb-title"><strong>${g.label}</strong><span class="fb-metric">${g.metricSummary}</span></div>
              <p class="fb-quote">「${g.goodQuote}」</p>
            </li>`
        )
        .join('');
    }

    const tipList = document.getElementById('result-tip-list');
    if (tipList) {
      tipList.innerHTML = result.tips
        .map(
          (t) =>
            `<li>
              <div class="fb-title"><strong>${t.label}</strong><span class="fb-metric">${t.metricSummary}</span></div>
              <p class="fb-quote">「${t.tipQuote}」</p>
            </li>`
        )
        .join('');
    }

    const strip = document.getElementById('result-metrics-strip');
    if (strip) {
      strip.innerHTML = result.allCategories
        .map(
          (c) =>
            `<div class="metric-chip">
              <div class="mc-label">${c.label}</div>
              <div class="mc-val">${c.metricSummary}</div>
            </div>`
        )
        .join('');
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
}

function formatCarry(carry: PlayerCarryItem): { icon: string; label: string } {
  switch (carry.kind) {
    case 'empty':
      return { icon: '🐾', label: 'てぶら' };
    case 'tea':
      return { icon: '🍵', label: 'あたたかいお茶' };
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
    case 'dirty_dishes':
      return { icon: '🍽️', label: '食べ終わった食器（洗い場へ）' };
    case 'clean_dishes':
      return { icon: '✨', label: 'ピカピカ食器（食器戸棚へ）' };
  }
}
