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

export class UIController {
  private screens: Record<ScreenId, HTMLElement>;
  private toastTimer: number | null = null;
  private lastTicketsHtml = '';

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

    // 2. Top-Left Overcooked-style floating Order Tickets (ONLY while active orders exist!)
    const ticketsEl = document.getElementById('hud-tickets');
    if (ticketsEl) {
      const cards: string[] = [];

      // 2a. Order memos in player's pocket waiting to tell Chef
      for (const memo of snapshot.player.memos) {
        const badge = TABLES.find((t) => t.id === memo.tableId)?.badge ?? memo.tableId;
        const lunch = memo.menuChoice === 'A' ? snapshot.menu.lunchA : snapshot.menu.lunchB;
        cards.push(`
          <div class="order-ticket ticket-memo">
            <div class="ot-head">
              <span class="ot-seat">${badge}</span>
              <span class="ot-choice choice-${memo.menuChoice.toLowerCase()}">${memo.menuChoice}</span>
              <span class="ot-tag">📝 料理長へ</span>
            </div>
            <div class="ot-icons">
              <span class="ot-ic todo">${lunch.sideType === 'salad' ? '🥗' : '🥢'}</span>
              <span class="ot-ic todo">🍲</span>
              <span class="ot-ic todo">🍳</span>
            </div>
          </div>
        `);
      }

      // 2b. Orders relayed to Chef (either waiting for tray or actively on prep counter)
      const activeTableIds = new Set<number>();
      for (const tray of snapshot.trays) {
        activeTableIds.add(tray.tableId);
        const badge = TABLES.find((t) => t.id === tray.tableId)?.badge ?? tray.tableId;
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

        const sideCls = sideDone
          ? 'ok'
          : tray.sideState === 'salad_undressed'
            ? 'warn'
            : 'todo';
        const sideLabel =
          tray.sideState === 'salad_undressed'
            ? '🥗ドレ'
            : tray.requiredSide === 'salad'
              ? sideDone ? '🥗✓' : '🥗'
              : sideDone ? '🥢✓' : '🥢';

        cards.push(`
          <div class="order-ticket ${complete ? 'ticket-ready' : ''}">
            <div class="ot-head">
              <span class="ot-seat">${badge}</span>
              <span class="ot-choice choice-${tray.menuChoice.toLowerCase()}">${tray.menuChoice}</span>
              ${complete ? '<span class="ot-tag ready">✨配膳OK</span>' : '<span class="ot-tag prep">準備中</span>'}
            </div>
            <div class="ot-icons">
              <span class="ot-ic ${sideCls}">${sideLabel}</span>
              <span class="ot-ic ${tray.hasSoup ? 'ok' : 'todo'}">${tray.hasSoup ? '🍲✓' : '🍲'}</span>
              <span class="ot-ic ${tray.hasMain ? 'ok' : 'todo'}">${tray.hasMain ? '🍳✓' : '🍳'}</span>
            </div>
            <div class="ot-cook-bar">
              <div class="ot-cook-fill ${tray.hasMain ? 'done' : ''}" style="width:${cookPct}%"></div>
            </div>
          </div>
        `);
      }

      for (const ord of snapshot.chefOrders) {
        if (ord.status === 'plated' || activeTableIds.has(ord.tableId)) continue;
        const badge = TABLES.find((t) => t.id === ord.tableId)?.badge ?? ord.tableId;
        const lunch = ord.menuChoice === 'A' ? snapshot.menu.lunchA : snapshot.menu.lunchB;
        const cookPct =
          ord.status === 'ready_waiting_tray'
            ? 100
            : ord.status === 'cooking'
              ? Math.round(ord.cookProgress * 100)
              : 0;
        cards.push(`
          <div class="order-ticket ticket-need-tray">
            <div class="ot-head">
              <span class="ot-seat">${badge}</span>
              <span class="ot-choice choice-${ord.menuChoice.toLowerCase()}">${ord.menuChoice}</span>
              <span class="ot-tag">🪵おぼん未</span>
            </div>
            <div class="ot-icons">
              <span class="ot-ic todo">${lunch.sideType === 'salad' ? '🥗' : '🥢'}</span>
              <span class="ot-ic todo">🍲</span>
              <span class="ot-ic ${cookPct >= 100 ? 'warn' : 'todo'}">🍳</span>
            </div>
            <div class="ot-cook-bar">
              <div class="ot-cook-fill" style="width:${cookPct}%"></div>
            </div>
          </div>
        `);
      }

      const nextHtml = cards.join('');
      if (nextHtml !== this.lastTicketsHtml) {
        this.lastTicketsHtml = nextHtml;
        ticketsEl.innerHTML = nextHtml;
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
        actionPill.innerHTML = `<kbd>Space</kbd> ${snapshot.activeHint.actionText}`;
        actionPill.classList.remove('hidden');
      } else {
        actionPill.classList.add('hidden');
      }
    }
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
