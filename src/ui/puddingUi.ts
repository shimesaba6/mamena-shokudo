import { getCatSprite } from '../assets/spriteLoader';
import type { SoundEffectKey } from '../audio/soundEngine';
import {
  getPuddingRecipeById,
  PUDDING_RECIPES,
  PuddingEngine,
  type PuddingCompletionResult,
  type PuddingMinutes,
  type PuddingRecipeDef,
  type PuddingRecipeId,
  type PuddingTempC,
  type PuddingWholeEggs,
  type PuddingYolks,
} from '../engine/puddingEngine';

export interface PuddingUiCallbacks {
  getMakerName: () => string;
  onSound: (key: SoundEffectKey) => void;
  onCompleted: (result: PuddingCompletionResult) => void;
  onClose?: () => void;
}

interface DexCellRefs {
  btn: HTMLButtonElement;
  artEl: HTMLElement;
  nameEl: HTMLElement;
  lastDiscovered: boolean;
}

/**
 * プリン作りミニゲーム＆プリン図鑑 2DオーバーレイUI（スマホ横持ち 844×390 / 667×375 1画面完結）
 * - DOM要素参照をキャッシュし、差分更新のみを実行（毎フレームの innerHTML 再生成ゼロ）
 * - 攻略ヒント・配合傾向・カラメル段階ラベルは一切表示しない
 */
export class PuddingUiController {
  private readonly engine = new PuddingEngine();
  private openFlag = false;
  private activeTab: 'make' | 'dex' = 'make';
  private selectedDexId: PuddingRecipeId = PUDDING_RECIPES[0].id;

  private holdingMix = false;
  private mixSoundAccum = 0;
  private caramelSoundAccum = 0;
  private lastStepRendered = '';
  private lastMixSubRendered = '';
  private lastBakeSubRendered = '';
  private lastDexCountRendered = -1;
  private lastSelectedDexRendered = '';

  // Cached DOM references
  private modalEl: HTMLElement | null = null;
  private tabMakeBtn: HTMLButtonElement | null = null;
  private tabDexBtn: HTMLButtonElement | null = null;
  private viewMakeEl: HTMLElement | null = null;
  private viewDexEl: HTMLElement | null = null;
  private stepDots: HTMLElement[] = [];

  private stepPanels = new Map<string, HTMLElement>();
  private wholeEggBtns: HTMLButtonElement[] = [];
  private yolkBtns: HTMLButtonElement[] = [];
  private eggBowlSvgWrap: HTMLElement | null = null;
  private lastEggVisualKey = '';

  private mixTitleEl: HTMLElement | null = null;
  private mixFillEl: HTMLElement | null = null;
  private mixActionBtn: HTMLButtonElement | null = null;
  private mixBowlVisualEl: HTMLElement | null = null;

  private caramelLiquidEl: HTMLElement | null = null;
  private caramelBubbleGroupEl: HTMLElement | null = null;
  private caramelSteamGroupEl: HTMLElement | null = null;

  private tempBtns: HTMLButtonElement[] = [];
  private minBtns: HTMLButtonElement[] = [];

  private bakeSceneEl: HTMLElement | null = null;
  private bakeLabelEl: HTMLElement | null = null;
  private bakeFillEl: HTMLElement | null = null;
  private bakeClockEl: HTMLElement | null = null;

  private resArtEl: HTMLElement | null = null;
  private resNewBadgeEl: HTMLElement | null = null;
  private resNameEl: HTMLElement | null = null;
  private resMemoEl: HTMLElement | null = null;
  private resHaruCommentEl: HTMLElement | null = null;
  private resChefCanvas: HTMLCanvasElement | null = null;
  private chefPortraitDrawn = false;

  private dexGridEl: HTMLElement | null = null;
  private dexCells = new Map<PuddingRecipeId, DexCellRefs>();
  private dexDetailArtEl: HTMLElement | null = null;
  private dexDetailNameEl: HTMLElement | null = null;
  private dexDetailCommentEl: HTMLElement | null = null;
  private dexDetailMemoEl: HTMLElement | null = null;

  constructor(private cb: PuddingUiCallbacks) {
    this.cacheDom();
    this.buildStaticDexGrid();
    this.bindEvents();
  }

  private cacheDom(): void {
    this.modalEl = document.getElementById('pudding-modal');
    this.tabMakeBtn = document.getElementById('btn-pudding-tab-make') as HTMLButtonElement | null;
    this.tabDexBtn = document.getElementById('btn-pudding-tab-dex') as HTMLButtonElement | null;
    this.viewMakeEl = document.getElementById('pudding-view-make');
    this.viewDexEl = document.getElementById('pudding-view-dex');
    this.stepDots = Array.from(document.querySelectorAll<HTMLElement>('.pud-step-dot'));

    for (const key of ['eggs', 'mix', 'caramel', 'oven', 'baking', 'result']) {
      const el = document.getElementById(`pudding-step-${key}`);
      if (el) this.stepPanels.set(key, el);
    }

    this.wholeEggBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-whole-egg]'));
    this.yolkBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-yolk]'));
    this.eggBowlSvgWrap = document.getElementById('pud-egg-bowl-art');

    this.mixTitleEl = document.getElementById('pud-mix-title');
    this.mixFillEl = document.getElementById('pud-mix-bar-fill');
    this.mixActionBtn = document.getElementById('btn-pud-mix-action') as HTMLButtonElement | null;
    this.mixBowlVisualEl = document.getElementById('pud-mix-visual');

    this.caramelLiquidEl = document.getElementById('pud-caramel-liquid');
    this.caramelBubbleGroupEl = document.getElementById('pud-caramel-bubbles');
    this.caramelSteamGroupEl = document.getElementById('pud-caramel-steam');

    this.tempBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-pud-temp]'));
    this.minBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-pud-min]'));

    this.bakeSceneEl = document.getElementById('pud-bake-scene');
    this.bakeLabelEl = document.getElementById('pud-bake-label');
    this.bakeFillEl = document.getElementById('pud-bake-bar-fill');
    this.bakeClockEl = document.getElementById('pud-bake-clock');

    this.resArtEl = document.getElementById('pud-res-art');
    this.resNewBadgeEl = document.getElementById('pud-res-new-badge');
    this.resNameEl = document.getElementById('pud-res-name');
    this.resMemoEl = document.getElementById('pud-res-memo');
    this.resHaruCommentEl = document.getElementById('pud-res-haru');
    this.resChefCanvas = document.getElementById('pud-res-chef-canvas') as HTMLCanvasElement | null;

    this.dexGridEl = document.getElementById('pudding-dex-grid');
    this.dexDetailArtEl = document.getElementById('pud-dex-detail-art');
    this.dexDetailNameEl = document.getElementById('pud-dex-detail-name');
    this.dexDetailCommentEl = document.getElementById('pud-dex-detail-comment');
    this.dexDetailMemoEl = document.getElementById('pud-dex-detail-memo');
  }

  /** 3×3 図鑑グリッドを初回のみ構築し、以降は差分パッチのみ行う */
  private buildStaticDexGrid(): void {
    if (!this.dexGridEl) return;
    this.dexGridEl.innerHTML = '';
    this.dexCells.clear();

    for (const rec of PUDDING_RECIPES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pud-dex-cell is-locked';
      btn.dataset.recipeId = rec.id;

      const artEl = document.createElement('div');
      artEl.className = 'pdc-art';
      artEl.innerHTML = buildSilhouettePuddingSvg();

      const nameEl = document.createElement('span');
      nameEl.className = 'pdc-name';
      nameEl.textContent = '？？？';

      btn.append(artEl, nameEl);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.cb.onSound('orderPop');
        this.selectedDexId = rec.id;
        this.refreshDexDetail();
        this.highlightSelectedDexCell();
      });

      this.dexGridEl.appendChild(btn);
      this.dexCells.set(rec.id, { btn, artEl, nameEl, lastDiscovered: false });
    }
  }

  private bindEvents(): void {
    this.modalEl?.addEventListener('pointerdown', (e) => e.stopPropagation());

    document.getElementById('btn-pudding-close')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.close();
    });

    this.tabMakeBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.cb.onSound('orderPop');
      this.setTab('make');
    });

    this.tabDexBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.cb.onSound('orderPop');
      this.setTab('dex');
    });

    // Step 1: Eggs selection (NO hints!)
    for (const btn of this.wholeEggBtns) {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const val = Number(btn.dataset.wholeEgg) as PuddingWholeEggs;
        if (val === 1 || val === 2 || val === 3) {
          this.cb.onSound('orderPop');
          this.engine.setWholeEggs(val);
          this.syncEggStepUi();
        }
      });
    }
    for (const btn of this.yolkBtns) {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const val = Number(btn.dataset.yolk) as PuddingYolks;
        if (val === 0 || val === 1 || val === 2) {
          this.cb.onSound('orderPop');
          this.engine.setYolks(val);
          this.syncEggStepUi();
        }
      });
    }
    document.getElementById('btn-pud-to-mix')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.cb.onSound('orderPop');
      this.engine.beginMixStep();
      this.syncStepView();
    });

    // Step 2: Whisk (tap OR hold) -> Strain (hold)
    const releaseMixHold = () => {
      this.holdingMix = false;
      this.mixBowlVisualEl?.classList.remove('is-active');
    };
    this.mixActionBtn?.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      this.holdingMix = true;
      this.mixBowlVisualEl?.classList.add('is-active');
      if (this.engine.mixSubPhase === 'whisk') {
        this.cb.onSound('puddingMix');
        const ev = this.engine.advanceMix(0.14);
        this.handleMixEvent(ev);
      } else {
        this.cb.onSound('puddingMix');
      }
      this.syncMixProgressUi();
    });
    this.mixActionBtn?.addEventListener('pointerup', releaseMixHold);
    this.mixActionBtn?.addEventListener('pointercancel', releaseMixHold);
    this.mixActionBtn?.addEventListener('pointerleave', releaseMixHold);

    // Step 3: Caramel QTE stop button
    document.getElementById('btn-pud-stop-caramel')?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.engine.step !== 'caramel') return;
      this.engine.stopCaramelHeat();
      this.cb.onSound('get');
      this.syncStepView();
    });

    // Step 4: Water-bath Oven temp & time (NO hints!)
    for (const btn of this.tempBtns) {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const t = Number(btn.dataset.pudTemp) as PuddingTempC;
        if (t === 140 || t === 150 || t === 160) {
          this.cb.onSound('orderPop');
          this.engine.setTempC(t);
          this.syncOvenStepUi();
        }
      });
    }
    for (const btn of this.minBtns) {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const m = Number(btn.dataset.pudMin) as PuddingMinutes;
        if (m === 48 || m === 50 || m === 52) {
          this.cb.onSound('orderPop');
          this.engine.setMinutes(m);
          this.syncOvenStepUi();
        }
      });
    }
    document.getElementById('btn-pud-start-bake')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.cb.onSound('sizzle');
      this.engine.beginBakingStep();
      this.syncStepView();
    });

    // Step 5: Result actions
    document.getElementById('btn-pud-again')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.cb.onSound('orderPop');
      this.engine.startNewSession();
      this.syncStepView();
    });
    document.getElementById('btn-pud-open-dex')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.cb.onSound('orderPop');
      if (this.engine.lastCompletion) {
        this.selectedDexId = this.engine.lastCompletion.recipe.id;
      }
      this.setTab('dex');
    });
    document.getElementById('btn-pud-done')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.close();
    });
  }

  public isOpen(): boolean {
    return this.openFlag;
  }

  public open(initialTab: 'make' | 'dex' = 'make'): void {
    this.openFlag = true;
    this.holdingMix = false;
    this.engine.startNewSession();
    this.lastStepRendered = '';
    this.lastMixSubRendered = '';
    this.lastBakeSubRendered = '';
    this.modalEl?.classList.remove('hidden');
    this.refreshDexGrid();
    this.setTab(initialTab);
    this.syncStepView();
    this.cb.onSound('orderPop');
  }

  public close(): void {
    if (!this.openFlag) return;
    this.openFlag = false;
    this.holdingMix = false;
    this.mixBowlVisualEl?.classList.remove('is-active');
    this.modalEl?.classList.add('hidden');
    this.cb.onClose?.();
  }

  public reset(): void {
    this.openFlag = false;
    this.holdingMix = false;
    this.modalEl?.classList.add('hidden');
  }

  private setTab(tab: 'make' | 'dex'): void {
    this.activeTab = tab;
    this.holdingMix = false;
    this.tabMakeBtn?.classList.toggle('is-active', tab === 'make');
    this.tabDexBtn?.classList.toggle('is-active', tab === 'dex');
    this.viewMakeEl?.classList.toggle('hidden', tab !== 'make');
    this.viewDexEl?.classList.toggle('hidden', tab !== 'dex');
    if (tab === 'dex') {
      this.refreshDexGrid();
      this.refreshDexDetail();
      this.highlightSelectedDexCell();
    }
  }

  /** メインループから毎フレーム呼び出し（開いている時だけ安全に進行） */
  public tick(dt: number): void {
    if (!this.openFlag || this.activeTab !== 'make') return;

    if (this.engine.step === 'mix' && this.holdingMix) {
      const rate = this.engine.mixSubPhase === 'whisk' ? 0.52 : 0.65;
      const ev = this.engine.advanceMix(dt * rate);
      this.mixSoundAccum += dt;
      if (this.mixSoundAccum >= 0.24) {
        this.mixSoundAccum = 0;
        this.cb.onSound('puddingMix');
      }
      this.handleMixEvent(ev);
      this.syncMixProgressUi();
      return;
    }

    if (this.engine.step === 'caramel' && this.engine.caramelRunning) {
      const autoStopped = this.engine.tickCaramel(dt);
      this.caramelSoundAccum += dt;
      if (this.caramelSoundAccum >= 0.42 && this.engine.caramelProgress > 0.14) {
        this.caramelSoundAccum = 0;
        this.cb.onSound('puddingCaramel');
      }
      this.syncCaramelVisual();
      if (autoStopped) {
        this.cb.onSound('get');
        this.syncStepView();
      }
      return;
    }

    if (this.engine.step === 'baking') {
      const ev = this.engine.tickBaking(dt, this.cb.getMakerName());
      if (ev === 'oven_ding') {
        this.cb.onSound('puddingOvenDing');
      } else if (ev === 'done' && this.engine.lastCompletion) {
        this.cb.onSound('get');
        this.cb.onSound('resultFanfare');
        this.refreshDexGrid();
        this.syncStepView();
        this.cb.onCompleted(this.engine.lastCompletion);
        return;
      }
      this.syncBakingVisual();
    }
  }

  private handleMixEvent(ev: 'none' | 'whisk_done' | 'strain_done'): void {
    if (ev === 'whisk_done') {
      this.holdingMix = false;
      this.mixBowlVisualEl?.classList.remove('is-active');
      this.cb.onSound('get');
      this.syncMixProgressUi();
    } else if (ev === 'strain_done') {
      this.holdingMix = false;
      this.mixBowlVisualEl?.classList.remove('is-active');
      this.cb.onSound('get');
      this.syncStepView();
    }
  }

  private syncStepView(): void {
    const step = this.engine.step;
    if (step !== this.lastStepRendered) {
      this.lastStepRendered = step;
      for (const [k, el] of this.stepPanels.entries()) {
        el.classList.toggle('hidden', k !== step);
      }
      const stepOrder = ['eggs', 'mix', 'caramel', 'oven', 'baking', 'result'];
      const curIdx = stepOrder.indexOf(step);
      this.stepDots.forEach((dot, idx) => {
        dot.classList.toggle('is-active', idx === Math.min(curIdx, this.stepDots.length - 1));
        dot.classList.toggle('is-done', idx < curIdx);
      });
    }

    if (step === 'eggs') {
      this.syncEggStepUi();
    } else if (step === 'mix') {
      this.syncMixProgressUi();
    } else if (step === 'caramel') {
      this.syncCaramelVisual();
    } else if (step === 'oven') {
      this.syncOvenStepUi();
    } else if (step === 'baking') {
      this.syncBakingVisual();
    } else if (step === 'result') {
      this.syncResultUi();
    }
  }

  private syncEggStepUi(): void {
    for (const btn of this.wholeEggBtns) {
      btn.classList.toggle('is-selected', Number(btn.dataset.wholeEgg) === this.engine.wholeEggs);
    }
    for (const btn of this.yolkBtns) {
      btn.classList.toggle('is-selected', Number(btn.dataset.yolk) === this.engine.yolks);
    }
    const key = `${this.engine.wholeEggs}:${this.engine.yolks}`;
    if (key !== this.lastEggVisualKey && this.eggBowlSvgWrap) {
      this.lastEggVisualKey = key;
      this.eggBowlSvgWrap.innerHTML = buildEggBowlSvg(this.engine.wholeEggs, this.engine.yolks);
    }
  }

  private syncMixProgressUi(): void {
    const sub = this.engine.mixSubPhase;
    if (sub !== this.lastMixSubRendered) {
      this.lastMixSubRendered = sub;
      if (this.mixTitleEl) {
        this.mixTitleEl.textContent =
          sub === 'whisk' ? '① 卵液をやさしく混ぜよう' : '② 茶こしでなめらかに濾そう';
      }
      if (this.mixActionBtn) {
        this.mixActionBtn.textContent =
          sub === 'whisk' ? '🥄 混ぜる（タップ／長押し）' : '🫖 茶こしで濾す（長押し）';
      }
      this.mixBowlVisualEl?.classList.toggle('is-straining', sub === 'strain');
    }
    const pct = Math.round(
      (sub === 'whisk' ? this.engine.mixProgress : this.engine.strainProgress) * 100
    );
    if (this.mixFillEl) {
      this.mixFillEl.style.width = `${pct}%`;
    }
  }

  /** カラメル鍋の色・泡立ち・湯気のみをリアルタイム変化（段階名や攻略ラインは一切出さない！） */
  private syncCaramelVisual(): void {
    const p = this.engine.caramelProgress;
    const color = sampleCaramelHex(p);
    if (this.caramelLiquidEl) {
      this.caramelLiquidEl.style.background = `radial-gradient(circle at 38% 34%, ${lightenHex(color, 26)} 0%, ${color} 68%, ${darkenHex(color, 22)} 100%)`;
    }
    if (this.caramelBubbleGroupEl) {
      const bubbleOpacity = p < 0.08 ? 0.08 : Math.min(1, 0.15 + p * 0.95);
      this.caramelBubbleGroupEl.style.opacity = bubbleOpacity.toFixed(2);
      this.caramelBubbleGroupEl.classList.toggle('is-vigorous', p >= 0.45);
    }
    if (this.caramelSteamGroupEl) {
      const steamOpacity = p < 0.32 ? 0 : Math.min(0.95, (p - 0.32) * 1.45);
      this.caramelSteamGroupEl.style.opacity = steamOpacity.toFixed(2);
      this.caramelSteamGroupEl.classList.toggle('is-dark-smoke', p >= 0.76);
    }
  }

  private syncOvenStepUi(): void {
    for (const btn of this.tempBtns) {
      btn.classList.toggle('is-selected', Number(btn.dataset.pudTemp) === this.engine.tempC);
    }
    for (const btn of this.minBtns) {
      btn.classList.toggle('is-selected', Number(btn.dataset.pudMin) === this.engine.minutes);
    }
  }

  private syncBakingVisual(): void {
    const sub = this.engine.bakeSubPhase;
    if (sub !== this.lastBakeSubRendered) {
      this.lastBakeSubRendered = sub;
      this.bakeSceneEl?.classList.toggle('is-chilling', sub === 'chill');
      if (this.bakeLabelEl) {
        this.bakeLabelEl.textContent =
          sub === 'oven'
            ? `🔥 ${this.engine.tempC}℃の湯煎オーブンでじっくり焼き中…`
            : '❄️ 粗熱をとって冷蔵庫でひんやり冷やし中…';
      }
    }
    const pct = Math.round(this.engine.bakeProgress * 100);
    if (this.bakeFillEl) {
      this.bakeFillEl.style.width = `${pct}%`;
    }
    if (this.bakeClockEl) {
      if (sub === 'oven') {
        const curMin = Math.min(
          this.engine.minutes,
          Math.floor(this.engine.bakeProgress * this.engine.minutes)
        );
        this.bakeClockEl.textContent = `${curMin} / ${this.engine.minutes} 分`;
      } else {
        this.bakeClockEl.textContent = '❄️ ひんやり仕上げ中…';
      }
    }
  }

  private syncResultUi(): void {
    const comp = this.engine.lastCompletion;
    if (!comp) return;
    if (this.resArtEl) {
      this.resArtEl.innerHTML = buildPuddingIllustrationSvg(comp.recipe, 118);
    }
    this.resNewBadgeEl?.classList.toggle('hidden', !comp.isNewDiscovery);
    if (this.resNameEl) {
      this.resNameEl.textContent = comp.recipe.name;
    }
    if (this.resMemoEl) {
      this.resMemoEl.textContent = `今回のレシピメモ：${comp.memoText}`;
    }
    if (this.resHaruCommentEl) {
      this.resHaruCommentEl.textContent = `「${comp.recipe.haruComment}」`;
    }
    this.drawChefPortraitOnce();
  }

  private drawChefPortraitOnce(): void {
    if (this.chefPortraitDrawn || !this.resChefCanvas) return;
    const sp = getCatSprite('chef');
    if (!sp) return;
    const ctx = this.resChefCanvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, this.resChefCanvas.width, this.resChefCanvas.height);
    const { bounds } = sp;
    const pad = 4;
    const scale = Math.min(
      (this.resChefCanvas.width - pad * 2) / bounds.w,
      (this.resChefCanvas.height - pad * 2) / bounds.h
    );
    const dw = bounds.w * scale;
    const dh = bounds.h * scale;
    ctx.drawImage(
      sp.canvas,
      bounds.x,
      bounds.y,
      bounds.w,
      bounds.h,
      (this.resChefCanvas.width - dw) / 2,
      (this.resChefCanvas.height - dh) / 2,
      dw,
      dh
    );
    this.chefPortraitDrawn = true;
  }

  private refreshDexGrid(): void {
    const dex = this.engine.getDex();
    const count = this.engine.getDiscoveredCount();
    if (this.tabDexBtn && count !== this.lastDexCountRendered) {
      this.lastDexCountRendered = count;
      this.tabDexBtn.textContent = `📖 プリン図鑑 (${count}/9)`;
    }

    for (const rec of PUDDING_RECIPES) {
      const cell = this.dexCells.get(rec.id);
      if (!cell) continue;
      const isDisc = Boolean(dex.discovered[rec.id]);
      if (isDisc !== cell.lastDiscovered) {
        cell.lastDiscovered = isDisc;
        cell.btn.classList.toggle('is-locked', !isDisc);
        cell.btn.classList.toggle('is-discovered', isDisc);
        cell.artEl.innerHTML = isDisc
          ? buildPuddingIllustrationSvg(rec, 46)
          : buildSilhouettePuddingSvg();
        cell.nameEl.textContent = isDisc ? rec.shortName : '？？？';
      }
    }
  }

  private highlightSelectedDexCell(): void {
    for (const [id, cell] of this.dexCells.entries()) {
      cell.btn.classList.toggle('is-selected', id === this.selectedDexId);
    }
  }

  private refreshDexDetail(): void {
    const rec = getPuddingRecipeById(this.selectedDexId);
    const entry = this.engine.getDex().discovered[rec.id];
    const key = `${rec.id}|${entry ? entry.lastMemo : 'locked'}`;
    if (key === this.lastSelectedDexRendered) return;
    this.lastSelectedDexRendered = key;

    if (!entry) {
      if (this.dexDetailArtEl) {
        this.dexDetailArtEl.innerHTML = buildSilhouettePuddingSvg(86);
      }
      if (this.dexDetailNameEl) this.dexDetailNameEl.textContent = '？？？';
      if (this.dexDetailCommentEl) {
        this.dexDetailCommentEl.textContent = 'まだ出会っていないプリンだよ。いろいろ試して見つけてみよう🍮';
      }
      if (this.dexDetailMemoEl) {
        this.dexDetailMemoEl.textContent = '';
      }
      return;
    }

    if (this.dexDetailArtEl) {
      this.dexDetailArtEl.innerHTML = buildPuddingIllustrationSvg(rec, 96);
    }
    if (this.dexDetailNameEl) {
      this.dexDetailNameEl.textContent = rec.name;
    }
    if (this.dexDetailCommentEl) {
      this.dexDetailCommentEl.textContent = `料理長「${rec.haruComment}」`;
    }
    if (this.dexDetailMemoEl) {
      this.dexDetailMemoEl.textContent = `記録メモ：${entry.lastMemo}（${entry.count}回作成）`;
    }
  }
}

// ---- Lightweight Pure SVG Generators (Zero External Asset Risk, Crisp at Any DPR!) ----

function buildEggBowlSvg(whole: number, yolks: number): string {
  const wholeIcons: string[] = [];
  for (let i = 0; i < whole; i++) {
    const x = 40 + i * 24;
    wholeIcons.push(
      `<g transform="translate(${x}, 40)">
        <ellipse cx="0" cy="0" rx="10" ry="13" fill="#fff8eb" stroke="#c9a87a" stroke-width="1.6"/>
        <ellipse cx="-2" cy="-3" rx="3" ry="5" fill="#ffffff" opacity="0.7"/>
      </g>`
    );
  }
  const yolkIcons: string[] = [];
  for (let i = 0; i < yolks; i++) {
    const x = 52 + i * 26;
    yolkIcons.push(
      `<g transform="translate(${x}, 68)">
        <circle cx="0" cy="0" r="9.5" fill="#f7a81b" stroke="#c7740c" stroke-width="1.5"/>
        <circle cx="-3" cy="-3" r="2.8" fill="#ffe48f" opacity="0.85"/>
      </g>`
    );
  }
  return `<svg viewBox="0 0 140 102" class="pud-egg-svg" aria-hidden="true">
    <ellipse cx="70" cy="86" rx="54" ry="10" fill="rgba(54,30,10,0.16)"/>
    <path d="M18 52 C18 86, 122 86, 122 52 Z" fill="#efe6d6" stroke="#b09169" stroke-width="2.2"/>
    <ellipse cx="70" cy="52" rx="52" ry="15" fill="#fbf5e8" stroke="#b09169" stroke-width="2"/>
    ${wholeIcons.join('')}
    ${yolkIcons.join('')}
  </svg>`;
}

function buildSilhouettePuddingSvg(size = 44): string {
  return `<svg viewBox="0 0 100 84" width="${size}" height="${Math.round(size * 0.84)}" aria-hidden="true">
    <ellipse cx="50" cy="70" rx="38" ry="9" fill="#d5c6b0"/>
    <path d="M24 65 L32 24 C34 19, 66 19, 68 24 L76 65 Z" fill="#7d6956" opacity="0.65"/>
    <text x="50" y="51" text-anchor="middle" fill="#fffaf0" font-size="22" font-weight="900">?</text>
  </svg>`;
}

function buildPuddingIllustrationSvg(rec: PuddingRecipeDef, size = 104): string {
  const h = Math.round(38 * rec.heightScale);
  const topY = 66 - h;
  const caramelH = Math.round(h * 0.3);
  const suDots = rec.hasSuDots
    ? `<g fill="${rec.bodyShadowColor}" opacity="0.72">
        <circle cx="38" cy="${topY + Math.round(h * 0.56)}" r="2.2"/>
        <circle cx="48" cy="${topY + Math.round(h * 0.7)}" r="2.5"/>
        <circle cx="59" cy="${topY + Math.round(h * 0.52)}" r="2"/>
        <circle cx="63" cy="${topY + Math.round(h * 0.74)}" r="2.4"/>
        <circle cx="42" cy="${topY + Math.round(h * 0.8)}" r="1.8"/>
      </g>`
    : '';
  const creamTop = rec.hasCreamTop
    ? `<g>
        <path d="M42 ${topY + 1} C42 ${topY - 9}, 58 ${topY - 9}, 58 ${topY + 1} Z" fill="#fffef9" stroke="#e5dcc8" stroke-width="1.2"/>
        <circle cx="50" cy="${topY - 9}" r="4.8" fill="#d9383a"/>
        <circle cx="48.5" cy="${topY - 10.5}" r="1.4" fill="#ff9ca0"/>
      </g>`
    : '';

  return `<svg viewBox="0 0 100 84" width="${size}" height="${Math.round(size * 0.84)}" aria-hidden="true">
    <ellipse cx="50" cy="72" rx="42" ry="9.5" fill="rgba(54,28,8,0.18)"/>
    <ellipse cx="50" cy="69" rx="40" ry="9.5" fill="#fffdf7" stroke="#d4c5ae" stroke-width="1.8"/>
    <ellipse cx="50" cy="68" rx="30" ry="6.2" fill="${rec.caramelColor}" opacity="0.88"/>
    <path d="M23 66 L32 ${topY} C34 ${topY - 5}, 66 ${topY - 5}, 68 ${topY} L77 66 C77 70, 23 70, 23 66 Z" fill="${rec.bodyColor}" stroke="${rec.bodyShadowColor}" stroke-width="1.5"/>
    <path d="M29 ${topY + caramelH} L32 ${topY} C34 ${topY - 5}, 66 ${topY - 5}, 68 ${topY} L71 ${topY + caramelH} C63 ${topY + caramelH + 5}, 56 ${topY + caramelH - 2}, 50 ${topY + caramelH + 4} C43 ${topY + caramelH + 7}, 36 ${topY + caramelH - 2}, 29 ${topY + caramelH} Z" fill="${rec.caramelColor}"/>
    <ellipse cx="42" cy="${topY + 4}" rx="7" ry="2.2" fill="#ffffff" opacity="0.34"/>
    ${suDots}
    ${creamTop}
  </svg>`;
}

// Smooth color interpolation for caramel saucepan (clear syrup -> gold -> amber -> mahogany -> dark roast)
const CARAMEL_STOPS: Array<{ t: number; rgb: [number, number, number] }> = [
  { t: 0.0, rgb: [248, 240, 215] },
  { t: 0.22, rgb: [236, 186, 86] },
  { t: 0.45, rgb: [188, 102, 26] },
  { t: 0.68, rgb: [110, 42, 12] },
  { t: 0.86, rgb: [56, 20, 8] },
  { t: 1.0, rgb: [30, 12, 6] },
];

function sampleCaramelHex(tRaw: number): string {
  const t = Math.max(0, Math.min(1, tRaw));
  for (let i = 0; i < CARAMEL_STOPS.length - 1; i++) {
    const a = CARAMEL_STOPS[i];
    const b = CARAMEL_STOPS[i + 1];
    if (t >= a.t && t <= b.t) {
      const f = (t - a.t) / Math.max(0.0001, b.t - a.t);
      const r = Math.round(a.rgb[0] + (b.rgb[0] - a.rgb[0]) * f);
      const g = Math.round(a.rgb[1] + (b.rgb[1] - a.rgb[1]) * f);
      const bl = Math.round(a.rgb[2] + (b.rgb[2] - a.rgb[2]) * f);
      return rgbToHex(r, g, bl);
    }
  }
  return '#1e0c06';
}

function rgbToHex(r: number, g: number, b: number): string {
  const c = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

function lightenHex(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  return rgbToHex(((n >> 16) & 255) + amt, ((n >> 8) & 255) + amt, (n & 255) + amt);
}

function darkenHex(hex: string, amt: number): string {
  return lightenHex(hex, -amt);
}
