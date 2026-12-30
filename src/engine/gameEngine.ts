import { CUSTOMER_CATS, getCatById } from '../data/cats';
import {
  DIFFICULTIES,
  LAST_ORDER_REMAINING_SECONDS,
  SHIFT_DURATION_SECONDS,
} from '../data/difficulty';
import {
  buildMapData,
  CHEF_HOME,
  CHEF_REGISTER_POS,
  CHEF_STOVE_POS,
  ENTRANCE_EXIT,
  ENTRANCE_SPAWN,
  MAP_COLS,
  MAP_ROWS,
  PLAYER_SPAWN,
  REGISTER_QUEUE_POSITIONS,
  STATIONS,
  TABLES,
  TRAY_SLOTS,
  type MapData,
} from '../data/mapLayout';
import type { SoundEngine } from '../audio/soundEngine';
import type {
  ChefEntity,
  ChefOrder,
  CustomerEntity,
  DailyMenu,
  DifficultyConfig,
  DifficultyKey,
  EvaluationResult,
  FloatingEffect,
  GameMetrics,
  GridPoint,
  InteractHint,
  KitchenTray,
  PendingTarget,
  PlayerEntity,
  SideType,
  StationDef,
  TableDef,
  TableRuntime,
} from '../types/game';
import { createEmptyMetrics, evaluateShift } from './evaluator';
import { findBestPathToAny, findPath, isWalkableTile } from './pathfinding';

export interface GameSnapshot {
  elapsedSec: number;
  remainingSec: number;
  clockText: string;
  isLastOrder: boolean;
  paused: boolean;
  finished: boolean;
  difficulty: DifficultyConfig;
  menu: DailyMenu;
  player: PlayerEntity;
  chef: ChefEntity;
  customers: CustomerEntity[];
  tables: TableRuntime[];
  trays: KitchenTray[];
  chefOrders: ChefOrder[];
  effects: FloatingEffect[];
  metrics: GameMetrics;
  activeHint: InteractHint | null;
}

export class GameEngine {
  public readonly map: MapData;
  private sound: SoundEngine;

  public difficulty: DifficultyConfig = DIFFICULTIES.normal;
  public menu!: DailyMenu;

  public elapsedSec = 0;
  public paused = false;
  public finished = false;
  public lastOrderAnnounced = false;

  public player!: PlayerEntity;
  public chef!: ChefEntity;
  public customers: CustomerEntity[] = [];
  public tables: TableRuntime[] = [];
  public trays: KitchenTray[] = [];
  public chefOrders: ChefOrder[] = [];
  public effects: FloatingEffect[] = [];
  public metrics: GameMetrics = createEmptyMetrics();
  public activeHint: InteractHint | null = null;

  private keysHeld = new Set<string>();
  private analogX = 0;
  private analogY = 0;
  private nextUid = 1;
  private nextOrderId = 1;
  private nextEffectId = 1;
  private spawnTimer = 3;
  private wasAtCapacity = false;
  private toastCallback?: (msg: string) => void;
  private finishCallback?: (result: EvaluationResult) => void;

  constructor(sound: SoundEngine) {
    this.map = buildMapData();
    this.sound = sound;
  }

  public setCallbacks(
    onToast: (msg: string) => void,
    onFinish: (result: EvaluationResult) => void
  ): void {
    this.toastCallback = onToast;
    this.finishCallback = onFinish;
  }

  public startNewShift(difficultyKey: DifficultyKey, menu: DailyMenu): void {
    this.difficulty = DIFFICULTIES[difficultyKey];
    this.menu = menu;
    this.elapsedSec = 0;
    this.paused = false;
    this.finished = false;
    this.lastOrderAnnounced = false;
    this.keysHeld.clear();

    this.nextUid = 1;
    this.nextOrderId = 1;
    this.nextEffectId = 1;
    this.spawnTimer = this.difficulty.initialSpawnDelay;
    this.wasAtCapacity = false;
    this.analogX = 0;
    this.analogY = 0;

    this.player = {
      x: PLAYER_SPAWN.x,
      y: PLAYER_SPAWN.y,
      vx: 0,
      vy: 0,
      facing: 1,
      animTime: 0,
      isMoving: false,
      carry: { kind: 'empty' },
      memos: [],
      path: [],
      pendingInteractTarget: null,
      busyAction: null,
      footstepAccum: 0,
    };

    this.chef = {
      x: CHEF_HOME.x,
      y: CHEF_HOME.y,
      facing: -1,
      state: 'idle',
      path: [],
      activeOrderId: null,
      activeCustomerUid: null,
      actionTimer: 0,
      animTime: 0,
      bubbleText: '今日もまめに頑張るにゃ！',
      bubbleTimer: 3.5,
    };

    this.customers = [];
    this.trays = [];
    this.chefOrders = [];
    this.effects = [];
    this.metrics = createEmptyMetrics();
    this.tables = TABLES.map((t) => ({
      tableId: t.id,
      occupantUid: null,
      dirty: false,
      dirtySince: 0,
      hasTeaCup: false,
      hasServedMeal: false,
      servedMenuChoice: null,
    }));
    this.activeHint = null;
  }

  public setKeyState(code: string, down: boolean): void {
    if (down) {
      this.keysHeld.add(code);
    } else {
      this.keysHeld.delete(code);
    }
  }

  public setAnalogInput(x: number, y: number): void {
    this.analogX = x;
    this.analogY = y;
  }

  public clearKeys(): void {
    this.keysHeld.clear();
    this.analogX = 0;
    this.analogY = 0;
  }

  public setPaused(p: boolean): void {
    this.paused = p;
    if (p) this.keysHeld.clear();
  }

  public finishShiftNow(): EvaluationResult {
    this.finished = true;
    this.paused = false;
    const result = evaluateShift(this.metrics, this.difficulty);
    this.sound.play('resultFanfare');
    this.finishCallback?.(result);
    return result;
  }

  public getClockText(): string {
    // 11:30 -> 14:00 (150 in-game minutes across 300 real seconds)
    const ratio = Math.max(0, Math.min(1, this.elapsedSec / SHIFT_DURATION_SECONDS));
    const totalMinutes = 11 * 60 + 30 + Math.floor(ratio * 150);
    const h = Math.floor(totalMinutes / 60);
    const m = totalMinutes % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  public getSnapshot(): GameSnapshot {
    const remainingSec = Math.max(0, SHIFT_DURATION_SECONDS - this.elapsedSec);
    return {
      elapsedSec: this.elapsedSec,
      remainingSec,
      clockText: this.getClockText(),
      isLastOrder: remainingSec <= LAST_ORDER_REMAINING_SECONDS,
      paused: this.paused,
      finished: this.finished,
      difficulty: this.difficulty,
      menu: this.menu,
      player: this.player,
      chef: this.chef,
      customers: this.customers,
      tables: this.tables,
      trays: this.trays,
      chefOrders: this.chefOrders,
      effects: this.effects,
      metrics: this.metrics,
      activeHint: this.activeHint,
    };
  }

  /**
   * Primary keyboard interact trigger (Space / Enter)
   */
  public triggerKeyboardInteract(): void {
    if (this.paused || this.finished) return;
    if (this.player.busyAction) return;

    const hint = this.computeNearestInteractHint();
    if (!hint) return;
    this.executeInteraction(hint.target);
  }

  /**
   * Mouse / Touch click on tile coordinates (world float x, y)
   */
  public handleMapClick(worldX: number, worldY: number): void {
    if (this.paused || this.finished) return;
    this.sound.unlock();

    // Cancel current busy action if player clicks elsewhere
    if (this.player.busyAction) {
      this.player.busyAction = null;
    }

    const tx = Math.floor(worldX);
    const ty = Math.floor(worldY);
    if (tx < 0 || ty < 0 || tx >= MAP_COLS || ty >= MAP_ROWS) return;

    // 1. Check if clicking near Chef (with memos, or general greet)
    const distChef = Math.hypot(worldX - (this.chef.x + 0.5), worldY - (this.chef.y + 0.5));
    if (distChef <= 1.25 && this.player.memos.length > 0) {
      const target: PendingTarget = { kind: 'chef' };
      if (Math.hypot(this.player.x - this.chef.x, this.player.y - this.chef.y) <= 2.6) {
        this.executeInteraction(target);
      } else {
        const chefTile = { x: Math.round(this.chef.x), y: Math.round(this.chef.y) };
        const path = findPath(this.map.solid, this.player, chefTile);
        this.player.path = path;
        this.player.pendingInteractTarget = target;
      }
      return;
    }

    // 2. Check if clicking a specific tray slot on the prep counters
    for (const slot of TRAY_SLOTS) {
      if (Math.hypot(worldX - (slot.x + 0.5), worldY - (slot.y + 0.5)) <= 0.85) {
        const stId = slot.slotId <= 4 ? 'prep_upper' : 'prep_lower';
        this.walkAndInteract({ kind: 'station', stationId: stId, slotId: slot.slotId }, slot.interactTiles);
        return;
      }
    }

    // 3. Check if clicking a Table (or seated customer on that table)
    for (const tbl of TABLES) {
      const inTable =
        worldX >= tbl.x - 0.3 &&
        worldX <= tbl.x + tbl.w + 0.3 &&
        worldY >= tbl.y - 0.8 &&
        worldY <= tbl.y + tbl.h + (tbl.hasSofa ? 1.1 : 0.7);
      const occupant = this.getTableCustomer(tbl.id);
      const inCust =
        occupant &&
        Math.hypot(worldX - (occupant.x + 0.5), worldY - (occupant.y + 0.4)) <= 1.0;
      if (inTable || inCust) {
        this.walkAndInteract({ kind: 'table', tableId: tbl.id }, tbl.interactTiles);
        return;
      }
    }

    // 4. Check if clicking an interactive Station
    for (const st of STATIONS) {
      if (
        st.type !== 'stove' &&
        st.type !== 'oven' &&
        st.type !== 'register' &&
        st.type !== 'bookshelf_decor' &&
        worldX >= st.x - 0.15 &&
        worldX <= st.x + st.w + 0.15 &&
        worldY >= st.y - 0.15 &&
        worldY <= st.y + st.h + 0.15
      ) {
        this.walkAndInteract({ kind: 'station', stationId: st.id }, st.interactTiles);
        return;
      }
    }

    // 5. Otherwise walk to clicked floor tile
    if (isWalkableTile(this.map.solid, tx, ty)) {
      this.player.path = findPath(this.map.solid, this.player, { x: tx, y: ty });
      this.player.pendingInteractTarget = null;
    } else {
      // Walk to closest walkable tile near click
      this.player.path = findPath(this.map.solid, this.player, { x: tx, y: ty });
      this.player.pendingInteractTarget = null;
    }
  }

  private walkAndInteract(target: PendingTarget, interactTiles: GridPoint[]): void {
    // Already close enough?
    const closest = interactTiles.reduce(
      (best, p) => {
        const d = Math.hypot(this.player.x - p.x, this.player.y - p.y);
        return d < best.d ? { d, p } : best;
      },
      { d: Infinity, p: interactTiles[0] }
    );
    if (closest.d <= 1.05) {
      this.player.path = [];
      this.player.pendingInteractTarget = null;
      this.executeInteraction(target);
      return;
    }

    const path = findBestPathToAny(this.map.solid, this.player, interactTiles);
    this.player.path = path;
    this.player.pendingInteractTarget = target;
  }

  public update(dtRaw: number): void {
    if (this.paused || this.finished) return;
    const dt = Math.min(0.05, Math.max(0, dtRaw));

    this.elapsedSec += dt;

    // Last order toast
    const remaining = SHIFT_DURATION_SECONDS - this.elapsedSec;
    if (!this.lastOrderAnnounced && remaining <= LAST_ORDER_REMAINING_SECONDS) {
      this.lastOrderAnnounced = true;
      this.toastCallback?.('🔔 ラストオーダーのお時間です！いま店内にいるお客さんを最後までおもてなししよう');
    }

    // Shift complete at 5:00
    if (this.elapsedSec >= SHIFT_DURATION_SECONDS) {
      this.elapsedSec = SHIFT_DURATION_SECONDS;
      this.finishShiftNow();
      return;
    }

    this.updateSpawner(dt);
    this.updatePlayer(dt);
    this.updateChef(dt);
    this.updateCustomers(dt);
    this.updateEffects(dt);
    this.activeHint = this.computeNearestInteractHint();
  }

  private updateSpawner(dt: number): void {
    const remaining = SHIFT_DURATION_SECONDS - this.elapsedSec;
    if (remaining <= LAST_ORDER_REMAINING_SECONDS) return;

    const activeGuests = this.customers.filter((c) => c.state !== 'leaving').length;
    const freeTables = this.tables.filter((t) => t.occupantUid === null && !t.dirty);

    // 上限人数または満席のときは新規来店を止め、空きが出たあとに一呼吸おいて来店させる
    if (activeGuests >= this.difficulty.maxConcurrentGuests || freeTables.length === 0) {
      this.wasAtCapacity = true;
      return;
    }

    if (this.wasAtCapacity) {
      this.wasAtCapacity = false;
      // 席が空いたらすぐ押し寄せず、7〜11秒ほどゆったり間を空ける
      this.spawnTimer = Math.max(this.spawnTimer, 7 + Math.random() * 4);
    }

    // 営業が進んで店内が完全に空っぽになった場合のみ待ち時間をやや短縮（序盤はゆったり維持）
    if (activeGuests === 0 && this.metrics.totalGuestsArrived > 0 && this.spawnTimer > 7.5) {
      this.spawnTimer = 6.5;
    }

    this.spawnTimer -= dt;
    if (this.spawnTimer > 0) return;

    const chosenTableRt = freeTables[Math.floor(Math.random() * freeTables.length)];
    const tableDef = TABLES.find((t) => t.id === chosenTableRt.tableId)!;

    // Pick a cat species preferring ones not currently in the restaurant
    const presentIds = new Set(this.customers.map((c) => c.catId));
    const freshCats = CUSTOMER_CATS.filter((c) => !presentIds.has(c.id));
    const pool = freshCats.length > 0 ? freshCats : CUSTOMER_CATS;
    const cat = pool[Math.floor(Math.random() * pool.length)];

    // Pick a nice seat on this table
    const seatIndex =
      Math.random() < 0.65
        ? tableDef.primarySeatIndex
        : Math.floor(Math.random() * tableDef.seats.length);

    const approachPath = findBestPathToAny(
      this.map.solid,
      ENTRANCE_SPAWN,
      tableDef.interactTiles
    );

    const cust: CustomerEntity = {
      uid: this.nextUid++,
      catId: cat.id,
      tableId: tableDef.id,
      seatIndex,
      x: ENTRANCE_SPAWN.x,
      y: ENTRANCE_SPAWN.y,
      facing: 1,
      state: 'entering',
      resumeState: 'waiting_tea',
      menuChoice: null,
      path: approachPath,
      stateTimer: 0,
      idleTimer: 0,
      animTime: Math.random() * 6,
      bubbleText: 'こんにちはにゃ♪',
      bubbleTimer: 2.2,
      seatedAt: 0,
      teaServedAt: 0,
      orderReadyAt: 0,
      orderTakenAt: 0,
      foodServedAt: 0,
      registerQueueSlot: -1,
      hadDistractionThisWait: false,
    };

    chosenTableRt.occupantUid = cust.uid;
    this.customers.push(cust);
    this.metrics.totalGuestsArrived++;
    this.sound.play('doorbell');

    // Relaxed full spawn interval (最初のお客さんは1組だけゆっくり来店し、次もしっかり間隔を空ける)
    const minI = this.difficulty.spawnIntervalMin;
    const maxI = this.difficulty.spawnIntervalMax;
    this.spawnTimer = minI + Math.random() * (maxI - minI);
  }

  private updatePlayer(dt: number): void {
    const p = this.player;

    // Keyboard + Virtual Joystick analog movement vector
    let kx = 0;
    let ky = 0;
    if (this.keysHeld.has('KeyW') || this.keysHeld.has('ArrowUp')) ky -= 1;
    if (this.keysHeld.has('KeyS') || this.keysHeld.has('ArrowDown')) ky += 1;
    if (this.keysHeld.has('KeyA') || this.keysHeld.has('ArrowLeft')) kx -= 1;
    if (this.keysHeld.has('KeyD') || this.keysHeld.has('ArrowRight')) kx += 1;

    if (kx === 0 && ky === 0 && (Math.abs(this.analogX) > 0.12 || Math.abs(this.analogY) > 0.12)) {
      kx = this.analogX;
      ky = this.analogY;
    }

    // If keyboard or joystick movement starts, cancel click-path & busy action
    if (kx !== 0 || ky !== 0) {
      p.path = [];
      p.pendingInteractTarget = null;
      if (p.busyAction) {
        p.busyAction = null;
      }
    }

    // Handle active timed action (dressing / washing / pouring tea / ladling soup)
    if (p.busyAction) {
      p.isMoving = false;
      p.animTime += dt * 4;
      p.busyAction.progress += dt / p.busyAction.duration;
      if (p.busyAction.kind === 'dressing' && Math.random() < dt * 7) {
        this.sound.play('dressing');
      } else if (p.busyAction.kind === 'washing' && Math.random() < dt * 5) {
        this.sound.play('wash');
      }
      if (p.busyAction.progress >= 1) {
        const done = p.busyAction;
        p.busyAction = null;
        this.completeBusyAction(done);
      }
      return;
    }

    const moveSpeed = 5.6; // tiles per second (snappy yet cozy)

    if (kx !== 0 || ky !== 0) {
      const len = Math.hypot(kx, ky);
      const mag = Math.min(1, len);
      const dx = (kx / len) * moveSpeed * mag * dt;
      const dy = (ky / len) * moveSpeed * mag * dt;
      this.movePlayerWithCollision(dx, dy);
      p.isMoving = true;
      if (kx < -0.05) p.facing = -1;
      if (kx > 0.05) p.facing = 1;
    } else if (p.path.length > 0) {
      const next = p.path[0];
      const dx = next.x - p.x;
      const dy = next.y - p.y;
      const dist = Math.hypot(dx, dy);
      const step = moveSpeed * dt;
      if (dist <= step) {
        p.x = next.x;
        p.y = next.y;
        p.path.shift();
      } else {
        p.x += (dx / dist) * step;
        p.y += (dy / dist) * step;
      }
      if (Math.abs(dx) > 0.02) p.facing = dx < 0 ? -1 : 1;
      p.isMoving = true;

      if (p.path.length === 0 && p.pendingInteractTarget) {
        const target = p.pendingInteractTarget;
        p.pendingInteractTarget = null;
        this.executeInteraction(target);
      }
    } else {
      p.isMoving = false;
    }

    if (p.isMoving) {
      p.animTime += dt * 10;
      p.footstepAccum += dt;
      if (p.footstepAccum >= 0.28) {
        p.footstepAccum = 0;
        this.sound.play('footstep');
      }
    } else {
      p.animTime += dt * 2.2;
      p.footstepAccum = 0.2;
    }
  }

  private movePlayerWithCollision(dx: number, dy: number): void {
    const p = this.player;
    const radius = 0.34;

    const canStandAt = (nx: number, ny: number): boolean => {
      // Check 4 corners of collision circle around tile center (nx + 0.5, ny + 0.5)
      const cx = nx + 0.5;
      const cy = ny + 0.5;
      const pts = [
        [cx - radius, cy - radius],
        [cx + radius, cy - radius],
        [cx - radius, cy + radius],
        [cx + radius, cy + radius],
      ];
      for (const [px, py] of pts) {
        const tx = Math.floor(px);
        const ty = Math.floor(py);
        if (!isWalkableTile(this.map.solid, tx, ty)) return false;
      }
      return true;
    };

    if (dx !== 0 && canStandAt(p.x + dx, p.y)) {
      p.x += dx;
    }
    if (dy !== 0 && canStandAt(p.x, p.y + dy)) {
      p.y += dy;
    }
  }

  private completeBusyAction(action: NonNullable<PlayerEntity['busyAction']>): void {
    const p = this.player;
    if (action.kind === 'pouring_tea') {
      p.carry = { kind: 'tea' };
      this.spawnEffect(p.x + 0.5, p.y, '🍵 お茶OK!', '#6f9c58');
    } else if (action.kind === 'ladling_soup') {
      p.carry = { kind: 'soup', label: this.menu.soupShort };
      this.spawnEffect(p.x + 0.5, p.y, '🍲 スープOK!', '#d98a36');
    } else if (action.kind === 'dressing') {
      const tray = this.trays.find((t) => t.slotId === action.slotId);
      if (tray && tray.sideState === 'salad_undressed') {
        tray.sideState = 'salad_dressed';
        tray.dressingProgress = 1;
        this.metrics.dressingsCompleted++;
        this.metrics.prepCorrectSteps++;
        this.sound.play('serve');
        this.spawnEffect(action.x, action.y, '🥗 ドレッシング完了✨', '#60994e');
        this.checkTrayCompleted(tray);
      }
    } else if (action.kind === 'washing') {
      if (p.carry.kind === 'dirty_dishes') {
        p.carry = {
          kind: 'clean_dishes',
          tableId: p.carry.tableId,
          dirtySince: p.carry.dirtySince,
        };
        this.sound.play('cupboardStore');
        this.spawnEffect(action.x, action.y, '🫧 ピカピカ！戸棚へ', '#3b95c2');
      }
    }
  }

  private executeInteraction(target: PendingTarget): void {
    const p = this.player;

    if (target.kind === 'chef') {
      this.interactWithChef();
      return;
    }

    if (target.kind === 'table') {
      this.interactWithTable(target.tableId);
      return;
    }

    const st = STATIONS.find((s) => s.id === target.stationId);
    if (!st) return;

    switch (st.type) {
      case 'tea_station': {
        if (p.carry.kind === 'tea') {
          p.carry = { kind: 'empty' };
          this.sound.play('trayPlace');
          this.spawnEffect(st.x + st.w / 2, st.y, '🍵 湯呑みを戻したよ', '#7b6b58');
        } else if (p.carry.kind === 'empty') {
          this.sound.play('teaPour');
          p.busyAction = {
            kind: 'pouring_tea',
            targetId: st.id,
            progress: 0,
            duration: 0.35,
            x: st.x + st.w / 2,
            y: st.y,
          };
        } else {
          this.sound.play('errorSoft');
          this.spawnEffect(p.x + 0.5, p.y - 0.3, '先に持ち物を置こうにゃ', '#b4654a');
        }
        break;
      }

      case 'fridge': {
        if (p.carry.kind === 'side') {
          p.carry = { kind: 'empty' };
          this.sound.play('fridgeOpen');
          this.spawnEffect(st.x + 1, st.y, '副菜を冷蔵庫へ戻したよ', '#5c8aa6');
        } else if (p.carry.kind === 'empty') {
          const pickedSide = this.decideFridgeSide(st);
          const label =
            pickedSide === 'salad'
              ? this.menu.lunchA.sideType === 'salad'
                ? this.menu.lunchA.sideShort
                : this.menu.lunchB.sideShort
              : this.menu.lunchA.sideType === 'kobachi'
                ? this.menu.lunchA.sideShort
                : this.menu.lunchB.sideShort;
          p.carry = { kind: 'side', sideType: pickedSide, label };
          this.sound.play('fridgeOpen');
          this.spawnEffect(
            st.x + 1,
            st.y,
            pickedSide === 'salad' ? `🥗 ${label}` : `🥢 ${label}`,
            pickedSide === 'salad' ? '#5e994c' : '#9c6c40'
          );
        } else {
          this.sound.play('errorSoft');
          this.spawnEffect(p.x + 0.5, p.y - 0.3, 'てぶらで冷蔵庫を開けようにゃ', '#b4654a');
        }
        break;
      }

      case 'soup_station': {
        const sx = st.x + st.w / 2;
        const sy = st.y + st.h / 2;
        if (p.carry.kind === 'soup') {
          p.carry = { kind: 'empty' };
          this.sound.play('soupLadle');
          this.spawnEffect(sx, sy, 'スープを戻したよ', '#8a6c4e');
        } else if (p.carry.kind === 'empty') {
          this.sound.play('soupLadle');
          p.busyAction = {
            kind: 'ladling_soup',
            targetId: st.id,
            progress: 0,
            duration: 0.4,
            x: sx,
            y: sy,
          };
        } else {
          this.sound.play('errorSoft');
          this.spawnEffect(p.x + 0.5, p.y - 0.3, 'てぶらでスープをよそおうにゃ', '#b4654a');
        }
        break;
      }

      case 'prep_counter': {
        this.interactWithPrepCounter(st, target.slotId);
        break;
      }

      case 'sink': {
        if (p.carry.kind === 'dirty_dishes') {
          this.sound.play('wash');
          p.busyAction = {
            kind: 'washing',
            targetId: st.id,
            progress: 0,
            duration: 1.25,
            x: st.x + 0.5,
            y: st.y + 0.5,
          };
        } else {
          this.sound.play('errorSoft');
          this.spawnEffect(st.x + 0.5, st.y, '下げた食器をここで洗うよ🫧', '#4e8ea8');
        }
        break;
      }

      case 'dish_cupboard': {
        if (p.carry.kind === 'clean_dishes') {
          const cleanDuration = Math.max(0.5, this.elapsedSec - p.carry.dirtySince);
          this.metrics.cleanupTimes.push(cleanDuration);
          this.metrics.cleanupCyclesCompleted++;
          p.carry = { kind: 'empty' };
          this.sound.play('cupboardStore');
          this.spawnEffect(st.x + 0.5, st.y + 1, '✨ 食器を収納！', '#4f9468');
        } else if (p.carry.kind === 'dirty_dishes') {
          this.sound.play('errorSoft');
          this.spawnEffect(st.x + 0.5, st.y + 1, '先に洗い場で洗おうにゃ🫧', '#4e8ea8');
        } else {
          this.spawnEffect(st.x + 0.5, st.y + 1, '洗った食器を戻す戸棚だよ', '#7b6b58');
        }
        break;
      }
    }
  }

  private decideFridgeSide(st: StationDef): SideType {
    if (st.fridgeKind === 'salad') return 'salad';
    if (st.fridgeKind === 'kobachi') return 'kobachi';

    // Smart auto fridge: check active trays needing side first
    const needingSideTray = this.trays.find((t) => t.sideState === 'none');
    if (needingSideTray) return needingSideTray.requiredSide;

    // Next check chef orders without trays yet
    const openOrder = this.chefOrders.find(
      (o) => !this.trays.some((t) => t.tableId === o.tableId) && o.status !== 'plated'
    );
    if (openOrder) {
      return openOrder.menuChoice === 'A'
        ? this.menu.lunchA.sideType
        : this.menu.lunchB.sideType;
    }

    return this.menu.lunchA.sideType;
  }

  private interactWithChef(): void {
    const p = this.player;
    if (p.memos.length === 0) {
      this.chef.bubbleText = '注文が入ったら教えてにゃ！';
      this.chef.bubbleTimer = 2.0;
      return;
    }

    const count = p.memos.length;
    for (const memo of p.memos) {
      const relaySec = Math.max(0.5, this.elapsedSec - memo.readyToOrderAt);
      this.metrics.orderRelayTimes.push(relaySec);

      this.chefOrders.push({
        orderId: this.nextOrderId++,
        tableId: memo.tableId,
        menuChoice: memo.menuChoice,
        status: 'queued',
        cookProgress: 0,
        receivedAt: this.elapsedSec,
      });
    }
    p.memos = [];
    this.sound.play('get');
    this.chef.bubbleText = count > 1 ? `${count}品あいよっ！任せてにゃ！` : 'あいよっ！すぐ焼くにゃ！';
    this.chef.bubbleTimer = 2.6;
    this.spawnEffect(this.chef.x + 0.5, this.chef.y - 0.2, `📝 注文${count}件伝達！`, '#c96f32');
  }

  private interactWithTable(tableId: number): void {
    const p = this.player;
    const tblRt = this.tables.find((t) => t.tableId === tableId);
    const tblDef = TABLES.find((t) => t.id === tableId);
    if (!tblRt || !tblDef) return;

    const cust = this.getTableCustomer(tableId);

    // 1. Wake up sleeping or playing cat!
    if (cust && (cust.state === 'sleeping' || cust.state === 'playing')) {
      cust.state = 'waking_up';
      cust.stateTimer = 0.45;
      cust.idleTimer = 0;
      cust.bubbleText = 'はっ！';
      cust.bubbleTimer = 1.0;
      this.metrics.wakeCount++;
      this.sound.play('catWake');
      this.spawnEffect(cust.x + 0.5, cust.y - 0.3, 'はっ！🐱', '#d4822a');
      return;
    }

    // 2. Serve tea to waiting_tea customer
    if (cust && cust.state === 'waiting_tea') {
      if (p.carry.kind === 'tea') {
        p.carry = { kind: 'empty' };
        tblRt.hasTeaCup = true;
        cust.teaServedAt = this.elapsedSec;
        this.metrics.teaTimes.push(Math.max(0.5, this.elapsedSec - cust.seatedAt));
        cust.state = 'deciding';
        cust.stateTimer = 0.85;
        cust.idleTimer = 0;
        cust.bubbleText = 'お茶ありがとう♪';
        cust.bubbleTimer = 1.4;
        this.sound.play('get');
        this.spawnEffect(tblDef.x + tblDef.w / 2, tblDef.y, '🍵 お茶提供！', '#5d9149');
        return;
      } else {
        this.sound.play('errorSoft');
        this.spawnEffect(
          tblDef.x + tblDef.w / 2,
          tblDef.y,
          '本棚でお茶を注いできてね🍵',
          '#6a8c4e'
        );
        return;
      }
    }

    // 3. Take order from waiting_order customer (works regardless of what is in hands!)
    if (cust && cust.state === 'waiting_order' && cust.menuChoice) {
      cust.orderTakenAt = this.elapsedSec;
      cust.state = 'waiting_food';
      cust.idleTimer = 0;
      cust.hadDistractionThisWait = false;
      cust.bubbleText = `${cust.menuChoice}ランチお願いにゃ♪`;
      cust.bubbleTimer = 2.0;
      p.memos.push({
        tableId: tblDef.id,
        menuChoice: cust.menuChoice,
        takenAt: this.elapsedSec,
        readyToOrderAt: cust.orderReadyAt || this.elapsedSec,
      });
      this.sound.play('get');
      this.spawnEffect(
        tblDef.x + tblDef.w / 2,
        tblDef.y,
        `📝 ${tblDef.badge}${cust.menuChoice} 注文メモ！`,
        '#c46e2b'
      );
      return;
    }

    // 4. Deliver ready tray to waiting_food customer
    if (cust && cust.state === 'waiting_food') {
      if (p.carry.kind === 'tray_ready') {
        if (p.carry.tableId === tableId) {
          const servedChoice = p.carry.menuChoice;
          p.carry = { kind: 'empty' };
          tblRt.hasServedMeal = true;
          tblRt.servedMenuChoice = servedChoice;
          cust.foodServedAt = this.elapsedSec;
          const serveDur = Math.max(1, this.elapsedSec - (cust.orderTakenAt || cust.seatedAt));
          this.metrics.serveTimes.push(serveDur);
          this.metrics.mealsServed++;
          cust.state = 'eating';
          cust.stateTimer =
            this.difficulty.eatDurationMin +
            Math.random() * (this.difficulty.eatDurationMax - this.difficulty.eatDurationMin);
          cust.idleTimer = 0;
          const profile = getCatById(cust.catId);
          cust.bubbleText =
            profile.happyLines[Math.floor(Math.random() * profile.happyLines.length)] ??
            'おいしそうにゃ〜♪';
          cust.bubbleTimer = 3.0;
          this.sound.play('serve');
          this.spawnEffect(tblDef.x + tblDef.w / 2, tblDef.y, '🍽️ 配膳完了✨', '#d4822a');
          return;
        } else {
          const carryTableId = p.carry.tableId;
          const rightBadge = TABLES.find((t) => t.id === carryTableId)?.badge ?? '';
          this.sound.play('errorSoft');
          this.spawnEffect(
            tblDef.x + tblDef.w / 2,
            tblDef.y,
            `これは${rightBadge}番席のおぼんだよ〜`,
            '#b85c44'
          );
          return;
        }
      }
    }

    // 5. Clear dirty dishes from empty table
    if (tblRt.dirty && tblRt.occupantUid === null) {
      if (p.carry.kind === 'empty') {
        tblRt.dirty = false;
        tblRt.hasTeaCup = false;
        tblRt.hasServedMeal = false;
        tblRt.servedMenuChoice = null;
        p.carry = { kind: 'dirty_dishes', tableId, dirtySince: tblRt.dirtySince };
        this.sound.play('trayPlace');
        this.spawnEffect(tblDef.x + tblDef.w / 2, tblDef.y, '🍽️ 食器を下げたよ', '#5c7c99');
      } else {
        this.sound.play('errorSoft');
        this.spawnEffect(tblDef.x + tblDef.w / 2, tblDef.y, 'てぶらで片付けようにゃ', '#b85c44');
      }
    }
  }

  private interactWithPrepCounter(st: StationDef, specificSlotId?: number): void {
    const p = this.player;
    const allowedSlots = st.traySlotIds ?? TRAY_SLOTS.map((s) => s.slotId);

    const findRelevantTray = (predicate: (t: KitchenTray) => boolean): KitchenTray | undefined => {
      if (specificSlotId !== undefined) {
        const exact = this.trays.find((t) => t.slotId === specificSlotId && predicate(t));
        if (exact) return exact;
      }
      // Prefer trays on THIS counter, sorted by nearest to player
      const onThis = this.trays
        .filter((t) => allowedSlots.includes(t.slotId) && predicate(t))
        .sort((a, b) => this.distToSlot(a.slotId) - this.distToSlot(b.slotId));
      if (onThis.length > 0) return onThis[0];

      // Fallback to any tray on either prep counter
      return this.trays
        .filter(predicate)
        .sort((a, b) => this.distToSlot(a.slotId) - this.distToSlot(b.slotId))[0];
    };

    const pickFreeSlot = (): number | null => {
      const used = new Set(this.trays.map((t) => t.slotId));
      if (specificSlotId !== undefined && !used.has(specificSlotId)) return specificSlotId;
      for (const sid of allowedSlots) {
        if (!used.has(sid)) return sid;
      }
      for (const s of TRAY_SLOTS) {
        if (!used.has(s.slotId)) return s.slotId;
      }
      return null;
    };

    // Case 1: Holding a ready tray -> allow putting it back down safely!
    if (p.carry.kind === 'tray_ready') {
      const freeSlot = pickFreeSlot();
      if (freeSlot !== null) {
        const lunch = p.carry.menuChoice === 'A' ? this.menu.lunchA : this.menu.lunchB;
        this.trays.push({
          slotId: freeSlot,
          tableId: p.carry.tableId,
          menuChoice: p.carry.menuChoice,
          requiredSide: lunch.sideType,
          sideState: lunch.sideType === 'salad' ? 'salad_dressed' : 'kobachi_done',
          hasSoup: true,
          hasMain: true,
          dressingProgress: 1,
          createdAt: this.elapsedSec,
          completedAt: this.elapsedSec,
        });
        p.carry = { kind: 'empty' };
        this.sound.play('trayPlace');
        this.spawnEffect(p.x + 0.5, p.y - 0.2, 'おぼんを一時置きしたよ', '#7b6b58');
      }
      return;
    }

    // Case 2: Holding Side (salad / kobachi)
    if (p.carry.kind === 'side') {
      const sideKind = p.carry.sideType;
      // Check if player clicked a specific tray with the WRONG requiredSide
      if (specificSlotId !== undefined) {
        const exact = this.trays.find((t) => t.slotId === specificSlotId);
        if (exact && exact.sideState === 'none' && exact.requiredSide !== sideKind) {
          this.metrics.prepMistakes++;
          this.sound.play('errorSoft');
          const needText = exact.requiredSide === 'salad' ? 'サラダ' : '小鉢';
          this.spawnEffect(p.x + 0.5, p.y - 0.3, `ここは${needText}の席だよ〜`, '#c26044');
          return;
        }
      }

      const matchingTray = findRelevantTray(
        (t) => t.sideState === 'none' && t.requiredSide === sideKind
      );
      if (matchingTray) {
        matchingTray.sideState = sideKind === 'salad' ? 'salad_undressed' : 'kobachi_done';
        p.carry = { kind: 'empty' };
        this.metrics.prepCorrectSteps++;
        this.sound.play(sideKind === 'kobachi' ? 'get' : 'trayPlace');
        const slot = TRAY_SLOTS[matchingTray.slotId];
        this.spawnEffect(
          slot.x + 0.5,
          slot.y,
          sideKind === 'salad' ? '🥗 サラダ配置！次はドレッシング' : '🥢 小鉢配置OK!',
          '#5b944b'
        );
        this.checkTrayCompleted(matchingTray);
        return;
      }

      // If no tray is set yet for an active order needing this side, auto-set the tray & place!
      const waitingOrder = this.getOrdersNeedingTray().find((o) => {
        const lunch = o.menuChoice === 'A' ? this.menu.lunchA : this.menu.lunchB;
        return lunch.sideType === sideKind;
      });
      if (waitingOrder) {
        const tray = this.createTrayForOrder(waitingOrder, pickFreeSlot());
        if (tray) {
          tray.sideState = sideKind === 'salad' ? 'salad_undressed' : 'kobachi_done';
          p.carry = { kind: 'empty' };
          this.metrics.prepCorrectSteps++;
          this.sound.play('trayPlace');
          const slot = TRAY_SLOTS[tray.slotId];
          this.spawnEffect(slot.x + 0.5, slot.y, 'おぼん＆副菜セット！', '#5b944b');
          return;
        }
      }

      // Any tray needing the OTHER side?
      const otherTray = this.trays.find((t) => t.sideState === 'none');
      if (otherTray) {
        this.metrics.prepMistakes++;
        this.sound.play('errorSoft');
        const needText = otherTray.requiredSide === 'salad' ? 'サラダ' : '小鉢';
        this.spawnEffect(p.x + 0.5, p.y - 0.3, `いま必要なのは${needText}だよ〜`, '#c26044');
      } else {
        this.sound.play('errorSoft');
        this.spawnEffect(p.x + 0.5, p.y - 0.3, '副菜をのせるおぼんがないよ（冷蔵庫へ戻せるよ）', '#8c7258');
      }
      return;
    }

    // Case 3: Holding Soup
    if (p.carry.kind === 'soup') {
      const trayNeedingSoup = findRelevantTray((t) => !t.hasSoup);
      if (trayNeedingSoup) {
        trayNeedingSoup.hasSoup = true;
        p.carry = { kind: 'empty' };
        this.metrics.prepCorrectSteps++;
        this.metrics.soupsLadled++;
        this.sound.play('get');
        const slot = TRAY_SLOTS[trayNeedingSoup.slotId];
        this.spawnEffect(slot.x + 0.5, slot.y, '🍲 スープ配置OK!', '#d48635');
        this.checkTrayCompleted(trayNeedingSoup);
        return;
      }

      // Auto-set tray if there's an active order without tray
      const waitingOrder = this.getOrdersNeedingTray()[0];
      if (waitingOrder) {
        const tray = this.createTrayForOrder(waitingOrder, pickFreeSlot());
        if (tray) {
          tray.hasSoup = true;
          p.carry = { kind: 'empty' };
          this.metrics.prepCorrectSteps++;
          this.metrics.soupsLadled++;
          this.sound.play('soupLadle');
          const slot = TRAY_SLOTS[tray.slotId];
          this.spawnEffect(slot.x + 0.5, slot.y, 'おぼん＆スープセット！', '#d48635');
          return;
        }
      }

      this.sound.play('errorSoft');
      this.spawnEffect(p.x + 0.5, p.y - 0.3, 'スープをのせるおぼんがないよ', '#8c7258');
      return;
    }

    // Case 4: Empty-handed
    if (p.carry.kind === 'empty') {
      // 4a. Pick up completed tray!
      const readyTray = findRelevantTray((t) => this.isTrayComplete(t));
      if (readyTray) {
        const idx = this.trays.indexOf(readyTray);
        if (idx >= 0) this.trays.splice(idx, 1);
        p.carry = {
          kind: 'tray_ready',
          tableId: readyTray.tableId,
          menuChoice: readyTray.menuChoice,
        };
        this.sound.play('trayPlace');
        const badge = TABLES.find((t) => t.id === readyTray.tableId)?.badge ?? '';
        this.spawnEffect(p.x + 0.5, p.y - 0.3, `🍱 ${badge}番席へ配膳！`, '#d4822a');
        return;
      }

      // 4b. Apply dressing to an undressed salad tray!
      const saladTray = findRelevantTray((t) => t.sideState === 'salad_undressed');
      if (saladTray) {
        const slot = TRAY_SLOTS[saladTray.slotId];
        this.sound.play('dressing');
        p.busyAction = {
          kind: 'dressing',
          targetId: st.id,
          slotId: saladTray.slotId,
          progress: 0,
          duration: 0.95,
          x: slot.x + 0.5,
          y: slot.y,
        };
        return;
      }

      // 4c. Place a new empty tray for an order communicated to Chef!
      const nextOrder = this.getOrdersNeedingTray()[0];
      if (nextOrder) {
        const created = this.createTrayForOrder(nextOrder, pickFreeSlot());
        if (created) {
          this.sound.play('trayPlace');
          const badge = TABLES.find((t) => t.id === created.tableId)?.badge ?? '';
          const slot = TRAY_SLOTS[created.slotId];
          this.spawnEffect(slot.x + 0.5, slot.y, `🪵 ${badge}${created.menuChoice} おぼんセット！`, '#9e7040');
        }
        return;
      }

      // Helpful hint if player has un-transmitted memos
      if (p.memos.length > 0) {
        this.spawnEffect(p.x + 0.5, p.y - 0.3, '先に料理長へ注文を伝えようにゃ📝', '#c96f32');
      } else {
        this.spawnEffect(p.x + 0.5, p.y - 0.3, 'おぼんを並べるステンレス調理台だよ', '#7b6b58');
      }
      return;
    }

    this.sound.play('errorSoft');
    this.spawnEffect(p.x + 0.5, p.y - 0.3, 'いまの持ち物はここには置けないにゃ', '#b4654a');
  }

  private getOrdersNeedingTray(): ChefOrder[] {
    return this.chefOrders.filter(
      (o) => o.status !== 'plated' && !this.trays.some((t) => t.tableId === o.tableId)
    );
  }

  private createTrayForOrder(order: ChefOrder, slotId: number | null): KitchenTray | null {
    if (slotId === null) return null;
    const lunch = order.menuChoice === 'A' ? this.menu.lunchA : this.menu.lunchB;
    const tray: KitchenTray = {
      slotId,
      tableId: order.tableId,
      menuChoice: order.menuChoice,
      requiredSide: lunch.sideType,
      sideState: 'none',
      hasSoup: false,
      hasMain: false,
      dressingProgress: 0,
      createdAt: this.elapsedSec,
      completedAt: null,
    };
    this.trays.push(tray);
    return tray;
  }

  public isTrayComplete(tray: KitchenTray): boolean {
    const sideDone =
      tray.sideState === 'salad_dressed' || tray.sideState === 'kobachi_done';
    return sideDone && tray.hasSoup && tray.hasMain;
  }

  private checkTrayCompleted(tray: KitchenTray): void {
    if (this.isTrayComplete(tray) && tray.completedAt === null) {
      tray.completedAt = this.elapsedSec;
      this.metrics.trayPrepDurations.push(Math.max(1, this.elapsedSec - tray.createdAt));
      const slot = TRAY_SLOTS[tray.slotId];
      const badge = TABLES.find((t) => t.id === tray.tableId)?.badge ?? '';
      this.spawnEffect(slot.x + 0.5, slot.y - 0.2, `✨ ${badge} 配膳OK!`, '#e09a24');
    }
  }

  private distToSlot(slotId: number): number {
    const s = TRAY_SLOTS[slotId];
    return Math.hypot(this.player.x - s.x, this.player.y - s.y);
  }

  private updateChef(dt: number): void {
    const chef = this.chef;
    chef.animTime += dt * (chef.path.length > 0 ? 8.5 : 3.2);
    if (chef.bubbleTimer > 0) {
      chef.bubbleTimer -= dt;
      if (chef.bubbleTimer <= 0) chef.bubbleText = null;
    }

    const chefSpeed = 4.4;

    const stepAlongPath = (): boolean => {
      if (chef.path.length === 0) return true;
      const next = chef.path[0];
      const dx = next.x - chef.x;
      const dy = next.y - chef.y;
      const dist = Math.hypot(dx, dy);
      const step = chefSpeed * dt;
      if (dist <= step) {
        chef.x = next.x;
        chef.y = next.y;
        chef.path.shift();
      } else {
        chef.x += (dx / dist) * step;
        chef.y += (dy / dist) * step;
      }
      if (Math.abs(dx) > 0.02) chef.facing = dx < 0 ? -1 : 1;
      return chef.path.length === 0;
    };

    switch (chef.state) {
      case 'idle': {
        // Priority 1: Customer waiting at Register Window!
        const waitingReg = this.customers.find((c) => c.state === 'waiting_register');
        if (waitingReg) {
          chef.activeCustomerUid = waitingReg.uid;
          chef.path = findPath(this.map.solid, chef, CHEF_REGISTER_POS);
          chef.state = 'walking_to_register';
          chef.bubbleText = 'お会計にゃ〜♪';
          chef.bubbleTimer = 1.8;
          break;
        }

        // Priority 2: Ready main dish whose tray IS placed on the prep counter!
        const readyToPlate = this.chefOrders.find(
          (o) =>
            o.status === 'ready_waiting_tray' &&
            this.trays.some((t) => t.tableId === o.tableId && !t.hasMain)
        );
        if (readyToPlate) {
          const tray = this.trays.find((t) => t.tableId === readyToPlate.tableId)!;
          const slot = TRAY_SLOTS[tray.slotId];
          chef.activeOrderId = readyToPlate.orderId;
          // Prefer east side of prep counter (x=18) for clean kitchen flow
          chef.path = findBestPathToAny(this.map.solid, chef, [
            { x: 18, y: slot.y },
            ...slot.interactTiles,
          ]);
          chef.state = 'walking_to_tray';
          chef.bubbleText = 'メイン出来たにゃ！';
          chef.bubbleTimer = 1.8;
          break;
        }

        // Priority 3: Queued order -> cook at 5-burner stove!
        const queued = this.chefOrders.find((o) => o.status === 'queued');
        if (queued) {
          chef.activeOrderId = queued.orderId;
          chef.path = findPath(this.map.solid, chef, CHEF_STOVE_POS);
          chef.state = 'walking_to_stove';
          break;
        }

        // Return smoothly to home spot if far away
        if (chef.path.length > 0) {
          stepAlongPath();
        } else if (Math.hypot(chef.x - CHEF_HOME.x, chef.y - CHEF_HOME.y) > 1.2) {
          chef.path = findPath(this.map.solid, chef, CHEF_HOME);
        }
        break;
      }

      case 'walking_to_register': {
        if (stepAlongPath()) {
          chef.facing = -1;
          const cust = this.customers.find((c) => c.uid === chef.activeCustomerUid);
          if (!cust || cust.state !== 'waiting_register') {
            chef.activeCustomerUid = null;
            chef.state = 'idle';
            break;
          }
          cust.state = 'paying';
          cust.bubbleText = 'ごちそうさまにゃ♪';
          cust.bubbleTimer = 2.0;
          chef.state = 'checkout';
          chef.actionTimer = 1.35;
          chef.bubbleText = 'ありがとうにゃ〜♪';
          chef.bubbleTimer = 2.0;
        }
        break;
      }

      case 'checkout': {
        chef.actionTimer -= dt;
        if (chef.actionTimer <= 0) {
          const cust = this.customers.find((c) => c.uid === chef.activeCustomerUid);
          if (cust) {
            this.metrics.checkoutsCompleted++;
            this.sound.play('registerBell');
            this.spawnEffect(15.5, 20.5, 'チーン♪ 会計完了', '#d9982b');
            cust.state = 'leaving';
            cust.registerQueueSlot = -1;
            cust.bubbleText = 'また来るにゃ〜！';
            cust.bubbleTimer = 2.6;
            cust.path = findPath(this.map.solid, cust, ENTRANCE_EXIT);
          }
          chef.activeCustomerUid = null;
          chef.state = 'idle';
        }
        break;
      }

      case 'walking_to_stove': {
        if (stepAlongPath()) {
          chef.facing = 1;
          const order = this.chefOrders.find((o) => o.orderId === chef.activeOrderId);
          if (!order || order.status !== 'queued') {
            chef.activeOrderId = null;
            chef.state = 'idle';
            break;
          }
          order.status = 'cooking';
          order.cookProgress = 0;
          chef.state = 'cooking';
          chef.bubbleText = 'ジュージュー調理中にゃ🔥';
          chef.bubbleTimer = 2.2;
        }
        break;
      }

      case 'cooking': {
        const order = this.chefOrders.find((o) => o.orderId === chef.activeOrderId);
        if (!order) {
          chef.activeOrderId = null;
          chef.state = 'idle';
          break;
        }
        order.cookProgress += dt / this.difficulty.chefCookDurationSec;
        if (order.cookProgress >= 1) {
          order.cookProgress = 1;
          order.status = 'ready_waiting_tray';
          this.sound.play('sizzle');
          const badge = TABLES.find((t) => t.id === order.tableId)?.badge ?? '';
          this.spawnEffect(chef.x + 0.5, chef.y - 0.3, `🍳 ${badge}メイン完成!`, '#d96e2b');
          chef.activeOrderId = null;
          chef.state = 'idle';
        }
        break;
      }

      case 'walking_to_tray': {
        if (stepAlongPath()) {
          chef.facing = -1;
          chef.state = 'plating';
          chef.actionTimer = 0.55;
        }
        break;
      }

      case 'plating': {
        chef.actionTimer -= dt;
        if (chef.actionTimer <= 0) {
          const order = this.chefOrders.find((o) => o.orderId === chef.activeOrderId);
          if (order) {
            const tray = this.trays.find((t) => t.tableId === order.tableId);
            if (tray) {
              tray.hasMain = true;
              order.status = 'plated';
              this.sound.play('dishReadyBell');
              const slot = TRAY_SLOTS[tray.slotId];
              const badge = TABLES.find((t) => t.id === tray.tableId)?.badge ?? '';
              this.spawnEffect(slot.x + 0.5, slot.y, `🍳 ${badge}メインON!`, '#d97a2b');
              this.checkTrayCompleted(tray);
            }
            // Remove plated order from active list
            this.chefOrders = this.chefOrders.filter((o) => o.orderId !== order.orderId);
          }
          chef.activeOrderId = null;
          chef.state = 'idle';
        }
        break;
      }
    }
  }

  private updateCustomers(dt: number): void {
    const custSpeed = 3.1;

    for (let i = this.customers.length - 1; i >= 0; i--) {
      const c = this.customers[i];
      c.animTime += dt * (c.path.length > 0 ? 7.5 : 2.6);

      if (c.bubbleTimer > 0) {
        c.bubbleTimer -= dt;
        if (c.bubbleTimer <= 0) c.bubbleText = null;
      }

      const stepPath = (): boolean => {
        if (c.path.length === 0) return true;
        const next = c.path[0];
        const dx = next.x - c.x;
        const dy = next.y - c.y;
        const dist = Math.hypot(dx, dy);
        const step = custSpeed * dt;
        if (dist <= step) {
          c.x = next.x;
          c.y = next.y;
          c.path.shift();
        } else {
          c.x += (dx / dist) * step;
          c.y += (dy / dist) * step;
        }
        if (Math.abs(dx) > 0.02) c.facing = dx < 0 ? -1 : 1;
        return c.path.length === 0;
      };

      switch (c.state) {
        case 'entering': {
          if (stepPath()) {
            const tblDef = TABLES.find((t) => t.id === c.tableId)!;
            const seat = tblDef.seats[c.seatIndex] ?? tblDef.seats[0];
            c.x = seat.x;
            c.y = seat.y;
            c.facing = seat.facing === 'left' ? -1 : 1;
            c.state = 'waiting_tea';
            c.seatedAt = this.elapsedSec;
            c.idleTimer = 0;
            c.bubbleText = 'お茶ほしいにゃ🍵';
            c.bubbleTimer = 2.2;
          }
          break;
        }

        case 'deciding': {
          c.stateTimer -= dt;
          if (c.stateTimer <= 0) {
            c.menuChoice = Math.random() < 0.5 ? 'A' : 'B';
            c.state = 'waiting_order';
            c.orderReadyAt = this.elapsedSec;
            c.idleTimer = 0;
            c.bubbleText = `${c.menuChoice}ランチにするにゃ！`;
            c.bubbleTimer = 2.2;
            this.sound.play('catMeow');
          }
          break;
        }

        case 'waiting_tea':
        case 'waiting_order':
        case 'waiting_food': {
          c.idleTimer += dt;
          if (c.idleTimer >= this.difficulty.idleToDistractedSec) {
            c.resumeState = c.state;
            c.idleTimer = 0;
            const profile = getCatById(c.catId);
            if (Math.random() < profile.sleepTendency) {
              c.state = 'sleeping';
              c.bubbleText = 'Zzz…';
              c.bubbleTimer = 999;
              this.metrics.sleepCount++;
              this.sound.play('catSleep');
            } else {
              c.state = 'playing';
              const line =
                profile.playLines[Math.floor(Math.random() * profile.playLines.length)] ??
                '楽しいにゃ〜♪';
              c.bubbleText = line;
              c.bubbleTimer = 999;
              this.metrics.playCount++;
              this.sound.play('catPlay');
            }
            c.hadDistractionThisWait = true;
          }
          break;
        }

        case 'sleeping':
        case 'playing': {
          // Relaxed and cozy! Refresh play line occasionally
          if (c.state === 'playing') {
            c.stateTimer += dt;
            if (c.stateTimer >= 6.5) {
              c.stateTimer = 0;
              const profile = getCatById(c.catId);
              c.bubbleText =
                profile.playLines[Math.floor(Math.random() * profile.playLines.length)] ??
                'るんるん♪';
              c.bubbleTimer = 999;
            }
          }
          break;
        }

        case 'waking_up': {
          c.stateTimer -= dt;
          if (c.stateTimer <= 0) {
            c.state = c.resumeState;
            c.idleTimer = 0;
          }
          break;
        }

        case 'eating': {
          c.stateTimer -= dt;
          if (c.stateTimer <= 0) {
            // Leave dirty dishes on table & walk to Register Window!
            const tblRt = this.tables.find((t) => t.tableId === c.tableId);
            if (tblRt) {
              tblRt.occupantUid = null;
              tblRt.dirty = true;
              tblRt.dirtySince = this.elapsedSec;
              tblRt.hasServedMeal = false;
            }

            // Pick a free register queue slot
            const usedSlots = new Set(
              this.customers
                .filter((other) => other.registerQueueSlot >= 0)
                .map((other) => other.registerQueueSlot)
            );
            let qSlot = 0;
            for (let s = 0; s < REGISTER_QUEUE_POSITIONS.length; s++) {
              if (!usedSlots.has(s)) {
                qSlot = s;
                break;
              }
            }
            c.registerQueueSlot = qSlot;
            const regPos = REGISTER_QUEUE_POSITIONS[qSlot];
            c.state = 'walking_to_register';
            c.bubbleText = 'おいしかった〜お会計♪';
            c.bubbleTimer = 2.4;
            c.path = findPath(this.map.solid, c, regPos);
          }
          break;
        }

        case 'walking_to_register': {
          if (stepPath()) {
            c.state = 'waiting_register';
            c.facing = 1;
            c.bubbleText = 'お会計お願いにゃ♪';
            c.bubbleTimer = 3.0;
          }
          break;
        }

        case 'waiting_register':
        case 'paying': {
          // Handled automatically by Chef!
          break;
        }

        case 'leaving': {
          if (stepPath()) {
            this.customers.splice(i, 1);
          }
          break;
        }
      }
    }
  }

  private updateEffects(dt: number): void {
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const e = this.effects[i];
      e.life -= dt;
      e.y += e.vy * dt;
      if (e.life <= 0) this.effects.splice(i, 1);
    }
  }

  private spawnEffect(x: number, y: number, text: string, color: string): void {
    this.effects.push({
      id: this.nextEffectId++,
      x,
      y,
      text,
      color,
      life: 1.5,
      maxLife: 1.5,
      vy: -0.75,
    });
  }

  public getTableCustomer(tableId: number): CustomerEntity | undefined {
    const rt = this.tables.find((t) => t.tableId === tableId);
    if (!rt || rt.occupantUid === null) return undefined;
    return this.customers.find((c) => c.uid === rt.occupantUid);
  }

  public computeNearestInteractHint(): InteractHint | null {
    const p = this.player;
    const candidates: Array<{ dist: number; priority: number; hint: InteractHint }> = [];

    // 1. Chef (if player has memos to deliver!)
    const chefDist = Math.hypot(p.x - this.chef.x, p.y - this.chef.y);
    if (p.memos.length > 0 && chefDist <= 2.75) {
      candidates.push({
        dist: chefDist,
        priority: 10,
        hint: {
          label: '料理長',
          actionText: `注文を伝える（${p.memos.length}件）`,
          shortIcon: '📝',
          shortLabel: '伝える',
          x: this.chef.x + 0.5,
          y: this.chef.y - 0.5,
          target: { kind: 'chef' },
        },
      });
    }

    // 2. Nearby Tables
    for (const tbl of TABLES) {
      const d = Math.min(
        ...tbl.interactTiles.map((pt) => Math.hypot(p.x - pt.x, p.y - pt.y))
      );
      if (d > 1.25) continue;

      const rt = this.tables.find((t) => t.tableId === tbl.id)!;
      const cust = this.getTableCustomer(tbl.id);

      let actionText: string | null = null;
      let shortIcon = '🐾';
      let shortLabel = '話す';
      let priority = 5;
      if (cust && (cust.state === 'sleeping' || cust.state === 'playing')) {
        actionText =
          cust.state === 'sleeping'
            ? `${tbl.badge} 優しく起こす`
            : `${tbl.badge} 声をかける`;
        shortIcon = '🐱';
        shortLabel = cust.state === 'sleeping' ? '起こす' : '声かけ';
        priority = 9;
      } else if (cust && cust.state === 'waiting_tea') {
        actionText =
          p.carry.kind === 'tea'
            ? `${tbl.badge} お茶を出す`
            : `${tbl.badge} お茶待ち（本棚へ）`;
        shortIcon = '🍵';
        shortLabel = p.carry.kind === 'tea' ? 'お茶出す' : 'お茶待ち';
        priority = p.carry.kind === 'tea' ? 9 : 2;
      } else if (cust && cust.state === 'waiting_order') {
        actionText = `${tbl.badge} 注文を聞く（${cust.menuChoice}ランチ）`;
        shortIcon = '✋';
        shortLabel = '注文';
        priority = 9;
      } else if (cust && cust.state === 'waiting_food' && p.carry.kind === 'tray_ready') {
        actionText =
          p.carry.tableId === tbl.id
            ? `${tbl.badge} お料理を配膳する！`
            : `${tbl.badge} （別テーブルのおぼん）`;
        shortIcon = '🍱';
        shortLabel = '配膳';
        priority = p.carry.tableId === tbl.id ? 10 : 1;
      } else if (rt.dirty && rt.occupantUid === null) {
        actionText =
          p.carry.kind === 'empty' ? `${tbl.badge} 食器を回収する` : `${tbl.badge} 要片付け`;
        shortIcon = '🧼';
        shortLabel = '片付け';
        priority = p.carry.kind === 'empty' ? 8 : 2;
      }

      if (actionText) {
        candidates.push({
          dist: d,
          priority,
          hint: {
            label: tbl.label,
            actionText,
            shortIcon,
            shortLabel,
            x: tbl.x + tbl.w / 2,
            y: tbl.y - 0.3,
            target: { kind: 'table', tableId: tbl.id },
          },
        });
      }
    }

    // 3. Nearby Interactive Stations
    for (const st of STATIONS) {
      if (
        st.type === 'stove' ||
        st.type === 'oven' ||
        st.type === 'register' ||
        st.type === 'bookshelf_decor'
      ) {
        continue;
      }
      const d = Math.min(
        ...st.interactTiles.map((pt) => Math.hypot(p.x - pt.x, p.y - pt.y))
      );
      if (d > 1.45) continue;

      let actionText: string | null = null;
      let shortIcon = '🐾';
      let shortLabel = '調べる';
      let priority = 4;
      let isHoldAction = false;
      let slotId: number | undefined;

      if (st.type === 'tea_station') {
        if (p.carry.kind === 'empty') {
          actionText = 'お茶を注ぐ🍵';
          shortIcon = '🍵';
          shortLabel = 'お茶';
          priority = 7;
        } else if (p.carry.kind === 'tea') {
          actionText = 'お茶を戻す';
          shortIcon = '🍵';
          shortLabel = '戻す';
          priority = 3;
        }
      } else if (st.type === 'fridge') {
        if (p.carry.kind === 'empty') {
          actionText =
            st.fridgeKind === 'salad'
              ? 'サラダを取り出す🥗'
              : st.fridgeKind === 'kobachi'
                ? '小鉢を取り出す🥢'
                : '必要な副菜を取り出す';
          shortIcon = st.fridgeKind === 'kobachi' ? '🥢' : '🥗';
          shortLabel = st.fridgeKind === 'salad' ? 'サラダ' : st.fridgeKind === 'kobachi' ? '小鉢' : '副菜';
          priority = 7;
        } else if (p.carry.kind === 'side') {
          actionText = '副菜を冷蔵庫に戻す';
          shortIcon = '❄️';
          shortLabel = '戻す';
          priority = 3;
        }
      } else if (st.type === 'soup_station') {
        if (p.carry.kind === 'empty') {
          actionText = 'スープをよそう🍲';
          shortIcon = '🍲';
          shortLabel = 'スープ';
          priority = 7;
        } else if (p.carry.kind === 'soup') {
          actionText = 'スープを戻す';
          shortIcon = '🍲';
          shortLabel = '戻す';
          priority = 3;
        }
      } else if (st.type === 'prep_counter') {
        const slots = st.traySlotIds ?? [];
        const onThis = this.trays.filter((t) => slots.includes(t.slotId));
        if (p.carry.kind === 'empty') {
          const ready = onThis.find((t) => this.isTrayComplete(t));
          const undressed = onThis.find((t) => t.sideState === 'salad_undressed');
          const needTray = this.getOrdersNeedingTray()[0];
          if (ready) {
            const badge = TABLES.find((t) => t.id === ready.tableId)?.badge ?? '';
            actionText = `${badge} 完成おぼんを持つ🍱`;
            shortIcon = '🍱';
            shortLabel = '持つ';
            slotId = ready.slotId;
            priority = 9;
          } else if (undressed) {
            const badge = TABLES.find((t) => t.id === undressed.tableId)?.badge ?? '';
            actionText = `${badge} ドレッシングをかける🥗`;
            shortIcon = '🥗';
            shortLabel = 'ドレかけ';
            slotId = undressed.slotId;
            isHoldAction = true;
            priority = 8;
          } else if (needTray) {
            const badge = TABLES.find((t) => t.id === needTray.tableId)?.badge ?? '';
            actionText = `${badge}${needTray.menuChoice} おぼんをセットする`;
            shortIcon = '🪵';
            shortLabel = 'おぼん';
            priority = 8;
          }
        } else if (p.carry.kind === 'side') {
          actionText = `${p.carry.label}をおぼんにのせる`;
          shortIcon = p.carry.sideType === 'salad' ? '🥗' : '🥢';
          shortLabel = 'のせる';
          priority = 8;
        } else if (p.carry.kind === 'soup') {
          actionText = 'スープをおぼんにのせる🍲';
          shortIcon = '🍲';
          shortLabel = 'のせる';
          priority = 8;
        } else if (p.carry.kind === 'tray_ready') {
          actionText = 'おぼんを一時置きする';
          shortIcon = '🪵';
          shortLabel = '置く';
          priority = 3;
        }
      } else if (st.type === 'sink') {
        if (p.carry.kind === 'dirty_dishes') {
          actionText = '食器を洗う🫧';
          shortIcon = '🫧';
          shortLabel = '洗う';
          isHoldAction = true;
          priority = 9;
        }
      } else if (st.type === 'dish_cupboard') {
        if (p.carry.kind === 'clean_dishes') {
          actionText = '洗った食器を戻す✨';
          shortIcon = '✨';
          shortLabel = '収納';
          priority = 9;
        }
      }

      if (actionText) {
        candidates.push({
          dist: d,
          priority,
          hint: {
            label: st.label,
            actionText,
            shortIcon,
            shortLabel,
            x: st.x + st.w / 2,
            y: st.y - 0.15,
            target: { kind: 'station', stationId: st.id, slotId },
            isHoldAction,
          },
        });
      }
    }

    if (candidates.length === 0) return null;
    candidates.sort((a, b) => {
      if (b.priority !== a.priority) return b.priority - a.priority;
      return a.dist - b.dist;
    });
    return candidates[0].hint;
  }

  public getRequiredActionTargets(): {
    needsTeaStation: boolean;
    needsChef: boolean;
    needsPrepCounter: boolean;
    needsFridgeSalad: boolean;
    needsFridgeKobachi: boolean;
    needsSoupStation: boolean;
    needsSink: boolean;
    needsCupboard: boolean;
  } {
    const p = this.player;
    const anyWaitingTea = this.customers.some((c) => c.state === 'waiting_tea');
    const needTrayOrders = this.getOrdersNeedingTray();
    const anyNeedSalad =
      this.trays.some((t) => t.sideState === 'none' && t.requiredSide === 'salad') ||
      needTrayOrders.some((o) =>
        (o.menuChoice === 'A' ? this.menu.lunchA : this.menu.lunchB).sideType === 'salad'
      );
    const anyNeedKobachi =
      this.trays.some((t) => t.sideState === 'none' && t.requiredSide === 'kobachi') ||
      needTrayOrders.some((o) =>
        (o.menuChoice === 'A' ? this.menu.lunchA : this.menu.lunchB).sideType === 'kobachi'
      );
    const anyNeedSoup =
      this.trays.some((t) => !t.hasSoup) || needTrayOrders.length > 0;
    const anyReadyTray = this.trays.some((t) => this.isTrayComplete(t));
    const anyUndressed = this.trays.some((t) => t.sideState === 'salad_undressed');

    return {
      needsTeaStation: p.carry.kind === 'empty' && anyWaitingTea,
      needsChef: p.memos.length > 0,
      needsPrepCounter:
        (p.carry.kind === 'empty' && (needTrayOrders.length > 0 || anyReadyTray || anyUndressed)) ||
        p.carry.kind === 'side' ||
        p.carry.kind === 'soup',
      needsFridgeSalad: p.carry.kind === 'empty' && anyNeedSalad,
      needsFridgeKobachi: p.carry.kind === 'empty' && anyNeedKobachi,
      needsSoupStation: p.carry.kind === 'empty' && anyNeedSoup,
      needsSink: p.carry.kind === 'dirty_dishes',
      needsCupboard: p.carry.kind === 'clean_dishes',
    };
  }
}

export function getTableDef(tableId: number): TableDef | undefined {
  return TABLES.find((t) => t.id === tableId);
}
