import {
  CUSTOMER_CATS,
  DEFAULT_PLAYER_CAT_ID,
  getCatById,
  isPlayableCatId,
} from '../data/cats';
import {
  DIFFICULTIES,
  LAST_ORDER_REMAINING_SECONDS,
  SHIFT_DURATION_SECONDS,
} from '../data/difficulty';
import {
  NEIGHBOR_CAT_CANDIDATES,
  OSUSOWAKE_SPOTS,
  pickIslandBroadcastLine,
  pickOsusowakeLine,
  type OsusowakeGiftKind,
} from '../data/islandEvents';
import {
  createDefaultEnvironment,
  type IslandEnvironment,
} from '../data/islandWeather';
import {
  getRegisterDialogueById,
  LOCAL_PRICE_YEN,
  REGISTER_BROWSE_LINES,
  rollCustomerRegisterProfile,
  TOURIST_PRICE_YEN,
} from '../data/registerLines';
import {
  buildMapData,
  CHEF_HOME,
  CHEF_REGISTER_POS,
  CHEF_STOVE_POS,
  ENTRANCE_EXIT,
  ENTRANCE_SPAWN,
  MAP_COLS,
  MAP_ROWS,
  PLAYER_SPAWNS,
  REGISTER_QUEUE_POSITIONS,
  STATIONS,
  TABLES,
  TRAY_SLOTS,
  type MapData,
} from '../data/mapLayout';
import type { SoundEffectKey, SoundEngine } from '../audio/soundEngine';
import type { NetNeighborState, NetWorldSnapshot } from '../net/protocol';
import type {
  ActiveBroadcastState,
  ActiveRegisterSession,
  CatEmoteKind,
  ChefEntity,
  ChefOrder,
  CustomerEntity,
  DailyMenu,
  DifficultyConfig,
  DifficultyKey,
  EvaluationResult,
  FloatingEffect,
  FridgeRightPrompt,
  GameMetrics,
  GameMode,
  GamePhase,
  GridPoint,
  HangoutMikanPeel,
  HangoutNpcCat,
  HangoutRuntimeState,
  HangoutTableTea,
  InteractHint,
  KitchenTray,
  NeighborVisitorState,
  PendingTarget,
  PlacedGift,
  PlayerContribution,
  PlayerEntity,
  PlayerSlot,
  SeasonalEventMenu,
  SideType,
  StationDef,
  TableDef,
  TableRuntime,
} from '../types/game';
import { BabanukiEngine } from './babanukiEngine';
import { createEmptyMetrics, evaluateShift } from './evaluator';
import { findBestPathToAny, findPath, isWalkableTile } from './pathfinding';
import {
  getPuddingRecipeById,
  loadPuddingStock,
  savePuddingStock,
  type PuddingRecipeId,
  type PuddingStockInfo,
} from './puddingEngine';

export const MAKANAI_DURATION_SECONDS = 9.5;

const LOCAL_SELF_CLEANUP_BASE_CHANCE = 0.35;
const LOCAL_SELF_CLEANUP_HAPPY_CHANCE = 0.48;
const LOCAL_SELF_CLEANUP_MAX_CONCURRENT = 2;
const LOCAL_SELF_WASH_DURATION_SEC = 2.5;
const LOCAL_SELF_CLEANUP_FAILSAFE_SEC = 4.0;
const WEST_SINK_IDS: readonly ('sink_west_1' | 'sink_west_2')[] = ['sink_west_1', 'sink_west_2'];

const LOCAL_SELF_START_LINES = [
  '自分の分は洗っとくけぇね〜🫧',
  '食器棚に返しとくよー♪',
  'いつものように洗って帰るけぇね！',
  'ごちそうさん、お皿洗っとくよ〜',
];

const LOCAL_SELF_WASH_LINES = [
  'キュッキュッ♪',
  'じゃぶじゃぶ洗っとくけぇね🫧',
  'いつもの洗い場じゃね〜♪',
];

const HANGOUT_CHEF_CHAT_LINES = [
  '今日も大崎下島の風が気持ちいいにゃ〜',
  'お茶もみかんも好きなだけどうぞにゃ🍊',
  'テーブルに座るとババ抜きで遊べるにゃ🃏',
  '急がなくていいけぇ、のんびりしていきんさい🍵',
  'ご近所さんからまたみかんが届くかもしれんにゃ♪',
  'ほっこりする時間がいちばんのごちそうじゃね✨',
];

const HANGOUT_CHEF_ROAM_POINTS: GridPoint[] = [
  { x: 15, y: 12 },
  { x: 15, y: 17 },
  { x: 12, y: 20 },
  { x: 8, y: 16 },
  { x: 7, y: 24 },
  { x: 14, y: 23 },
];

export interface GameSnapshot {
  mode: GameMode;
  phase: GamePhase;
  elapsedSec: number;
  remainingSec: number;
  makanaiRemainingSec: number;
  clockText: string;
  isLastOrder: boolean;
  paused: boolean;
  finished: boolean;
  difficulty: DifficultyConfig;
  menu: DailyMenu;
  environment: IslandEnvironment;
  neighborVisitor: NetNeighborState | null;
  placedGifts: PlacedGift[];
  activeBroadcast: ActiveBroadcastState | null;
  activeSeasonalEvent: SeasonalEventMenu | null;
  fridgeRightPrompt: FridgeRightPrompt | null;
  puddingStock: PuddingStockInfo | null;
  hangout: HangoutRuntimeState | null;
  player: PlayerEntity; // Active local viewer's player (defaults to 1P on host/solo)
  players: PlayerEntity[]; // All 1..4 players in session
  chef: ChefEntity;
  customers: CustomerEntity[];
  tables: TableRuntime[];
  trays: KitchenTray[];
  chefOrders: ChefOrder[];
  effects: FloatingEffect[];
  metrics: GameMetrics;
  activeHint: InteractHint | null;
  playerRegisterMode: boolean;
  registerSession: ActiveRegisterSession | null;
}

export class GameEngine {
  public readonly map: MapData;
  private sound: SoundEngine;

  public mode: GameMode = 'shift';
  public difficulty: DifficultyConfig = DIFFICULTIES.normal;
  public menu!: DailyMenu;
  public environment: IslandEnvironment = createDefaultEnvironment();

  public phase: GamePhase = 'play';
  public elapsedSec = 0;
  public makanaiTimer = 0;
  public paused = false;
  public finished = false;
  public lastOrderAnnounced = false;

  public players: PlayerEntity[] = [];
  public chef!: ChefEntity;
  public customers: CustomerEntity[] = [];
  public tables: TableRuntime[] = [];
  public trays: KitchenTray[] = [];
  public chefOrders: ChefOrder[] = [];
  public effects: FloatingEffect[] = [];
  public metrics: GameMetrics = createEmptyMetrics();
  public activeRegisterSession: ActiveRegisterSession | null = null;
  public neighborVisitor: NeighborVisitorState | null = null;
  public placedGifts: PlacedGift[] = [];
  public activeBroadcast: ActiveBroadcastState | null = null;
  public activeSeasonalEvent: SeasonalEventMenu | null = null;
  public fridgeRightPrompt: FridgeRightPrompt | null = null;
  public puddingStock: PuddingStockInfo | null = loadPuddingStock();
  public lastResult: EvaluationResult | null = null;

  private eventOrdersSpawnedThisShift = 0;
  private cafeOrdersSpawnedThisShift = 0;

  // Hangout ("まめな食堂で過ごすモード") state
  public hangoutTableTeas: HangoutTableTea[] = [];
  public hangoutMikanPeels: HangoutMikanPeel[] = [];
  public hangoutNpcCats: HangoutNpcCat[] = [];
  private babanuki = new BabanukiEngine();
  private nextHangoutPropId = 1;
  private chefHangoutRoamTimer = 5;
  private hangoutNextVisitSec = 32;
  private hangoutNextBroadcastSec = 55;

  private pendingResult: EvaluationResult | null = null;
  private contributions = new Map<PlayerSlot, PlayerContribution>();
  private shiftPlayerCount = 1;
  private nextEmoteSeq = 1;
  private nextGiftId = 1;
  private nextBroadcastId = 1;
  private osusowakeSchedule: number[] = [];
  private osusowakeIndex = 0;
  private broadcastTriggerSec = 65;
  private broadcastTriggered = false;

  private keysHeld = new Set<string>();
  private analogX = 0;
  private analogY = 0;
  private nextUid = 1;
  private nextOrderId = 1;
  private nextEffectId = 1;
  private netSeq = 0;
  private spawnTimer = 3;
  private wasAtCapacity = false;
  private pendingNetSounds: SoundEffectKey[] = [];
  private pendingNetToast: string | null = null;
  private toastCallback?: (msg: string) => void;
  private finishCallback?: (result: EvaluationResult) => void;

  constructor(sound: SoundEngine) {
    this.map = buildMapData();
    this.sound = sound;
  }

  public get player(): PlayerEntity {
    return this.players[0];
  }

  public get activeHint(): InteractHint | null {
    return this.players[0]?.activeHint ?? null;
  }

  public setCallbacks(
    onToast: (msg: string) => void,
    onFinish: (result: EvaluationResult) => void
  ): void {
    this.toastCallback = onToast;
    this.finishCallback = onFinish;
  }

  public setEnvironment(env: IslandEnvironment): void {
    this.environment = { ...env };
  }

  public setSeasonalEvent(ev: SeasonalEventMenu | null): void {
    this.activeSeasonalEvent = ev ? { ...ev } : null;
  }

  public startNewShift(
    difficultyKey: DifficultyKey,
    menu: DailyMenu,
    activeSlots: PlayerSlot[] = [1],
    slotCatIds: Partial<Record<PlayerSlot, string>> = {},
    seasonalEvent: SeasonalEventMenu | null = this.activeSeasonalEvent
  ): void {
    this.activeSeasonalEvent = seasonalEvent ? { ...seasonalEvent } : null;
    this.fridgeRightPrompt = null;
    this.eventOrdersSpawnedThisShift = 0;
    this.cafeOrdersSpawnedThisShift = 0;
    const baseDiff = DIFFICULTIES[difficultyKey];
    const pCount = Math.max(1, Math.min(4, activeSlots.length));

    // Gently scale capacity & pacing for 2-4 co-op players (cozy, never overwhelming!)
    if (pCount === 1) {
      this.difficulty = { ...baseDiff };
    } else if (pCount === 2) {
      this.difficulty = {
        ...baseDiff,
        maxConcurrentGuests: Math.min(5, baseDiff.maxConcurrentGuests + 1),
        spawnIntervalMin: Math.max(13, Math.round(baseDiff.spawnIntervalMin * 0.86)),
        spawnIntervalMax: Math.max(19, Math.round(baseDiff.spawnIntervalMax * 0.86)),
        targetServedForS: Math.round(baseDiff.targetServedForS * 1.25),
        targetServedForA: Math.round(baseDiff.targetServedForA * 1.25),
        targetServedForB: Math.round(baseDiff.targetServedForB * 1.25),
      };
    } else if (pCount === 3) {
      this.difficulty = {
        ...baseDiff,
        maxConcurrentGuests: Math.min(6, baseDiff.maxConcurrentGuests + 2),
        spawnIntervalMin: Math.max(11, Math.round(baseDiff.spawnIntervalMin * 0.76)),
        spawnIntervalMax: Math.max(16, Math.round(baseDiff.spawnIntervalMax * 0.76)),
        targetServedForS: Math.round(baseDiff.targetServedForS * 1.45),
        targetServedForA: Math.round(baseDiff.targetServedForA * 1.45),
        targetServedForB: Math.round(baseDiff.targetServedForB * 1.45),
      };
    } else {
      // 4 players: lively yet comfortable rotation with room for register + hall division of labor
      this.difficulty = {
        ...baseDiff,
        initialSpawnDelay: Math.min(baseDiff.initialSpawnDelay, 2.5),
        maxConcurrentGuests: Math.min(7, baseDiff.maxConcurrentGuests + 2),
        spawnIntervalMin: Math.max(9.5, Number((baseDiff.spawnIntervalMin * 0.66).toFixed(1))),
        spawnIntervalMax: Math.max(14.5, Number((baseDiff.spawnIntervalMax * 0.66).toFixed(1))),
        targetServedForS: Math.round(baseDiff.targetServedForS * 1.65),
        targetServedForA: Math.round(baseDiff.targetServedForA * 1.65),
        targetServedForB: Math.round(baseDiff.targetServedForB * 1.65),
      };
    }

    this.mode = 'shift';
    this.menu = menu;
    this.phase = 'play';
    this.elapsedSec = 0;
    this.makanaiTimer = 0;
    this.paused = false;
    this.finished = false;
    this.lastResult = null;
    this.pendingResult = null;
    this.shiftPlayerCount = pCount;
    this.lastOrderAnnounced = false;
    this.keysHeld.clear();
    this.hangoutTableTeas = [];
    this.hangoutMikanPeels = [];
    this.hangoutNpcCats = [];
    this.babanuki.reset();

    this.nextUid = 1;
    this.nextOrderId = 1;
    this.nextEffectId = 1;
    this.nextEmoteSeq = 1;
    this.nextGiftId = 1;
    this.nextBroadcastId = 1;
    this.netSeq = 0;
    this.spawnTimer = this.difficulty.initialSpawnDelay;
    this.wasAtCapacity = false;
    this.analogX = 0;
    this.analogY = 0;
    this.pendingNetSounds = [];
    this.pendingNetToast = null;

    // Schedule 1–2 cozy Osusowake neighbor visits & 1 nostalgic Island PA Broadcast per shift!
    const visit1 = 22 + Math.random() * 14;
    const visit2 = 140 + Math.random() * 35;
    this.osusowakeSchedule = Math.random() < 0.7 ? [visit1, visit2] : [visit1];
    this.osusowakeIndex = 0;
    this.broadcastTriggerSec = 52 + Math.random() * 24;
    this.broadcastTriggered = false;
    this.neighborVisitor = null;
    this.placedGifts = [];
    this.activeBroadcast = null;

    this.contributions.clear();
    this.players = activeSlots.map((slot) => {
      const sp = PLAYER_SPAWNS[slot];
      const requestedCat = slotCatIds[slot];
      const catId =
        requestedCat && isPlayableCatId(requestedCat) ? requestedCat : DEFAULT_PLAYER_CAT_ID;
      this.contributions.set(slot, {
        slot,
        catId,
        teaServed: 0,
        prepSteps: 0,
        mealsServed: 0,
        cleanupSteps: 0,
        registerCheckouts: 0,
        wakes: 0,
      });
      return {
        slot,
        catId,
        active: true,
        x: sp.x,
        y: sp.y,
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
    });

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
      bubbleText:
        pCount >= 3
          ? `${pCount}人営業にゃ！レジ会計もよろしく頼むにゃ💰`
          : pCount > 1
            ? `みんなで頑張るにゃ！(${pCount}人)`
            : '今日もまめに頑張るにゃ！',
      bubbleTimer: 4.0,
    };

    this.customers = [];
    this.trays = [];
    this.chefOrders = [];
    this.effects = [];
    this.activeRegisterSession = null;
    this.fridgeRightPrompt = null;
    this.metrics = createEmptyMetrics();
    this.metrics.wasThreePlayerRegisterMode = pCount >= 3;
    this.tables = TABLES.map((t) => ({
      tableId: t.id,
      occupantUid: null,
      dirty: false,
      dirtySince: 0,
      hasTeaCup: false,
      hasServedMeal: false,
      servedMenuChoice: null,
      hasEventDish: false,
      hasCafeCoffee: false,
      hasCafeCake: false,
    }));
  }

  /**
   * 第2弾：「まめな食堂で過ごすモード」（タイマー・スコア・接客タスクなしのくつろぎコミュニティ空間）
   * 1人でも最大4人マルチプレイでも遊べる！
   */
  public startHangout(
    menu: DailyMenu,
    activeSlots: PlayerSlot[] = [1],
    slotCatIds: Partial<Record<PlayerSlot, string>> = {}
  ): void {
    this.mode = 'hangout';
    this.menu = menu;
    this.phase = 'play';
    this.elapsedSec = 0;
    this.makanaiTimer = 0;
    this.paused = false;
    this.finished = false;
    this.lastResult = null;
    this.pendingResult = null;
    this.shiftPlayerCount = Math.max(1, Math.min(4, activeSlots.length));
    this.lastOrderAnnounced = false;
    this.keysHeld.clear();

    this.nextUid = 1;
    this.nextOrderId = 1;
    this.nextEffectId = 1;
    this.nextEmoteSeq = 1;
    this.nextGiftId = 1;
    this.nextBroadcastId = 1;
    this.nextHangoutPropId = 1;
    this.netSeq = 0;
    this.analogX = 0;
    this.analogY = 0;
    this.pendingNetSounds = [];
    this.pendingNetToast = null;

    this.neighborVisitor = null;
    this.activeBroadcast = null;
    // Start with 1 fresh Osusowake mikan box already set out by the entrance so players can peel mikans right away!
    this.placedGifts = [
      {
        id: this.nextGiftId++,
        kind: 'mikan_box',
        x: OSUSOWAKE_SPOTS[0].giftPos.x,
        y: OSUSOWAKE_SPOTS[0].giftPos.y,
      },
    ];
    this.hangoutNextVisitSec = 34 + Math.random() * 14;
    this.hangoutNextBroadcastSec = 48 + Math.random() * 18;
    this.chefHangoutRoamTimer = 4.5;

    this.hangoutTableTeas = [];
    this.hangoutMikanPeels = [];
    this.hangoutNpcCats = [];
    this.babanuki.reset();

    this.contributions.clear();
    const hangoutSpawns: Record<PlayerSlot, GridPoint> = {
      1: { x: 8, y: 24 },
      2: { x: 11, y: 24 },
      3: { x: 8, y: 21 },
      4: { x: 11, y: 21 },
    };

    this.players = activeSlots.map((slot) => {
      const sp = hangoutSpawns[slot] ?? PLAYER_SPAWNS[slot];
      const requestedCat = slotCatIds[slot];
      const catId =
        requestedCat && isPlayableCatId(requestedCat) ? requestedCat : DEFAULT_PLAYER_CAT_ID;
      return {
        slot,
        catId,
        active: true,
        x: sp.x,
        y: sp.y,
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
    });

    this.chef = {
      x: 14,
      y: 23,
      facing: -1,
      state: 'idle',
      path: [],
      activeOrderId: null,
      activeCustomerUid: null,
      actionTimer: 0,
      animTime: 0,
      bubbleText: 'いらっしゃいにゃ！お茶やみかんでゆっくりしていってね🍵',
      bubbleTimer: 5.0,
    };

    this.customers = [];
    this.trays = [];
    this.chefOrders = [];
    this.effects = [];
    this.activeRegisterSession = null;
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
  }

  public isPlayerRegisterActive(): boolean {
    if (this.mode === 'hangout') return false;
    return this.players.filter((p) => p.active).length >= 3;
  }

  public getPlayerBySlot(slot: PlayerSlot): PlayerEntity | undefined {
    return this.players.find((p) => p.slot === slot && p.active);
  }

  /** Mid-game guest disconnect: safely release carried ready tray & fail-safe register handover! */
  public removeGuestPlayer(slot: PlayerSlot): void {
    const p = this.players.find((pl) => pl.slot === slot);
    if (!p || !p.active) return;

    const wasManualRegister = this.isPlayerRegisterActive();

    // If disconnecting player was operating the register or fridge prompt, release immediately!
    if (this.activeRegisterSession?.operatorSlot === slot) {
      this.closeRegisterSession(slot);
    }
    if (this.fridgeRightPrompt?.slot === slot) {
      this.fridgeRightPrompt = null;
    }

    // If disconnecting guest was holding a ready meal tray, return it to a free prep counter slot!
    if (p.carry.kind === 'tray_ready') {
      const used = new Set(this.trays.map((t) => t.slotId));
      const freeSlot = TRAY_SLOTS.find((s) => !used.has(s.slotId));
      if (freeSlot) {
        const lunch = p.carry.menuChoice === 'A' ? this.menu.lunchA : this.menu.lunchB;
        this.trays.push({
          slotId: freeSlot.slotId,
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
      }
    }

    // If disconnecting guest had order memos in pocket, relay them directly to Chef so guests don't wait forever!
    if (p.memos.length > 0) {
      for (const memo of p.memos) {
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
    }

    p.carry = { kind: 'empty' };
    p.busyAction = null;
    p.seated = null;
    p.speechText = null;
    p.speechTimer = 0;
    p.active = false;

    if (this.mode === 'hangout') {
      if (this.babanuki.handleSlotDisconnected(slot)) {
        this.hangoutNpcCats = [];
        this.emitToast(`👋 ${slot}P が退出したためババ抜きを終了しました（また遊ぼうね♪）`);
      } else {
        this.emitToast(`👋 ${slot}P が退出しました`);
      }
      return;
    }

    // Fail-safe: if team drops below 3 players, automatically hand register back over to Chef!
    if (wasManualRegister && !this.isPlayerRegisterActive()) {
      if (this.activeRegisterSession) {
        this.closeRegisterSession(this.activeRegisterSession.operatorSlot);
      }
      for (const c of this.customers) {
        if (c.state === 'register_sleeping' || c.state === 'register_browsing' || c.state === 'paying') {
          c.state = 'waiting_register';
          c.idleTimer = 0;
          c.bubbleText = 'お会計お願いにゃ♪';
          c.bubbleTimer = 2.5;
        }
      }
      this.emitToast(`👋 ${slot}P が退出しました（料理長がレジ会計を引き継ぎます！）`);
    } else {
      this.emitToast(`👋 ${slot}P が退出しました（残りのメンバーで営業を続けます！）`);
    }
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

  public setRemotePlayerInput(slot: PlayerSlot, ix: number, iy: number): void {
    const p = this.getPlayerBySlot(slot);
    if (!p) return;
    p.inputX = Math.max(-1, Math.min(1, ix));
    p.inputY = Math.max(-1, Math.min(1, iy));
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

  private recordContribution(
    slot: PlayerSlot,
    field: 'teaServed' | 'prepSteps' | 'mealsServed' | 'cleanupSteps' | 'registerCheckouts' | 'wakes',
    delta = 1
  ): void {
    const entry = this.contributions.get(slot);
    if (entry) {
      entry[field] += delta;
    }
  }

  /** Chat-free cat emote action ('meow' / 'purr' / 'bow') with 1.5s cooldown per player (works during Play & Makanai!) */
  public triggerPlayerEmote(slot: PlayerSlot, kind: CatEmoteKind): boolean {
    if (this.finished || this.paused) return false;
    const p = this.getPlayerBySlot(slot);
    if (!p || p.emoteCooldown > 0) return false;

    p.emote = {
      kind,
      remainingSec: 2.0,
      seq: this.nextEmoteSeq++,
    };
    p.emoteCooldown = 1.5;

    const soundKey: SoundEffectKey =
      kind === 'meow' ? 'emoteMeow' : kind === 'purr' ? 'emotePurr' : 'emoteBow';
    this.emitSound(soundKey);
    return true;
  }

  /** Begin ~9.5s warm post-shift "Makanai Time" around Table ③ before showing Result screen! */
  public startMakanaiTime(): void {
    if (this.phase !== 'play') return;

    // Freeze shift metrics immediately so post-shift relaxation never affects scores
    this.pendingResult = evaluateShift(
      this.metrics,
      this.difficulty,
      this.shiftPlayerCount,
      Array.from(this.contributions.values())
    );

    this.phase = 'makanai';
    this.makanaiTimer = MAKANAI_DURATION_SECONDS;
    this.paused = false;
    this.activeRegisterSession = null;
    this.activeBroadcast = null;
    this.neighborVisitor = null;

    // All remaining customers leave happily
    for (const c of this.customers) {
      if (c.state !== 'leaving') {
        c.state = 'leaving';
        c.carryKind = 'none';
        c.selfCleanupSinkId = null;
        c.selfCleanupWaitTimer = 0;
        c.registerQueueSlot = -1;
        c.bubbleText = 'ごちそうさまにゃ〜！';
        c.bubbleTimer = 2.6;
        c.path = findPath(this.map.solid, c, ENTRANCE_EXIT);
      }
    }

    // Clear Table ③ (big sofa table) to lay out the steaming Makanai feast!
    const tbl3 = this.tables.find((t) => t.tableId === 3);
    if (tbl3) {
      tbl3.occupantUid = null;
      tbl3.dirty = false;
      tbl3.hasTeaCup = true;
      tbl3.hasServedMeal = false;
      tbl3.servedMenuChoice = null;
    }

    // Gather Chef & all active players (1P..4P) around Table ③ (x=2..5, y=18..19, sofa at y=20)
    this.chef.x = 3.85;
    this.chef.y = 17.05;
    this.chef.facing = 1;
    this.chef.state = 'idle';
    this.chef.path = [];
    this.chef.bubbleText = 'おつかれさまにゃ！みんなでまかない食べよう🍽️';
    this.chef.bubbleTimer = 99;

    const makanaiSeats: Record<PlayerSlot, { x: number; y: number; facing: number }> = {
      1: { x: 2.35, y: 17.15, facing: 1 },
      2: { x: 5.25, y: 17.15, facing: -1 },
      3: { x: 2.75, y: 20.2, facing: 1 },
      4: { x: 4.85, y: 20.2, facing: -1 },
    };

    for (const p of this.players) {
      if (!p.active) continue;
      const seat = makanaiSeats[p.slot];
      p.x = seat.x;
      p.y = seat.y;
      p.facing = seat.facing;
      p.vx = 0;
      p.vy = 0;
      p.inputX = 0;
      p.inputY = 0;
      p.isMoving = false;
      p.carry = { kind: 'empty' };
      p.memos = [];
      p.path = [];
      p.pendingInteractTarget = null;
      p.busyAction = null;
      p.activeHint = null;
    }

    this.emitSound('dishReadyBell');
    this.emitToast('🍽️ 本日のランチ営業おしまい！みんなでまかないタイム♪');
  }

  /** Complete Makanai Time and transition everyone to Result screen */
  public finishMakanaiNow(): EvaluationResult {
    if (this.finished && this.lastResult) {
      return this.lastResult;
    }
    const result =
      this.pendingResult ??
      evaluateShift(
        this.metrics,
        this.difficulty,
        this.shiftPlayerCount,
        Array.from(this.contributions.values())
      );
    this.phase = 'result';
    this.finished = true;
    this.paused = false;
    this.activeRegisterSession = null;
    this.lastResult = result;
    this.emitSound('resultFanfare');
    this.finishCallback?.(result);
    return result;
  }

  /** End shift early (from pause menu) -> enters Makanai Time cleanly, or finishes if already in Makanai */
  public finishShiftNow(): void {
    if (this.finished) return;
    if (this.phase === 'play') {
      this.startMakanaiTime();
    } else if (this.phase === 'makanai') {
      this.finishMakanaiNow();
    }
  }

  public getClockText(): string {
    const ratio = Math.max(0, Math.min(1, this.elapsedSec / SHIFT_DURATION_SECONDS));
    const totalMinutes = 11 * 60 + 30 + Math.floor(ratio * 150);
    const h = Math.floor(totalMinutes / 60);
    const m = totalMinutes % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  public registerMadePudding(
    _slot: PlayerSlot,
    recipeId: PuddingRecipeId,
    name: string,
    makerName: string
  ): void {
    const def = getPuddingRecipeById(recipeId);
    this.puddingStock = {
      recipeId: def.id,
      name: name || def.name,
      makerName: makerName || '島ねこ',
      caramelColor: def.caramelColor,
      bodyColor: def.bodyColor,
    };
    savePuddingStock(this.puddingStock);
    this.chef.bubbleText = def.hangoutChefBubble;
    this.chef.bubbleTimer = 4.5;
    this.emitSound('osusowakeChime');
    this.emitToast(`🍮 ${this.puddingStock.makerName} が『${this.puddingStock.name}』を作って冷蔵庫③にストックしたにゃ！`);
  }

  public getSnapshot(viewerSlot: PlayerSlot = 1): GameSnapshot {
    const remainingSec = Math.max(0, SHIFT_DURATION_SECONDS - this.elapsedSec);
    const viewer = this.getPlayerBySlot(viewerSlot) ?? this.players[0];
    const nv = this.neighborVisitor;
    return {
      mode: this.mode,
      phase: this.phase,
      elapsedSec: this.elapsedSec,
      remainingSec,
      makanaiRemainingSec: Math.max(0, this.makanaiTimer),
      clockText: this.getClockText(),
      isLastOrder: this.mode === 'shift' && remainingSec <= LAST_ORDER_REMAINING_SECONDS,
      paused: this.paused,
      finished: this.finished,
      difficulty: this.difficulty,
      menu: this.menu,
      environment: this.environment,
      neighborVisitor: nv
        ? {
            uid: nv.uid,
            catId: nv.catId,
            giftKind: nv.giftKind,
            x: nv.x,
            y: nv.y,
            facing: nv.facing,
            phase: nv.phase,
            animTime: nv.animTime,
            bubbleText: nv.bubbleText,
          }
        : null,
      placedGifts: this.placedGifts,
      activeBroadcast: this.activeBroadcast,
      activeSeasonalEvent: this.activeSeasonalEvent,
      fridgeRightPrompt: this.fridgeRightPrompt,
      puddingStock: this.puddingStock,
      hangout:
        this.mode === 'hangout'
          ? {
              tableTeas: this.hangoutTableTeas,
              mikanPeels: this.hangoutMikanPeels,
              npcCats: this.hangoutNpcCats,
              babanuki: this.babanuki.buildClientView(viewerSlot),
            }
          : null,
      player: viewer,
      players: this.players.filter((p) => p.active),
      chef: this.chef,
      customers: this.customers,
      tables: this.tables,
      trays: this.trays,
      chefOrders: this.chefOrders,
      effects: this.effects,
      metrics: this.metrics,
      activeHint: this.phase === 'play' ? viewer?.activeHint ?? null : null,
      playerRegisterMode: this.isPlayerRegisterActive(),
      registerSession: this.activeRegisterSession,
    };
  }

  /** Lightweight ~18–20Hz host-to-guest snapshot builder (supports per-slot private Babanuki hands!) */
  public buildNetSnapshotsForSlots(slots: PlayerSlot[]): Map<PlayerSlot, NetWorldSnapshot> {
    const base = this.buildNetSnapshotCore(null);
    const out = new Map<PlayerSlot, NetWorldSnapshot>();
    for (const slot of slots) {
      if (this.mode === 'hangout') {
        out.set(slot, {
          ...base,
          hangout: {
            tableTeas: this.hangoutTableTeas,
            mikanPeels: this.hangoutMikanPeels.map((mp) => ({
              ...mp,
              remainingSec: Number(mp.remainingSec.toFixed(1)),
            })),
            npcCats: this.hangoutNpcCats.map((nc) => ({
              ...nc,
              animTime: Number(nc.animTime.toFixed(2)),
            })),
            babanuki: this.babanuki.buildClientView(slot),
          },
        });
      } else {
        out.set(slot, base);
      }
    }
    return out;
  }

  public buildNetSnapshot(forSlot: PlayerSlot | null = null): NetWorldSnapshot {
    return this.buildNetSnapshotCore(forSlot);
  }

  private buildNetSnapshotCore(forSlot: PlayerSlot | null): NetWorldSnapshot {
    const remainingSec = Math.max(0, SHIFT_DURATION_SECONDS - this.elapsedSec);
    const sounds = this.pendingNetSounds.splice(0, this.pendingNetSounds.length);
    const toast = this.pendingNetToast;
    this.pendingNetToast = null;
    const nv = this.neighborVisitor;

    return {
      seq: ++this.netSeq,
      mode: this.mode,
      phase: this.phase,
      elapsedSec: Number(this.elapsedSec.toFixed(2)),
      remainingSec: Number(remainingSec.toFixed(2)),
      makanaiRemainingSec: Number(Math.max(0, this.makanaiTimer).toFixed(1)),
      clockText: this.getClockText(),
      isLastOrder: this.mode === 'shift' && remainingSec <= LAST_ORDER_REMAINING_SECONDS,
      paused: this.paused,
      finished: this.finished,
      mealsServed: this.metrics.mealsServed,
      checkoutsCompleted: this.metrics.checkoutsCompleted,
      totalSalesYen: this.metrics.totalSalesYen,
      localSelfCleanupsCompleted: this.metrics.localSelfCleanupsCompleted,
      playerRegisterMode: this.isPlayerRegisterActive(),
      registerSession: this.activeRegisterSession,
      environment: this.environment,
      neighborVisitor: nv
        ? {
            uid: nv.uid,
            catId: nv.catId,
            giftKind: nv.giftKind,
            x: Number(nv.x.toFixed(2)),
            y: Number(nv.y.toFixed(2)),
            facing: nv.facing,
            phase: nv.phase,
            animTime: Number(nv.animTime.toFixed(2)),
            bubbleText: nv.bubbleText,
          }
        : null,
      placedGifts: this.placedGifts,
      activeBroadcast: this.activeBroadcast
        ? {
            id: this.activeBroadcast.id,
            text: this.activeBroadcast.text,
            remainingSec: Number(this.activeBroadcast.remainingSec.toFixed(1)),
          }
        : null,
      activeSeasonalEvent: this.activeSeasonalEvent,
      fridgeRightPrompt: this.fridgeRightPrompt,
      puddingStock: this.puddingStock,
      hangout:
        this.mode === 'hangout'
          ? {
              tableTeas: this.hangoutTableTeas,
              mikanPeels: this.hangoutMikanPeels.map((mp) => ({
                ...mp,
                remainingSec: Number(mp.remainingSec.toFixed(1)),
              })),
              npcCats: this.hangoutNpcCats.map((nc) => ({
                ...nc,
                animTime: Number(nc.animTime.toFixed(2)),
              })),
              babanuki: this.babanuki.buildClientView(forSlot),
            }
          : null,
      ...(this.finished && this.lastResult ? { resultData: this.lastResult } : {}),
      players: this.players
        .filter((p) => p.active)
        .map((p) => ({
          slot: p.slot,
          catId: p.catId,
          active: p.active,
          x: Number(p.x.toFixed(2)),
          y: Number(p.y.toFixed(2)),
          facing: p.facing,
          isMoving: p.isMoving,
          animTime: Number(p.animTime.toFixed(2)),
          carry: p.carry,
          memos: p.memos,
          busyAction: p.busyAction
            ? {
                ...p.busyAction,
                progress: Number(p.busyAction.progress.toFixed(2)),
              }
            : null,
          activeHint: this.phase === 'play' ? p.activeHint : null,
          emote: p.emote
            ? {
                kind: p.emote.kind,
                remainingSec: Number(p.emote.remainingSec.toFixed(2)),
                seq: p.emote.seq,
              }
            : null,
          seated: p.seated,
          speechText: p.speechText,
        })),
      chef: {
        x: Number(this.chef.x.toFixed(2)),
        y: Number(this.chef.y.toFixed(2)),
        facing: this.chef.facing,
        state: this.chef.state,
        animTime: Number(this.chef.animTime.toFixed(2)),
        bubbleText: this.chef.bubbleText,
        isWalking: this.chef.path.length > 0,
      },
      customers: this.customers.map((c) => ({
        uid: c.uid,
        catId: c.catId,
        tableId: c.tableId,
        x: Number(c.x.toFixed(2)),
        y: Number(c.y.toFixed(2)),
        facing: c.facing,
        state: c.state,
        menuChoice: c.menuChoice,
        stateTimer: Number(c.stateTimer.toFixed(2)),
        animTime: Number(c.animTime.toFixed(2)),
        bubbleText: c.bubbleText,
        isWalking: c.path.length > 0,
        carryKind: c.carryKind,
        isLocalResident: c.isLocalResident,
        registerLineId: c.registerLineId,
        cafeOrder: c.cafeOrder,
      })),
      tables: this.tables,
      trays: this.trays.map((tr) => ({
        ...tr,
        dressingProgress: Number(tr.dressingProgress.toFixed(2)),
      })),
      chefOrders: this.chefOrders.map((o) => ({
        ...o,
        cookProgress: Number(o.cookProgress.toFixed(2)),
      })),
      effects: this.effects.map((ef) => ({
        ...ef,
        x: Number(ef.x.toFixed(2)),
        y: Number(ef.y.toFixed(2)),
        life: Number(ef.life.toFixed(2)),
      })),
      sounds,
      toast,
    };
  }

  private emitSound(key: SoundEffectKey): void {
    this.sound.play(key);
    if (key !== 'footstep' && this.pendingNetSounds.length < 8) {
      this.pendingNetSounds.push(key);
    }
  }

  private emitToast(msg: string): void {
    this.toastCallback?.(msg);
    this.pendingNetToast = msg;
  }

  /** Local 1P keyboard / action button trigger */
  public triggerKeyboardInteract(): void {
    this.triggerPlayerInteract(1);
  }

  /** Any player (1P / 2P / 3P / 4P) interact trigger */
  public triggerPlayerInteract(slot: PlayerSlot): void {
    if (this.paused || this.finished || this.phase !== 'play') return;
    if (this.activeRegisterSession?.operatorSlot === slot) return;
    if (this.fridgeRightPrompt?.slot === slot) return;
    const p = this.getPlayerBySlot(slot);
    if (!p || p.busyAction) return;

    if (this.mode === 'hangout') {
      if (this.babanuki.isActive() && this.babanuki.hasSlot(slot)) return;
      const hint = this.computeHangoutInteractHint(p);
      if (!hint) return;
      this.executeHangoutInteraction(p, hint.target);
      return;
    }

    const hint = this.computeNearestInteractHint(p);
    if (!hint) return;
    this.executeInteraction(p, hint.target);
  }

  /** Local 1P map click */
  public handleMapClick(worldX: number, worldY: number): void {
    this.sound.unlock();
    this.handlePlayerMapClick(1, worldX, worldY);
  }

  /** Any player (1P / 2P / 3P / 4P) map tap/click */
  public handlePlayerMapClick(slot: PlayerSlot, worldX: number, worldY: number): void {
    if (this.paused || this.finished || this.phase !== 'play') return;
    const p = this.getPlayerBySlot(slot);
    if (!p) return;

    if (this.mode === 'hangout') {
      this.handleHangoutMapClick(p, worldX, worldY);
      return;
    }

    if (p.busyAction) {
      p.busyAction = null;
    }

    const tx = Math.floor(worldX);
    const ty = Math.floor(worldY);
    if (tx < 0 || ty < 0 || tx >= MAP_COLS || ty >= MAP_ROWS) return;

    // 1. Clicking near Chef with memos
    const distChef = Math.hypot(worldX - (this.chef.x + 0.5), worldY - (this.chef.y + 0.5));
    if (distChef <= 1.25 && p.memos.length > 0) {
      const target: PendingTarget = { kind: 'chef' };
      if (Math.hypot(p.x - this.chef.x, p.y - this.chef.y) <= 2.6) {
        this.executeInteraction(p, target);
      } else {
        const chefTile = { x: Math.round(this.chef.x), y: Math.round(this.chef.y) };
        p.path = findPath(this.map.solid, p, chefTile);
        p.pendingInteractTarget = target;
      }
      return;
    }

    // 2. Clicking a specific tray slot on prep counters
    for (const sl of TRAY_SLOTS) {
      if (Math.hypot(worldX - (sl.x + 0.5), worldY - (sl.y + 0.5)) <= 0.85) {
        const stId = sl.slotId <= 4 ? 'prep_upper' : 'prep_lower';
        this.walkAndInteract(p, { kind: 'station', stationId: stId, slotId: sl.slotId }, sl.interactTiles);
        return;
      }
    }

    // 3. Clicking a Table or seated customer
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
        this.walkAndInteract(p, { kind: 'table', tableId: tbl.id }, tbl.interactTiles);
        return;
      }
    }

    // 4. Clicking an interactive Station (including Register in 3-player mode!)
    const manualRegister = this.isPlayerRegisterActive();
    if (this.activeRegisterSession?.operatorSlot === slot) {
      this.closeRegisterSession(slot);
    }

    if (manualRegister) {
      const regStation = STATIONS.find((s) => s.type === 'register');
      if (regStation) {
        const clickedRegCust = this.customers.some(
          (c) =>
            (c.state === 'waiting_register' ||
              c.state === 'register_sleeping' ||
              c.state === 'register_browsing') &&
            Math.hypot(worldX - (c.x + 0.5), worldY - (c.y + 0.4)) <= 1.15
        );
        if (clickedRegCust) {
          this.walkAndInteract(p, { kind: 'station', stationId: regStation.id }, regStation.interactTiles);
          return;
        }
      }
    }

    for (const st of STATIONS) {
      if (
        st.type !== 'stove' &&
        st.type !== 'oven' &&
        (st.type !== 'register' || manualRegister) &&
        st.type !== 'bookshelf_decor' &&
        worldX >= st.x - 0.15 &&
        worldX <= st.x + st.w + 0.15 &&
        worldY >= st.y - 0.15 &&
        worldY <= st.y + st.h + 0.15
      ) {
        this.walkAndInteract(p, { kind: 'station', stationId: st.id }, st.interactTiles);
        return;
      }
    }

    // 5. Walk to clicked floor tile
    p.path = findPath(this.map.solid, p, { x: tx, y: ty });
    p.pendingInteractTarget = null;
  }

  private walkAndInteract(p: PlayerEntity, target: PendingTarget, interactTiles: GridPoint[]): void {
    const closest = interactTiles.reduce(
      (best, pt) => {
        const d = Math.hypot(p.x - pt.x, p.y - pt.y);
        return d < best.d ? { d, pt } : best;
      },
      { d: Infinity, pt: interactTiles[0] }
    );
    if (closest.d <= 1.1) {
      p.path = [];
      p.pendingInteractTarget = null;
      if (this.mode === 'hangout') {
        this.executeHangoutInteraction(p, target);
      } else {
        this.executeInteraction(p, target);
      }
      return;
    }

    p.path = findBestPathToAny(this.map.solid, p, interactTiles);
    p.pendingInteractTarget = target;
  }

  public update(dtRaw: number): void {
    if (this.paused || this.finished) return;
    const dt = Math.min(0.05, Math.max(0, dtRaw));

    // Tick per-player emote timers & cooldowns in BOTH 'play' and 'makanai'!
    for (const p of this.players) {
      if (!p.active) continue;
      if (p.emoteCooldown > 0) p.emoteCooldown = Math.max(0, p.emoteCooldown - dt);
      if (p.emote) {
        p.emote.remainingSec -= dt;
        if (p.emote.remainingSec <= 0) {
          p.emote = null;
        }
      }
      if (p.speechTimer > 0) {
        p.speechTimer -= dt;
        if (p.speechTimer <= 0) {
          p.speechText = null;
        }
      }
    }

    // ---- Hangout Mode ("まめな食堂で過ごすモード") ----
    if (this.mode === 'hangout') {
      this.updateHangout(dt);
      return;
    }

    // ---- Post-Shift "Makanai Time" Phase ----
    if (this.phase === 'makanai') {
      this.makanaiTimer -= dt;
      this.chef.animTime += dt * 4.5;
      for (const p of this.players) {
        if (p.active) p.animTime += dt * 5.2;
      }
      // Let remaining departing customers walk swiftly out the door
      this.updateCustomers(dt * 1.45);
      this.updateEffects(dt);
      if (this.makanaiTimer <= 0) {
        this.finishMakanaiNow();
      }
      return;
    }

    this.elapsedSec += dt;

    const remaining = SHIFT_DURATION_SECONDS - this.elapsedSec;
    if (!this.lastOrderAnnounced && remaining <= LAST_ORDER_REMAINING_SECONDS) {
      this.lastOrderAnnounced = true;
      this.emitToast('🔔 ラストオーダーのお時間です！いま店内にいるお客さんを最後までおもてなししよう');
    }

    if (this.elapsedSec >= SHIFT_DURATION_SECONDS) {
      this.elapsedSec = SHIFT_DURATION_SECONDS;
      this.startMakanaiTime();
      return;
    }

    this.updateSpawner(dt);
    this.updateNeighborEvents(dt);
    this.updateIslandBroadcast(dt);
    for (const p of this.players) {
      if (p.active) {
        this.updateSinglePlayer(p, dt);
      }
    }
    this.updateChef(dt);
    this.updateCustomers(dt);
    this.updateRegisterSession();
    this.updateFridgeRightPrompt();
    this.updateEffects(dt);
    for (const p of this.players) {
      if (p.active) {
        p.activeHint = this.computeNearestInteractHint(p);
      }
    }
  }

  /** Local neighbor drops off an Osusowake gift (mikan box / fresh veggies) without blocking gameplay! */
  private updateNeighborEvents(dt: number): void {
    // Spawn next scheduled visit if none active and not in last order
    const remaining = SHIFT_DURATION_SECONDS - this.elapsedSec;
    if (
      !this.neighborVisitor &&
      remaining > LAST_ORDER_REMAINING_SECONDS + 10 &&
      this.osusowakeIndex < this.osusowakeSchedule.length &&
      this.elapsedSec >= this.osusowakeSchedule[this.osusowakeIndex] &&
      this.placedGifts.length < OSUSOWAKE_SPOTS.length
    ) {
      const spotIdx = this.placedGifts.length;
      const spot = OSUSOWAKE_SPOTS[spotIdx];
      this.osusowakeIndex++;

      const giftKind: OsusowakeGiftKind = spotIdx === 0 ? 'mikan_box' : 'veggie_basket';
      const activeCats = new Set([
        ...this.customers.map((c) => c.catId),
        ...this.players.filter((p) => p.active).map((p) => p.catId),
      ]);
      const freshNeighbors = NEIGHBOR_CAT_CANDIDATES.filter((id) => !activeCats.has(id));
      const pool = freshNeighbors.length > 0 ? freshNeighbors : NEIGHBOR_CAT_CANDIDATES;
      const catId = pool[Math.floor(Math.random() * pool.length)];

      const path = findPath(this.map.solid, ENTRANCE_SPAWN, spot.walkTarget);
      this.neighborVisitor = {
        uid: this.nextUid++,
        catId,
        giftKind,
        spotId: spot.id,
        x: ENTRANCE_SPAWN.x,
        y: ENTRANCE_SPAWN.y,
        facing: 1,
        phase: 'entering',
        timer: 0,
        animTime: 0,
        bubbleText: 'こんにちは〜おすそ分けよ♪',
        path,
      };
      this.emitSound('doorbell');
    }

    const nv = this.neighborVisitor;
    if (!nv) return;

    nv.animTime += dt * (nv.phase === 'greeting' ? 9.0 : 7.2);

    const stepNeighborPath = (): boolean => {
      if (nv.path.length === 0) return true;
      const next = nv.path[0];
      const dx = next.x - nv.x;
      const dy = next.y - nv.y;
      const dist = Math.hypot(dx, dy);
      const step = 3.0 * dt;
      if (dist <= step) {
        nv.x = next.x;
        nv.y = next.y;
        nv.path.shift();
      } else {
        nv.x += (dx / dist) * step;
        nv.y += (dy / dist) * step;
      }
      if (Math.abs(dx) > 0.02) nv.facing = dx < 0 ? -1 : 1;
      return nv.path.length === 0;
    };

    if (nv.phase === 'entering') {
      if (stepNeighborPath()) {
        const spot = OSUSOWAKE_SPOTS[nv.spotId] ?? OSUSOWAKE_SPOTS[0];
        this.placedGifts.push({
          id: this.nextGiftId++,
          kind: nv.giftKind,
          x: spot.giftPos.x,
          y: spot.giftPos.y,
        });
        nv.phase = 'greeting';
        nv.timer = 3.6;
        nv.bubbleText = pickOsusowakeLine(nv.giftKind);
        this.emitSound('osusowakeChime');
        this.spawnEffect(spot.giftPos.x, spot.giftPos.y - 0.3, '💛 おすそ分けありがとう！', '#d97a2b');
      }
    } else if (nv.phase === 'greeting') {
      nv.timer -= dt;
      if (nv.timer <= 0) {
        nv.phase = 'leaving';
        nv.bubbleText = 'またね〜がんばってね♪';
        nv.path = findPath(this.map.solid, { x: Math.round(nv.x), y: Math.round(nv.y) }, ENTRANCE_EXIT);
      }
    } else if (nv.phase === 'leaving') {
      if (stepNeighborPath()) {
        this.neighborVisitor = null;
      }
    }
  }

  /** Nostalgic Osakishimojima town PA broadcast once mid-shift */
  private updateIslandBroadcast(dt: number): void {
    if (
      !this.broadcastTriggered &&
      this.elapsedSec >= this.broadcastTriggerSec &&
      SHIFT_DURATION_SECONDS - this.elapsedSec > 20
    ) {
      this.broadcastTriggered = true;
      this.activeBroadcast = {
        id: this.nextBroadcastId++,
        text: pickIslandBroadcastLine(),
        remainingSec: 8.0,
      };
      this.emitSound('islandChime');
    }

    if (this.activeBroadcast) {
      this.activeBroadcast.remainingSec -= dt;
      if (this.activeBroadcast.remainingSec <= 0) {
        this.activeBroadcast = null;
      }
    }
  }

  private updateSpawner(dt: number): void {
    const remaining = SHIFT_DURATION_SECONDS - this.elapsedSec;
    if (remaining <= LAST_ORDER_REMAINING_SECONDS) return;

    const activeGuests = this.customers.filter((c) => c.state !== 'leaving').length;
    const freeTables = this.tables.filter((t) => t.occupantUid === null && !t.dirty);

    if (activeGuests >= this.difficulty.maxConcurrentGuests || freeTables.length === 0) {
      this.wasAtCapacity = true;
      return;
    }

    if (this.wasAtCapacity) {
      this.wasAtCapacity = false;
      this.spawnTimer = Math.max(this.spawnTimer, 6.5 + Math.random() * 4);
    }

    if (activeGuests === 0 && this.metrics.totalGuestsArrived > 0 && this.spawnTimer > 7.5) {
      this.spawnTimer = 6.0;
    }

    this.spawnTimer -= dt;
    if (this.spawnTimer > 0) return;

    const chosenTableRt = freeTables[Math.floor(Math.random() * freeTables.length)];
    const tableDef = TABLES.find((t) => t.id === chosenTableRt.tableId)!;

    const presentIds = new Set(this.customers.map((c) => c.catId));
    const playerCatIds = new Set(this.players.filter((p) => p.active).map((p) => p.catId));
    const freshCats = CUSTOMER_CATS.filter((c) => !presentIds.has(c.id));
    // Lower lookalike chance softly when non-player customer cats are available (still allows occasional lookalikes!)
    const freshDistinct = freshCats.filter((c) => !playerCatIds.has(c.id));
    const pool =
      freshDistinct.length > 0 && Math.random() < 0.85
        ? freshDistinct
        : freshCats.length > 0
          ? freshCats
          : CUSTOMER_CATS;
    const cat = pool[Math.floor(Math.random() * pool.length)];

    const seatIndex =
      Math.random() < 0.65
        ? tableDef.primarySeatIndex
        : Math.floor(Math.random() * tableDef.seats.length);

    const approachPath = findBestPathToAny(
      this.map.solid,
      ENTRANCE_SPAWN,
      tableDef.interactTiles
    );

    const regProfile = rollCustomerRegisterProfile(cat.id);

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
      cafeOrder: null,
      cafeBonusYen: 0,
      path: approachPath,
      stateTimer: 0,
      idleTimer: 0,
      animTime: Math.random() * 6,
      bubbleText: 'こんにちはにゃ♪',
      bubbleTimer: 2.2,
      carryKind: 'none',
      hadAnyDistraction: false,
      selfCleanupSinkId: null,
      selfCleanupWaitTimer: 0,
      isLocalResident: regProfile.isLocal,
      registerLineId: regProfile.id,
      registerArrivedAt: 0,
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
    this.emitSound('doorbell');

    const minI = this.difficulty.spawnIntervalMin;
    const maxI = this.difficulty.spawnIntervalMax;
    this.spawnTimer = minI + Math.random() * (maxI - minI);
  }

  private updateSinglePlayer(p: PlayerEntity, dt: number): void {
    let kx = 0;
    let ky = 0;

    if (p.slot === 1) {
      if (this.keysHeld.has('KeyW') || this.keysHeld.has('ArrowUp')) ky -= 1;
      if (this.keysHeld.has('KeyS') || this.keysHeld.has('ArrowDown')) ky += 1;
      if (this.keysHeld.has('KeyA') || this.keysHeld.has('ArrowLeft')) kx -= 1;
      if (this.keysHeld.has('KeyD') || this.keysHeld.has('ArrowRight')) kx += 1;
      if (kx === 0 && ky === 0 && (Math.abs(this.analogX) > 0.12 || Math.abs(this.analogY) > 0.12)) {
        kx = this.analogX;
        ky = this.analogY;
      }
    } else {
      if (Math.abs(p.inputX) > 0.12 || Math.abs(p.inputY) > 0.12) {
        kx = p.inputX;
        ky = p.inputY;
      }
    }

    if (kx !== 0 || ky !== 0) {
      p.path = [];
      p.pendingInteractTarget = null;
      if (p.busyAction) {
        p.busyAction = null;
      }
    }

    // Hangout seated handling: stick/WASD stands up smoothly (unless actively playing Babanuki)
    if (this.mode === 'hangout' && p.seated) {
      const inBabanuki = this.babanuki.isActive() && this.babanuki.hasSlot(p.slot);
      if (!inBabanuki && (Math.abs(kx) > 0.22 || Math.abs(ky) > 0.22)) {
        this.standUpPlayer(p, false);
      } else {
        p.isMoving = false;
        p.animTime += dt * 2.8;
        return;
      }
    }

    if (p.busyAction) {
      p.isMoving = false;
      p.animTime += dt * 4;
      p.busyAction.progress += dt / p.busyAction.duration;
      if (p.busyAction.kind === 'dressing' && Math.random() < dt * 7) {
        this.emitSound('dressing');
      } else if (p.busyAction.kind === 'washing' && Math.random() < dt * 5) {
        this.emitSound('wash');
      }
      if (p.busyAction.progress >= 1) {
        const done = p.busyAction;
        p.busyAction = null;
        this.completeBusyAction(p, done);
      }
      return;
    }

    const moveSpeed = 5.6;

    if (kx !== 0 || ky !== 0) {
      const len = Math.hypot(kx, ky);
      const mag = Math.min(1, len);
      const dx = (kx / len) * moveSpeed * mag * dt;
      const dy = (ky / len) * moveSpeed * mag * dt;
      this.movePlayerWithCollision(p, dx, dy);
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
        if (this.mode === 'hangout') {
          this.executeHangoutInteraction(p, target);
        } else {
          this.executeInteraction(p, target);
        }
      }
    } else {
      p.isMoving = false;
    }

    if (p.isMoving) {
      p.animTime += dt * 10;
      p.footstepAccum += dt;
      if (p.footstepAccum >= 0.28) {
        p.footstepAccum = 0;
        if (p.slot === 1) this.sound.play('footstep');
      }
    } else {
      p.animTime += dt * 2.2;
      p.footstepAccum = 0.2;
    }
  }

  private movePlayerWithCollision(p: PlayerEntity, dx: number, dy: number): void {
    const radius = 0.34;
    const canStandAt = (nx: number, ny: number): boolean => {
      const cx = nx + 0.5;
      const cy = ny + 0.5;
      const pts = [
        [cx - radius, cy - radius],
        [cx + radius, cy - radius],
        [cx - radius, cy + radius],
        [cx + radius, cy + radius],
      ];
      for (const [px, py] of pts) {
        if (!isWalkableTile(this.map.solid, Math.floor(px), Math.floor(py))) return false;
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

  private completeBusyAction(
    p: PlayerEntity,
    action: NonNullable<PlayerEntity['busyAction']>
  ): void {
    if (action.kind === 'pouring_tea') {
      p.carry = { kind: 'tea' };
      this.spawnEffect(p.x + 0.5, p.y, '🍵 お茶OK!', '#6f9c58');
    } else if (action.kind === 'brewing_coffee') {
      if (p.carry.kind === 'cake') {
        p.carry = { kind: 'cafe_set' };
        this.emitSound('get');
        this.spawnEffect(p.x + 0.5, p.y, '☕🍰 カフェセット完成!', '#7a4822');
      } else if (p.carry.kind === 'pudding') {
        p.carry = {
          kind: 'cafe_pudding_set',
          recipeId: p.carry.recipeId,
          name: p.carry.name,
        };
        this.emitSound('get');
        this.spawnEffect(p.x + 0.5, p.y, '☕🍮 プリンセット完成!', '#7a4822');
      } else {
        p.carry = { kind: 'coffee' };
        this.emitSound('get');
        this.spawnEffect(p.x + 0.5, p.y, '☕ 淹れたてコーヒー!', '#6b3e1f');
      }
      if (this.mode === 'hangout') {
        this.setPlayerSpeech(p, 'いい香り〜☕', 2.4);
      }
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
        this.recordContribution(p.slot, 'prepSteps', 1);
        this.emitSound('serve');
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
        this.recordContribution(p.slot, 'cleanupSteps', 1);
        this.emitSound('cupboardStore');
        this.spawnEffect(action.x, action.y, '🫧 ピカピカ！戸棚へ', '#3b95c2');
      }
    }
  }

  private executeInteraction(p: PlayerEntity, target: PendingTarget): void {
    if (target.kind === 'chef') {
      this.interactWithChef(p);
      return;
    }
    if (target.kind === 'table') {
      this.interactWithTable(p, target.tableId);
      return;
    }
    if (target.kind !== 'station') return;

    const st = STATIONS.find((s) => s.id === target.stationId);
    if (!st) return;

    switch (st.type) {
      case 'tea_station': {
        if (p.carry.kind === 'tea') {
          p.carry = { kind: 'empty' };
          this.emitSound('trayPlace');
          this.spawnEffect(st.x + st.w / 2, st.y, '🍵 湯呑みを戻したよ', '#7b6b58');
        } else if (p.carry.kind === 'empty') {
          this.emitSound('teaPour');
          p.busyAction = {
            kind: 'pouring_tea',
            targetId: st.id,
            progress: 0,
            duration: 0.35,
            x: st.x + st.w / 2,
            y: st.y,
          };
        } else {
          this.emitSound('errorSoft');
          this.spawnEffect(p.x + 0.5, p.y - 0.3, '先に持ち物を置こうにゃ', '#b4654a');
        }
        break;
      }

      case 'fridge': {
        if (st.fridgeKind === 'event_cake') {
          this.interactWithRightFridge(p, st);
          break;
        }
        if (p.carry.kind === 'side') {
          p.carry = { kind: 'empty' };
          this.emitSound('fridgeOpen');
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
          this.emitSound('fridgeOpen');
          this.spawnEffect(
            st.x + 1,
            st.y,
            pickedSide === 'salad' ? `🥗 ${label}` : `🥢 ${label}`,
            pickedSide === 'salad' ? '#5e994c' : '#9c6c40'
          );
        } else {
          this.emitSound('errorSoft');
          this.spawnEffect(p.x + 0.5, p.y - 0.3, 'てぶらで冷蔵庫を開けようにゃ', '#b4654a');
        }
        break;
      }

      case 'coffee_station': {
        if (p.carry.kind === 'coffee') {
          p.carry = { kind: 'empty' };
          this.emitSound('trayPlace');
          this.spawnEffect(st.x + 0.5, st.y + 0.5, '☕ コーヒーを戻したよ', '#7b5b42');
        } else if (p.carry.kind === 'empty' || p.carry.kind === 'cake' || p.carry.kind === 'pudding') {
          this.emitSound('teaPour');
          p.busyAction = {
            kind: 'brewing_coffee',
            targetId: st.id,
            progress: 0,
            duration: 1.9,
            x: st.x + 0.5,
            y: st.y + 0.8,
          };
        } else {
          this.emitSound('errorSoft');
          this.spawnEffect(p.x + 0.5, p.y - 0.3, 'てぶら・ケーキ・プリンでドリップしてね☕', '#b4654a');
        }
        break;
      }

      case 'soup_station': {
        const sx = st.x + st.w / 2;
        const sy = st.y + st.h / 2;
        if (p.carry.kind === 'soup') {
          p.carry = { kind: 'empty' };
          this.emitSound('soupLadle');
          this.spawnEffect(sx, sy, 'スープを戻したよ', '#8a6c4e');
        } else if (p.carry.kind === 'empty') {
          this.emitSound('soupLadle');
          p.busyAction = {
            kind: 'ladling_soup',
            targetId: st.id,
            progress: 0,
            duration: 0.4,
            x: sx,
            y: sy,
          };
        } else {
          this.emitSound('errorSoft');
          this.spawnEffect(p.x + 0.5, p.y - 0.3, 'てぶらでスープをよそおうにゃ', '#b4654a');
        }
        break;
      }

      case 'prep_counter': {
        this.interactWithPrepCounter(p, st, target.slotId);
        break;
      }

      case 'sink': {
        if (p.carry.kind === 'dirty_dishes') {
          this.emitSound('wash');
          p.busyAction = {
            kind: 'washing',
            targetId: st.id,
            progress: 0,
            duration: 1.25,
            x: st.x + 0.5,
            y: st.y + 0.5,
          };
        } else {
          this.emitSound('errorSoft');
          this.spawnEffect(st.x + 0.5, st.y, '下げた食器をここで洗うよ🫧', '#4e8ea8');
        }
        break;
      }

      case 'dish_cupboard': {
        if (p.carry.kind === 'clean_dishes') {
          const cleanDuration = Math.max(0.5, this.elapsedSec - p.carry.dirtySince);
          this.metrics.cleanupTimes.push(cleanDuration);
          this.metrics.cleanupCyclesCompleted++;
          this.recordContribution(p.slot, 'cleanupSteps', 1);
          p.carry = { kind: 'empty' };
          this.emitSound('cupboardStore');
          this.spawnEffect(st.x + 0.5, st.y + 1, '✨ 食器を収納！', '#4f9468');
        } else if (p.carry.kind === 'dirty_dishes') {
          this.emitSound('errorSoft');
          this.spawnEffect(st.x + 0.5, st.y + 1, '先に洗い場で洗おうにゃ🫧', '#4e8ea8');
        } else {
          this.spawnEffect(st.x + 0.5, st.y + 1, '洗った食器を戻す戸棚だよ', '#7b6b58');
        }
        break;
      }

      case 'register': {
        this.interactWithRegister(p);
        break;
      }
    }
  }

  private getRegisterWaitingCustomers(): CustomerEntity[] {
    return this.customers
      .filter(
        (c) =>
          c.state === 'waiting_register' ||
          c.state === 'register_sleeping' ||
          c.state === 'register_browsing'
      )
      .sort((a, b) => a.registerArrivedAt - b.registerArrivedAt);
  }

  private interactWithRegister(p: PlayerEntity): void {
    if (!this.isPlayerRegisterActive()) {
      this.spawnEffect(15.5, 20.0, '料理長が自動会計するよ〜', '#7b6b58');
      return;
    }

    if (this.activeRegisterSession) {
      if (this.activeRegisterSession.operatorSlot === p.slot) return;
      this.emitSound('errorSoft');
      this.spawnEffect(
        15.5,
        20.0,
        `${this.activeRegisterSession.operatorSlot}P がレジ対応中にゃ💰`,
        '#c97b2b'
      );
      return;
    }

    const waiting = this.getRegisterWaitingCustomers();
    const nextCust = waiting[0];
    if (!nextCust) {
      this.spawnEffect(15.5, 20.0, 'レジ待ちのお客さんはいないよ〜', '#7b6b58');
      return;
    }

    // If the front cat was sleeping or browsing the jam shelf, wake them cheerfully and open checkout immediately!
    if (nextCust.state === 'register_sleeping' || nextCust.state === 'register_browsing') {
      this.metrics.wakeCount++;
      this.recordContribution(p.slot, 'wakes', 1);
      this.emitSound('catWake');
      this.spawnEffect(nextCust.x + 0.5, nextCust.y - 0.35, 'はっ！お会計おねがいします！', '#d4822a');
    } else {
      this.emitSound('orderPop');
    }

    const entry = getRegisterDialogueById(nextCust.registerLineId);
    const profile = getCatById(nextCust.catId);
    nextCust.state = 'paying';
    nextCust.idleTimer = 0;
    nextCust.facing = 1;
    nextCust.bubbleText = `${entry.hintIcon} ${entry.line}`;
    nextCust.bubbleTimer = 999;

    this.activeRegisterSession = {
      operatorSlot: p.slot,
      customerUid: nextCust.uid,
      catId: nextCust.catId,
      catName: profile.name,
      isLocalResident: nextCust.isLocalResident,
      hintIcon: entry.hintIcon,
      dialogueLine: entry.line,
      correctionMessage: null,
      wrongAttempts: 0,
      queueCount: waiting.length,
    };
  }

  public submitRegisterPrice(slot: PlayerSlot, amount: 500 | 800): void {
    const session = this.activeRegisterSession;
    if (!session || session.operatorSlot !== slot) return;

    const cust = this.customers.find((c) => c.uid === session.customerUid);
    if (!cust || cust.state !== 'paying') {
      this.activeRegisterSession = null;
      return;
    }

    const expected = cust.isLocalResident ? LOCAL_PRICE_YEN : TOURIST_PRICE_YEN;
    const entry = getRegisterDialogueById(cust.registerLineId);

    if (amount === expected) {
      const bonus = cust.cafeBonusYen || 0;
      this.metrics.checkoutsCompleted++;
      this.metrics.playerCheckoutsCompleted++;
      this.metrics.totalSalesYen += amount + bonus;
      this.recordContribution(slot, 'registerCheckouts', 1);
      if (session.wrongAttempts === 0) {
        this.metrics.registerPerfectCount++;
      }

      this.emitSound('registerBell');
      this.emitSound('get');
      this.spawnEffect(
        15.5,
        20.1,
        bonus > 0 ? `💰 ${amount}円＋カフェ${bonus}円 ありがとう！` : `💰 ${amount}円 ありがとうにゃ！`,
        '#d9982b'
      );

      cust.state = 'leaving';
      cust.registerQueueSlot = -1;
      cust.bubbleText = 'ありがとうにゃ！また来るよ〜♪';
      cust.bubbleTimer = 2.8;
      cust.path = findPath(this.map.solid, cust, ENTRANCE_EXIT);
      this.activeRegisterSession = null;

      // Slide the next waiting customer smoothly up to the front register window slot!
      const remainingWaiting = this.getRegisterWaitingCustomers();
      const nextFront = remainingWaiting[0];
      if (nextFront && nextFront.registerQueueSlot !== 0) {
        const slot0Occupied = this.customers.some(
          (other) => other.uid !== nextFront.uid && other.registerQueueSlot === 0
        );
        if (!slot0Occupied) {
          nextFront.registerQueueSlot = 0;
          nextFront.path = findPath(this.map.solid, nextFront, REGISTER_QUEUE_POSITIONS[0]);
        }
      }
    } else {
      // Non-angry gentle correction! Player can immediately press the right price button.
      this.metrics.registerMistakes++;
      session.wrongAttempts++;
      session.correctionMessage = entry.wrongPriceLine;
      cust.bubbleText = entry.wrongPriceLine;
      cust.bubbleTimer = 999;
      this.emitSound('errorSoft');
      this.spawnEffect(15.5, 20.1, 'あれれ？金額ちがうかも🐾', '#c96b4b');
    }
  }

  public closeRegisterSession(slot: PlayerSlot): void {
    const session = this.activeRegisterSession;
    if (!session || session.operatorSlot !== slot) return;

    const cust = this.customers.find((c) => c.uid === session.customerUid);
    if (cust && cust.state === 'paying') {
      cust.state = 'waiting_register';
      cust.idleTimer = 0;
      const entry = getRegisterDialogueById(cust.registerLineId);
      cust.bubbleText = `${entry.hintIcon} ${entry.line}`;
      cust.bubbleTimer = 999;
    }
    this.activeRegisterSession = null;
  }

  private updateRegisterSession(): void {
    const session = this.activeRegisterSession;
    if (!session) return;

    const op = this.getPlayerBySlot(session.operatorSlot);
    const cust = this.customers.find((c) => c.uid === session.customerUid);
    if (!op || !cust || cust.state !== 'paying' || !this.isPlayerRegisterActive()) {
      this.closeRegisterSession(session.operatorSlot);
      return;
    }

    // Auto-close cleanly if the operating player walks away from the register counter
    const distToReg = Math.min(
      ...[{ x: 14, y: 19 }, { x: 15, y: 19 }, { x: 16, y: 19 }, { x: 17, y: 19 }].map((pt) =>
        Math.hypot(op.x - pt.x, op.y - pt.y)
      )
    );
    if (distToReg > 2.3) {
      this.closeRegisterSession(session.operatorSlot);
      return;
    }

    session.queueCount = this.getRegisterWaitingCustomers().length + 1;
  }

  private interactWithRightFridge(p: PlayerEntity, st: StationDef): void {
    // Putting event dish, cake, or pudding back cleanly
    if (p.carry.kind === 'event_dish' || p.carry.kind === 'cake' || p.carry.kind === 'pudding') {
      p.carry = { kind: 'empty' };
      this.emitSound('fridgeOpen');
      this.spawnEffect(st.x + 1, st.y, '冷蔵庫へ戻したよ❄️', '#5c8aa6');
      return;
    }

    const ev = this.activeSeasonalEvent;
    const stock = this.puddingStock;
    const hasEventOrder = this.customers.some(
      (c) => c.menuChoice === 'EVENT' && c.state === 'waiting_food'
    );
    const hasCakeOrder = this.customers.some(
      (c) => c.state === 'waiting_cafe' && c.cafeOrder?.needsCake && !c.cafeOrder.cakeServed
    );
    const hasPuddingOrder = Boolean(
      stock &&
        this.customers.some(
          (c) => c.state === 'waiting_cafe' && c.cafeOrder?.needsPudding && !c.cafeOrder.puddingServed
        )
    );

    // Smart combo: holding coffee -> combine directly or open picker if both cake & pudding are ordered!
    if (p.carry.kind === 'coffee') {
      if (stock && hasPuddingOrder && hasCakeOrder) {
        this.fridgeRightPrompt = {
          slot: p.slot,
          eventMenu: null,
          hasCake: true,
          puddingStock: stock,
        };
        this.emitSound('fridgeOpen');
        return;
      }
      if (stock && hasPuddingOrder && !hasCakeOrder) {
        p.carry = { kind: 'cafe_pudding_set', recipeId: stock.recipeId, name: stock.name };
        this.emitSound('fridgeOpen');
        this.emitSound('get');
        this.spawnEffect(st.x + 1, st.y, '☕🍮 コーヒー＆手作りプリン!', '#c47b28');
        return;
      }
      p.carry = { kind: 'cafe_set' };
      this.emitSound('fridgeOpen');
      this.emitSound('get');
      this.spawnEffect(st.x + 1, st.y, '☕🍰 コーヒー＆ケーキセット!', '#c45b78');
      return;
    }

    if (p.carry.kind !== 'empty') {
      this.emitSound('errorSoft');
      this.spawnEffect(p.x + 0.5, p.y - 0.3, 'てぶらかコーヒーを持って開けようにゃ❄️', '#b4654a');
      return;
    }

    const activeNeedCount =
      (ev && hasEventOrder ? 1 : 0) + (hasCakeOrder ? 1 : 0) + (hasPuddingOrder ? 1 : 0);

    // Multiple choices active (or handmade pudding stocked alongside cake/event when idle) -> compact picker!
    if (activeNeedCount >= 2 || (activeNeedCount === 0 && stock !== null)) {
      this.fridgeRightPrompt = {
        slot: p.slot,
        eventMenu: ev,
        hasCake: true,
        puddingStock: stock,
      };
      this.emitSound('fridgeOpen');
      return;
    }

    if (stock && hasPuddingOrder) {
      p.carry = { kind: 'pudding', recipeId: stock.recipeId, name: stock.name };
      this.emitSound('fridgeOpen');
      this.emitSound('get');
      this.spawnEffect(st.x + 1, st.y, `🍮 ${stock.name}!`, '#c47b28');
      return;
    }

    if (ev && (hasEventOrder || !hasCakeOrder)) {
      p.carry = {
        kind: 'event_dish',
        eventId: ev.id,
        icon: ev.icon,
        label: ev.shortName,
        color: ev.color,
      };
      this.emitSound('fridgeOpen');
      this.emitSound('get');
      this.spawnEffect(st.x + 1, st.y, `${ev.icon} ${ev.shortName}OK!`, '#c46b28');
      return;
    }

    p.carry = { kind: 'cake' };
    this.emitSound('fridgeOpen');
    this.emitSound('get');
    this.spawnEffect(st.x + 1, st.y, '🍰 手作りケーキOK!', '#c45b78');
  }

  public resolveFridgeRightPick(slot: PlayerSlot, pick: 'event' | 'cake' | 'pudding' | 'cancel'): void {
    const prompt = this.fridgeRightPrompt;
    if (!prompt || prompt.slot !== slot) return;
    this.fridgeRightPrompt = null;
    if (pick === 'cancel') return;

    const p = this.getPlayerBySlot(slot);
    if (!p || (p.carry.kind !== 'empty' && p.carry.kind !== 'coffee')) return;

    if (pick === 'event' && prompt.eventMenu && p.carry.kind === 'empty') {
      const ev = prompt.eventMenu;
      p.carry = {
        kind: 'event_dish',
        eventId: ev.id,
        icon: ev.icon,
        label: ev.shortName,
        color: ev.color,
      };
      this.emitSound('get');
      this.spawnEffect(p.x + 0.5, p.y - 0.3, `${ev.icon} ${ev.shortName}OK!`, '#c46b28');
    } else if (pick === 'pudding' && prompt.puddingStock) {
      const st = prompt.puddingStock;
      if (p.carry.kind === 'coffee') {
        p.carry = { kind: 'cafe_pudding_set', recipeId: st.recipeId, name: st.name };
        this.emitSound('get');
        this.spawnEffect(p.x + 0.5, p.y - 0.3, '☕🍮 コーヒー＆手作りプリン!', '#c47b28');
      } else {
        p.carry = { kind: 'pudding', recipeId: st.recipeId, name: st.name };
        this.emitSound('get');
        this.spawnEffect(p.x + 0.5, p.y - 0.3, `🍮 ${st.name}OK!`, '#c47b28');
      }
    } else if (pick === 'cake') {
      if (p.carry.kind === 'coffee') {
        p.carry = { kind: 'cafe_set' };
        this.emitSound('get');
        this.spawnEffect(p.x + 0.5, p.y - 0.3, '☕🍰 カフェセットOK!', '#c45b78');
      } else {
        p.carry = { kind: 'cake' };
        this.emitSound('get');
        this.spawnEffect(p.x + 0.5, p.y - 0.3, '🍰 手作りケーキOK!', '#c45b78');
      }
    }
  }

  private updateFridgeRightPrompt(): void {
    if (!this.fridgeRightPrompt) return;
    const op = this.getPlayerBySlot(this.fridgeRightPrompt.slot);
    if (!op || (op.carry.kind !== 'empty' && op.carry.kind !== 'coffee')) {
      this.fridgeRightPrompt = null;
      return;
    }
    const d = Math.min(Math.hypot(op.x - 19, op.y - 6), Math.hypot(op.x - 20, op.y - 6));
    if (d > 2.4) {
      this.fridgeRightPrompt = null;
    }
  }

  private decideFridgeSide(st: StationDef): SideType {
    if (st.fridgeKind === 'salad') return 'salad';
    if (st.fridgeKind === 'kobachi') return 'kobachi';

    const needingSideTray = this.trays.find((t) => t.sideState === 'none');
    if (needingSideTray) return needingSideTray.requiredSide;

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

  private interactWithChef(p: PlayerEntity): void {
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
    this.recordContribution(p.slot, 'prepSteps', count);
    this.emitSound('get');
    this.chef.bubbleText = count > 1 ? `${count}品あいよっ！任せてにゃ！` : 'あいよっ！すぐ焼くにゃ！';
    this.chef.bubbleTimer = 2.6;
    this.spawnEffect(this.chef.x + 0.5, this.chef.y - 0.2, `📝 注文${count}件伝達！`, '#c96f32');
  }

  private interactWithTable(p: PlayerEntity, tableId: number): void {
    const tblRt = this.tables.find((t) => t.tableId === tableId);
    const tblDef = TABLES.find((t) => t.id === tableId);
    if (!tblRt || !tblDef) return;

    const cust = this.getTableCustomer(tableId);

    // 1. Wake up sleeping or playing cat
    if (cust && (cust.state === 'sleeping' || cust.state === 'playing')) {
      cust.state = 'waking_up';
      cust.stateTimer = 0.45;
      cust.idleTimer = 0;
      cust.bubbleText = 'はっ！';
      cust.bubbleTimer = 1.0;
      this.metrics.wakeCount++;
      this.recordContribution(p.slot, 'wakes', 1);
      this.emitSound('catWake');
      this.spawnEffect(cust.x + 0.5, cust.y - 0.3, 'はっ！🐱', '#d4822a');
      return;
    }

    // 2. Serve tea
    if (cust && cust.state === 'waiting_tea') {
      if (p.carry.kind === 'tea') {
        p.carry = { kind: 'empty' };
        tblRt.hasTeaCup = true;
        cust.teaServedAt = this.elapsedSec;
        this.metrics.teaTimes.push(Math.max(0.5, this.elapsedSec - cust.seatedAt));
        this.recordContribution(p.slot, 'teaServed', 1);
        cust.state = 'deciding';
        cust.stateTimer = 0.85;
        cust.idleTimer = 0;
        cust.bubbleText = 'お茶ありがとう♪';
        cust.bubbleTimer = 1.4;
        this.emitSound('get');
        this.spawnEffect(tblDef.x + tblDef.w / 2, tblDef.y, '🍵 お茶提供！', '#5d9149');
        return;
      } else {
        this.emitSound('errorSoft');
        this.spawnEffect(tblDef.x + tblDef.w / 2, tblDef.y, '本棚でお茶を注いできてね🍵', '#6a8c4e');
        return;
      }
    }

    // 3. Take order
    if (cust && cust.state === 'waiting_order' && cust.menuChoice) {
      cust.orderTakenAt = this.elapsedSec;
      cust.state = 'waiting_food';
      cust.idleTimer = 0;
      cust.hadDistractionThisWait = false;

      if (cust.menuChoice === 'EVENT' && this.activeSeasonalEvent) {
        const ev = this.activeSeasonalEvent;
        cust.bubbleText = `${ev.icon} ${ev.name}楽しみだにゃ♪`;
        cust.bubbleTimer = 2.4;
        this.metrics.orderRelayTimes.push(Math.max(0.5, this.elapsedSec - (cust.orderReadyAt || this.elapsedSec)));
        this.recordContribution(p.slot, 'prepSteps', 1);
        this.emitSound('get');
        this.spawnEffect(
          tblDef.x + tblDef.w / 2,
          tblDef.y,
          `${ev.icon} ${tblDef.badge}${ev.shortName}（右冷蔵庫へ！）`,
          '#c95c2b'
        );
        return;
      }

      cust.bubbleText = `${cust.menuChoice}ランチお願いにゃ♪`;
      cust.bubbleTimer = 2.0;
      p.memos.push({
        tableId: tblDef.id,
        menuChoice: cust.menuChoice,
        takenAt: this.elapsedSec,
        readyToOrderAt: cust.orderReadyAt || this.elapsedSec,
      });
      this.emitSound('get');
      this.spawnEffect(
        tblDef.x + tblDef.w / 2,
        tblDef.y,
        `📝 ${tblDef.badge}${cust.menuChoice} 注文メモ！`,
        '#c46e2b'
      );
      return;
    }

    // 4. Deliver ready meal tray OR seasonal event dish!
    if (cust && cust.state === 'waiting_food') {
      if (cust.menuChoice === 'EVENT') {
        if (p.carry.kind === 'event_dish') {
          const evIcon = p.carry.icon;
          const evColor = p.carry.color;
          p.carry = { kind: 'empty' };
          tblRt.hasServedMeal = true;
          tblRt.hasEventDish = true;
          tblRt.eventDishColor = evColor;
          tblRt.servedMenuChoice = 'EVENT';
          cust.foodServedAt = this.elapsedSec;
          const serveDur = Math.max(1, this.elapsedSec - (cust.orderTakenAt || cust.seatedAt));
          this.metrics.serveTimes.push(serveDur);
          this.metrics.mealsServed++;
          this.recordContribution(p.slot, 'mealsServed', 1);
          cust.state = 'eating';
          cust.stateTimer =
            this.difficulty.eatDurationMin +
            Math.random() * (this.difficulty.eatDurationMax - this.difficulty.eatDurationMin);
          cust.idleTimer = 0;
          cust.bubbleText = `${evIcon} 季節限定おいしそうにゃ〜✨`;
          cust.bubbleTimer = 3.2;
          this.emitSound('serve');
          this.emitSound('get');
          this.spawnEffect(tblDef.x + tblDef.w / 2, tblDef.y, `${evIcon} 季節メニュー提供✨`, '#d46b2a');
          return;
        }
        this.emitSound('errorSoft');
        this.spawnEffect(tblDef.x + tblDef.w / 2, tblDef.y, '一番右の冷蔵庫から季節メニューを取ってね❄️', '#b85c44');
        return;
      }

      if (p.carry.kind === 'tray_ready') {
        if (p.carry.tableId === tableId) {
          const servedChoice = p.carry.menuChoice;
          p.carry = { kind: 'empty' };
          tblRt.hasServedMeal = true;
          tblRt.hasEventDish = false;
          tblRt.servedMenuChoice = servedChoice;
          cust.foodServedAt = this.elapsedSec;
          const serveDur = Math.max(1, this.elapsedSec - (cust.orderTakenAt || cust.seatedAt));
          this.metrics.serveTimes.push(serveDur);
          this.metrics.mealsServed++;
          this.recordContribution(p.slot, 'mealsServed', 1);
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
          this.emitSound('serve');
          this.spawnEffect(tblDef.x + tblDef.w / 2, tblDef.y, '🍽️ 配膳完了✨', '#d4822a');
          return;
        } else {
          const carryTableId = p.carry.tableId;
          const rightBadge = TABLES.find((t) => t.id === carryTableId)?.badge ?? '';
          this.emitSound('errorSoft');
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

    // 4b. Deliver Post-Meal Cafe items (Coffee / Cake / Handmade Pudding / Combo Sets!)
    if (cust && cust.state === 'waiting_cafe' && cust.cafeOrder) {
      const ord = cust.cafeOrder;
      let servedSomething = false;
      let servedPuddingId: PuddingRecipeId | null = null;

      if (p.carry.kind === 'cafe_set') {
        if (!ord.coffeeServed) {
          ord.coffeeServed = true;
          tblRt.hasCafeCoffee = true;
          servedSomething = true;
        }
        if (ord.needsCake && !ord.cakeServed) {
          ord.cakeServed = true;
          tblRt.hasCafeCake = true;
          servedSomething = true;
          p.carry = { kind: 'empty' };
        } else if (servedSomething) {
          p.carry = { kind: 'cake' };
        }
      } else if (p.carry.kind === 'cafe_pudding_set') {
        const pRecipeId = p.carry.recipeId;
        const pName = p.carry.name;
        if (!ord.coffeeServed) {
          ord.coffeeServed = true;
          tblRt.hasCafeCoffee = true;
          servedSomething = true;
        }
        if (ord.needsPudding && !ord.puddingServed) {
          ord.puddingServed = true;
          tblRt.hasCafePudding = true;
          tblRt.cafePuddingRecipeId = pRecipeId;
          servedPuddingId = pRecipeId;
          servedSomething = true;
          p.carry = { kind: 'empty' };
        } else if (servedSomething) {
          p.carry = { kind: 'pudding', recipeId: pRecipeId, name: pName };
        }
      } else if (p.carry.kind === 'coffee' && !ord.coffeeServed) {
        ord.coffeeServed = true;
        tblRt.hasCafeCoffee = true;
        p.carry = { kind: 'empty' };
        servedSomething = true;
      } else if (p.carry.kind === 'cake' && ord.needsCake && !ord.cakeServed) {
        ord.cakeServed = true;
        tblRt.hasCafeCake = true;
        p.carry = { kind: 'empty' };
        servedSomething = true;
      } else if (p.carry.kind === 'pudding' && ord.needsPudding && !ord.puddingServed) {
        ord.puddingServed = true;
        tblRt.hasCafePudding = true;
        tblRt.cafePuddingRecipeId = p.carry.recipeId;
        servedPuddingId = p.carry.recipeId;
        p.carry = { kind: 'empty' };
        servedSomething = true;
      }

      if (servedSomething) {
        cust.idleTimer = 0;
        this.emitSound('get');
        const allCafeDone =
          ord.coffeeServed &&
          (!ord.needsCake || ord.cakeServed) &&
          (!ord.needsPudding || Boolean(ord.puddingServed));
        if (allCafeDone) {
          cust.cafeBonusYen = ord.bonusYen;
          cust.state = 'cafe_enjoying';
          cust.stateTimer = 6.0;
          const pudId = servedPuddingId ?? tblRt.cafePuddingRecipeId;
          if (ord.needsPudding && pudId) {
            cust.bubbleText = getPuddingRecipeById(pudId).customerServeBubble;
          } else {
            cust.bubbleText = ord.needsCake
              ? '☕🍰 食後の幸せタイムにゃ〜♪'
              : '☕ いい香り〜ほっとするにゃ♪';
          }
          cust.bubbleTimer = 4.4;
          this.metrics.mealsServed++;
          this.recordContribution(p.slot, 'mealsServed', 1);
          this.emitSound('serve');
          this.spawnEffect(
            tblDef.x + tblDef.w / 2,
            tblDef.y,
            ord.needsPudding
              ? '☕🍮 手作りプリン提供✨'
              : ord.needsCake
                ? '☕🍰 カフェセット提供✨'
                : '☕ 食後コーヒー提供✨',
            '#8c5024'
          );
        } else {
          const remainLabel = !ord.coffeeServed
            ? '☕ あとコーヒーもお願いにゃ♪'
            : ord.needsPudding && !ord.puddingServed
              ? '🍮 あと手作りプリンもお願いにゃ♪'
              : '🍰 あとケーキもお願いにゃ♪';
          cust.bubbleText = remainLabel;
          cust.bubbleTimer = 999;
          this.spawnEffect(tblDef.x + tblDef.w / 2, tblDef.y, 'あと1品お届けしてね♪', '#8c5024');
        }
        return;
      }

      this.emitSound('errorSoft');
      const needHint = !ord.coffeeServed
        ? 'レジ横のコーヒー用具で淹れてきてね☕'
        : ord.needsPudding && !ord.puddingServed
          ? '一番右の冷蔵庫から手作りプリンを取ってね🍮'
          : '一番右の冷蔵庫からケーキを取ってね🍰';
      this.spawnEffect(tblDef.x + tblDef.w / 2, tblDef.y, needHint, '#8c5024');
      return;
    }

    // 5. Clear dirty dishes
    if (tblRt.dirty && tblRt.occupantUid === null) {
      if (p.carry.kind === 'empty') {
        tblRt.dirty = false;
        tblRt.hasTeaCup = false;
        tblRt.hasServedMeal = false;
        tblRt.hasEventDish = false;
        tblRt.hasCafeCoffee = false;
        tblRt.hasCafeCake = false;
        tblRt.hasCafePudding = false;
        tblRt.cafePuddingRecipeId = undefined;
        tblRt.servedMenuChoice = null;
        p.carry = { kind: 'dirty_dishes', tableId, dirtySince: tblRt.dirtySince };
        this.recordContribution(p.slot, 'cleanupSteps', 1);
        this.emitSound('trayPlace');
        this.spawnEffect(tblDef.x + tblDef.w / 2, tblDef.y, '🍽️ 食器を下げたよ', '#5c7c99');
      } else {
        this.emitSound('errorSoft');
        this.spawnEffect(tblDef.x + tblDef.w / 2, tblDef.y, 'てぶらで片付けようにゃ', '#b85c44');
      }
    }
  }

  private interactWithPrepCounter(p: PlayerEntity, st: StationDef, specificSlotId?: number): void {
    const allowedSlots = st.traySlotIds ?? TRAY_SLOTS.map((s) => s.slotId);

    const findRelevantTray = (predicate: (t: KitchenTray) => boolean): KitchenTray | undefined => {
      if (specificSlotId != null) {
        const exact = this.trays.find((t) => t.slotId === specificSlotId && predicate(t));
        if (exact) return exact;
      }
      const onThis = this.trays
        .filter((t) => allowedSlots.includes(t.slotId) && predicate(t))
        .sort((a, b) => this.distToSlot(p, a.slotId) - this.distToSlot(p, b.slotId));
      if (onThis.length > 0) return onThis[0];

      return this.trays
        .filter(predicate)
        .sort((a, b) => this.distToSlot(p, a.slotId) - this.distToSlot(p, b.slotId))[0];
    };

    const pickFreeSlot = (): number | null => {
      const used = new Set(this.trays.map((t) => t.slotId));
      if (specificSlotId != null && !used.has(specificSlotId)) return specificSlotId;
      for (const sid of allowedSlots) {
        if (!used.has(sid)) return sid;
      }
      for (const s of TRAY_SLOTS) {
        if (!used.has(s.slotId)) return s.slotId;
      }
      return null;
    };

    // Case 1: Putting ready tray back down temporarily (another teammate can pick it up!)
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
        this.emitSound('trayPlace');
        this.spawnEffect(p.x + 0.5, p.y - 0.2, 'おぼんを一時置きしたよ', '#7b6b58');
      }
      return;
    }

    // Case 2: Holding Side (salad / kobachi)
    if (p.carry.kind === 'side') {
      const sideKind = p.carry.sideType;
      if (specificSlotId != null) {
        const exact = this.trays.find((t) => t.slotId === specificSlotId);
        if (exact && exact.sideState === 'none' && exact.requiredSide !== sideKind) {
          this.metrics.prepMistakes++;
          this.emitSound('errorSoft');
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
        this.recordContribution(p.slot, 'prepSteps', 1);
        this.emitSound(sideKind === 'kobachi' ? 'get' : 'trayPlace');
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
          this.recordContribution(p.slot, 'prepSteps', 1);
          this.emitSound('trayPlace');
          const slot = TRAY_SLOTS[tray.slotId];
          this.spawnEffect(slot.x + 0.5, slot.y, 'おぼん＆副菜セット！', '#5b944b');
          return;
        }
      }

      const otherTray = this.trays.find((t) => t.sideState === 'none');
      if (otherTray) {
        this.metrics.prepMistakes++;
        this.emitSound('errorSoft');
        const needText = otherTray.requiredSide === 'salad' ? 'サラダ' : '小鉢';
        this.spawnEffect(p.x + 0.5, p.y - 0.3, `いま必要なのは${needText}だよ〜`, '#c26044');
      } else {
        this.emitSound('errorSoft');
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
        this.recordContribution(p.slot, 'prepSteps', 1);
        this.emitSound('get');
        const slot = TRAY_SLOTS[trayNeedingSoup.slotId];
        this.spawnEffect(slot.x + 0.5, slot.y, '🍲 スープ配置OK!', '#d48635');
        this.checkTrayCompleted(trayNeedingSoup);
        return;
      }

      const waitingOrder = this.getOrdersNeedingTray()[0];
      if (waitingOrder) {
        const tray = this.createTrayForOrder(waitingOrder, pickFreeSlot());
        if (tray) {
          tray.hasSoup = true;
          p.carry = { kind: 'empty' };
          this.metrics.prepCorrectSteps++;
          this.metrics.soupsLadled++;
          this.recordContribution(p.slot, 'prepSteps', 1);
          this.emitSound('soupLadle');
          const slot = TRAY_SLOTS[tray.slotId];
          this.spawnEffect(slot.x + 0.5, slot.y, 'おぼん＆スープセット！', '#d48635');
          return;
        }
      }

      this.emitSound('errorSoft');
      this.spawnEffect(p.x + 0.5, p.y - 0.3, 'スープをのせるおぼんがないよ', '#8c7258');
      return;
    }

    // Case 4: Empty-handed
    if (p.carry.kind === 'empty') {
      const readyTray = findRelevantTray((t) => this.isTrayComplete(t));
      if (readyTray) {
        const idx = this.trays.indexOf(readyTray);
        if (idx >= 0) this.trays.splice(idx, 1);
        p.carry = {
          kind: 'tray_ready',
          tableId: readyTray.tableId,
          menuChoice: readyTray.menuChoice,
        };
        this.emitSound('trayPlace');
        const badge = TABLES.find((t) => t.id === readyTray.tableId)?.badge ?? '';
        this.spawnEffect(p.x + 0.5, p.y - 0.3, `🍱 ${badge}番席へ配膳！`, '#d4822a');
        return;
      }

      const saladTray = findRelevantTray((t) => {
        if (t.sideState !== 'salad_undressed') return false;
        // Avoid two players dressing the exact same slot simultaneously
        const someoneDressing = this.players.some(
          (pl) => pl.active && pl.busyAction?.kind === 'dressing' && pl.busyAction.slotId === t.slotId
        );
        return !someoneDressing;
      });
      if (saladTray) {
        const slot = TRAY_SLOTS[saladTray.slotId];
        this.emitSound('dressing');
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

      const nextOrder = this.getOrdersNeedingTray()[0];
      if (nextOrder) {
        const created = this.createTrayForOrder(nextOrder, pickFreeSlot());
        if (created) {
          this.recordContribution(p.slot, 'prepSteps', 1);
          this.emitSound('trayPlace');
          const badge = TABLES.find((t) => t.id === created.tableId)?.badge ?? '';
          const slot = TRAY_SLOTS[created.slotId];
          this.spawnEffect(slot.x + 0.5, slot.y, `🪵 ${badge}${created.menuChoice} おぼんセット！`, '#9e7040');
        }
        return;
      }

      if (p.memos.length > 0) {
        this.spawnEffect(p.x + 0.5, p.y - 0.3, '先に料理長へ注文を伝えようにゃ📝', '#c96f32');
      } else {
        this.spawnEffect(p.x + 0.5, p.y - 0.3, 'おぼんを並べるステンレス調理台だよ', '#7b6b58');
      }
      return;
    }

    this.emitSound('errorSoft');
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

  private distToSlot(p: PlayerEntity, slotId: number): number {
    const s = TRAY_SLOTS[slotId];
    return Math.hypot(p.x - s.x, p.y - s.y);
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
        // 1P / 2P: Chef automatically handles register checkout.
        // 3P Co-op: Chef focuses on cooking while players handle the register!
        if (!this.isPlayerRegisterActive()) {
          const waitingReg = this.customers.find((c) => c.state === 'waiting_register');
          if (waitingReg) {
            chef.activeCustomerUid = waitingReg.uid;
            chef.path = findPath(this.map.solid, chef, CHEF_REGISTER_POS);
            chef.state = 'walking_to_register';
            chef.bubbleText = 'お会計にゃ〜♪';
            chef.bubbleTimer = 1.8;
            break;
          }
        }

        const readyToPlate = this.chefOrders.find(
          (o) =>
            o.status === 'ready_waiting_tray' &&
            this.trays.some((t) => t.tableId === o.tableId && !t.hasMain)
        );
        if (readyToPlate) {
          const tray = this.trays.find((t) => t.tableId === readyToPlate.tableId)!;
          const slot = TRAY_SLOTS[tray.slotId];
          chef.activeOrderId = readyToPlate.orderId;
          chef.path = findBestPathToAny(this.map.solid, chef, [
            { x: 18, y: slot.y },
            ...slot.interactTiles,
          ]);
          chef.state = 'walking_to_tray';
          chef.bubbleText = 'メイン出来たにゃ！';
          chef.bubbleTimer = 1.8;
          break;
        }

        const queued = this.chefOrders.find((o) => o.status === 'queued');
        if (queued) {
          chef.activeOrderId = queued.orderId;
          chef.path = findPath(this.map.solid, chef, CHEF_STOVE_POS);
          chef.state = 'walking_to_stove';
          break;
        }

        if (chef.path.length > 0) {
          stepAlongPath();
        } else if (Math.hypot(chef.x - CHEF_HOME.x, chef.y - CHEF_HOME.y) > 1.2) {
          chef.path = findPath(this.map.solid, chef, CHEF_HOME);
        }
        break;
      }

      case 'walking_to_register': {
        if (this.isPlayerRegisterActive()) {
          chef.activeCustomerUid = null;
          chef.path = [];
          chef.state = 'idle';
          break;
        }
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
            const basePrice = cust.isLocalResident ? LOCAL_PRICE_YEN : TOURIST_PRICE_YEN;
            const bonus = cust.cafeBonusYen || 0;
            const salePrice = basePrice + bonus;
            this.metrics.checkoutsCompleted++;
            this.metrics.totalSalesYen += salePrice;
            this.emitSound('registerBell');
            this.spawnEffect(
              15.5,
              20.5,
              bonus > 0 ? `チーン♪ 会計 ¥${basePrice}+カフェ¥${bonus}` : `チーン♪ 会計完了 ¥${salePrice}`,
              '#d9982b'
            );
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
          this.emitSound('sizzle');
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
              this.emitSound('dishReadyBell');
              const slot = TRAY_SLOTS[tray.slotId];
              const badge = TABLES.find((t) => t.id === tray.tableId)?.badge ?? '';
              this.spawnEffect(slot.x + 0.5, slot.y, `🍳 ${badge}メインON!`, '#d97a2b');
              this.checkTrayCompleted(tray);
            }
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
            const ev = this.activeSeasonalEvent;
            const evChance = this.eventOrdersSpawnedThisShift === 0 ? 0.52 : 0.3;
            if (ev && Math.random() < evChance) {
              c.menuChoice = 'EVENT';
              this.eventOrdersSpawnedThisShift++;
              c.bubbleText = `${ev.icon} ${ev.name}にするにゃ！`;
            } else {
              c.menuChoice = Math.random() < 0.5 ? 'A' : 'B';
              c.bubbleText = `${c.menuChoice}ランチにするにゃ！`;
            }
            c.state = 'waiting_order';
            c.orderReadyAt = this.elapsedSec;
            c.idleTimer = 0;
            c.bubbleTimer = 2.6;
            this.emitSound('catMeow');
          }
          break;
        }

        case 'waiting_tea':
        case 'waiting_order':
        case 'waiting_food':
        case 'waiting_cafe': {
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
              this.emitSound('catSleep');
            } else {
              c.state = 'playing';
              const line =
                profile.playLines[Math.floor(Math.random() * profile.playLines.length)] ??
                '楽しいにゃ〜♪';
              c.bubbleText = line;
              c.bubbleTimer = 999;
              this.metrics.playCount++;
              this.emitSound('catPlay');
            }
            c.hadDistractionThisWait = true;
            c.hadAnyDistraction = true;
          }
          break;
        }

        case 'sleeping':
        case 'playing': {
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
            const tblRt = this.tables.find((t) => t.tableId === c.tableId);
            const remaining = SHIFT_DURATION_SECONDS - this.elapsedSec;
            const cafeChance = this.cafeOrdersSpawnedThisShift === 0 ? 0.42 : 0.27;
            if (remaining > 28 && !c.cafeOrder && Math.random() < cafeChance) {
              this.cafeOrdersSpawnedThisShift++;
              const wantsPudding = Boolean(this.puddingStock) && Math.random() < 0.42;
              const needsCake = !wantsPudding && Math.random() < 0.56;
              c.cafeOrder = {
                needsCoffee: true,
                needsCake,
                needsPudding: wantsPudding,
                coffeeServed: false,
                cakeServed: false,
                puddingServed: false,
                bonusYen: wantsPudding || needsCake ? 450 : 250,
              };
              c.state = 'waiting_cafe';
              c.idleTimer = 0;
              c.bubbleText = wantsPudding
                ? '☕🍮 コーヒーと手作りプリンもお願いにゃ！'
                : needsCake
                  ? '☕🍰 コーヒーとケーキも追加で！'
                  : '☕ 食後のコーヒーくださいにゃ';
              c.bubbleTimer = 999;
              if (tblRt) {
                tblRt.hasServedMeal = false;
                tblRt.hasEventDish = false;
              }
              this.emitSound('catMeow');
              this.spawnEffect(
                c.x + 0.5,
                c.y - 0.3,
                wantsPudding ? '🍮 手作りプリン追加注文！' : '☕ 食後カフェ追加注文！',
                '#7a4822'
              );
              break;
            }
            this.finishCustomerMealOrStartSelfCleanup(c);
          }
          break;
        }

        case 'cafe_enjoying': {
          c.stateTimer -= dt;
          if (c.stateTimer <= 0) {
            this.finishCustomerMealOrStartSelfCleanup(c);
          }
          break;
        }

        case 'self_to_sink': {
          const arrived = stepPath();
          const sinkId = c.selfCleanupSinkId ?? 'sink_west_1';
          const sinkDef = STATIONS.find((s) => s.id === sinkId);
          if (!sinkDef) {
            this.completeSelfCleanupFailSafe(c);
            break;
          }

          if (arrived) {
            const distToSink = Math.min(
              ...sinkDef.interactTiles.map((pt) => Math.hypot(c.x - pt.x, c.y - pt.y))
            );
            const busyHere = this.isWestSinkBusy(sinkId, c.uid);

            if (busyHere || distToSink > 1.35) {
              // Try switching to the other west sink if free & unreserved!
              const otherSinkId: 'sink_west_1' | 'sink_west_2' =
                sinkId === 'sink_west_1' ? 'sink_west_2' : 'sink_west_1';
              const otherReserved = this.customers.some(
                (o) => o.uid !== c.uid && o.selfCleanupSinkId === otherSinkId
              );
              if (!otherReserved && !this.isWestSinkBusy(otherSinkId, c.uid)) {
                const otherDef = STATIONS.find((s) => s.id === otherSinkId);
                if (otherDef) {
                  const switchPath = findBestPathToAny(this.map.solid, c, otherDef.interactTiles);
                  if (switchPath.length > 0) {
                    c.selfCleanupSinkId = otherSinkId;
                    c.path = switchPath;
                    c.selfCleanupWaitTimer = 0;
                    break;
                  }
                }
              }

              // Wait politely (slightly offset into aisle x=15 if overlapping a washing player at x=14)
              if (busyHere && Math.round(c.x) === 14 && isWalkableTile(this.map.solid, 15, Math.round(c.y))) {
                const blockingPlayer = this.players.some(
                  (pl) => pl.active && Math.hypot(pl.x - c.x, pl.y - c.y) < 0.75
                );
                if (blockingPlayer) {
                  c.x = Math.min(15, c.x + dt * 2.6);
                }
              }

              c.selfCleanupWaitTimer += dt;
              if (!c.bubbleText) {
                c.bubbleText = '空くのを待っとくけぇね〜';
                c.bubbleTimer = 1.6;
              }
              if (c.selfCleanupWaitTimer >= LOCAL_SELF_CLEANUP_FAILSAFE_SEC) {
                this.completeSelfCleanupFailSafe(c);
              }
              break;
            }

            // Sink is free -> align neatly to sink edge and begin washing (~2.5s)!
            const nearestTile = sinkDef.interactTiles.reduce((best, pt) =>
              Math.hypot(c.x - pt.x, c.y - pt.y) < Math.hypot(c.x - best.x, c.y - best.y) ? pt : best
            );
            c.x = nearestTile.x;
            c.y = nearestTile.y;
            c.facing = -1;
            c.state = 'self_washing';
            c.stateTimer = LOCAL_SELF_WASH_DURATION_SEC;
            c.selfCleanupWaitTimer = 0;
            c.bubbleText =
              LOCAL_SELF_WASH_LINES[Math.floor(Math.random() * LOCAL_SELF_WASH_LINES.length)];
            c.bubbleTimer = 1.5;
            this.emitSound('wash');
          }
          break;
        }

        case 'self_washing': {
          c.facing = -1;
          c.stateTimer -= dt;
          if (c.stateTimer <= 1.15 && c.bubbleText !== 'きれいになったよ〜✨') {
            c.bubbleText = 'きれいになったよ〜✨';
            c.bubbleTimer = 1.6;
          }
          if (Math.random() < dt * 1.4) {
            this.emitSound('wash');
          }
          if (c.stateTimer <= 0) {
            c.carryKind = 'clean_dishes';
            c.selfCleanupSinkId = null;
            c.selfCleanupWaitTimer = 0;

            const cupboard = STATIONS.find((s) => s.id === 'dish_cupboard');
            if (!cupboard) {
              this.finishSelfCleanupAtCupboard(c);
              break;
            }
            // Prefer cupboard tile farthest from active players/other cleaners to avoid crowding
            const rankedTiles = [...cupboard.interactTiles].sort((a, b) => {
              const scoreTile = (pt: GridPoint) => {
                let penalty = 0;
                for (const pl of this.players) {
                  if (pl.active && Math.hypot(pl.x - pt.x, pl.y - pt.y) < 1.1) penalty += 10;
                }
                for (const other of this.customers) {
                  if (other.uid !== c.uid && other.state === 'self_to_cupboard' && Math.hypot(other.x - pt.x, other.y - pt.y) < 1.1) {
                    penalty += 6;
                  }
                }
                return penalty + Math.hypot(c.x - pt.x, c.y - pt.y);
              };
              return scoreTile(a) - scoreTile(b);
            });
            const cupPath = findPath(this.map.solid, c, rankedTiles[0]);
            if (cupPath.length === 0) {
              this.finishSelfCleanupAtCupboard(c);
              break;
            }
            c.state = 'self_to_cupboard';
            c.path = cupPath;
            c.bubbleText = '食器棚に返しとくね〜✨';
            c.bubbleTimer = 2.4;
          }
          break;
        }

        case 'self_to_cupboard': {
          const arrived = stepPath();
          if (arrived) {
            const cupboard = STATIONS.find((s) => s.id === 'dish_cupboard');
            const distToCup = cupboard
              ? Math.min(...cupboard.interactTiles.map((pt) => Math.hypot(c.x - pt.x, c.y - pt.y)))
              : 0;
            if (distToCup > 1.45) {
              c.selfCleanupWaitTimer += dt;
              if (c.selfCleanupWaitTimer >= LOCAL_SELF_CLEANUP_FAILSAFE_SEC) {
                this.finishSelfCleanupAtCupboard(c);
              }
              break;
            }
            c.facing = -1;
            this.finishSelfCleanupAtCupboard(c);
          }
          break;
        }

        case 'walking_to_register': {
          if (stepPath()) {
            c.state = 'waiting_register';
            c.registerArrivedAt = this.elapsedSec;
            c.idleTimer = 0;
            c.facing = 1;
            if (this.isPlayerRegisterActive()) {
              const entry = getRegisterDialogueById(c.registerLineId);
              c.bubbleText = `${entry.hintIcon} ${entry.line}`;
              c.bubbleTimer = 999;
              this.emitSound('catMeow');
            } else {
              c.bubbleText = 'お会計お願いにゃ♪';
              c.bubbleTimer = 3.0;
            }
          }
          break;
        }

        case 'waiting_register': {
          if (c.path.length > 0) {
            stepPath();
          }
          if (this.isPlayerRegisterActive()) {
            c.idleTimer += dt;
            if (c.idleTimer >= this.difficulty.idleToDistractedSec * 0.9) {
              c.idleTimer = 0;
              c.resumeState = 'waiting_register';
              if (Math.random() < 0.5) {
                c.state = 'register_sleeping';
                c.bubbleText = 'Zzz…（レジ前でうとうと）';
                c.bubbleTimer = 999;
                this.metrics.sleepCount++;
                this.emitSound('catSleep');
              } else {
                c.state = 'register_browsing';
                c.stateTimer = 0;
                c.bubbleText =
                  REGISTER_BROWSE_LINES[Math.floor(Math.random() * REGISTER_BROWSE_LINES.length)];
                c.bubbleTimer = 999;
                this.metrics.playCount++;
                this.emitSound('catPlay');
              }
            }
          }
          break;
        }

        case 'register_browsing': {
          if (c.path.length > 0) {
            stepPath();
          }
          c.stateTimer += dt;
          if (c.stateTimer >= 6.0) {
            c.stateTimer = 0;
            c.bubbleText =
              REGISTER_BROWSE_LINES[Math.floor(Math.random() * REGISTER_BROWSE_LINES.length)];
            c.bubbleTimer = 999;
          }
          break;
        }

        case 'register_sleeping':
        case 'paying':
          break;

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

  private isWestSinkBusy(sinkId: 'sink_west_1' | 'sink_west_2', excludeCustUid: number): boolean {
    const st = STATIONS.find((s) => s.id === sinkId);
    if (!st) return true;
    for (const pl of this.players) {
      if (!pl.active) continue;
      if (pl.busyAction?.kind === 'washing' && pl.busyAction.targetId === sinkId) return true;
      if (st.interactTiles.some((pt) => Math.hypot(pl.x - pt.x, pl.y - pt.y) < 0.72)) {
        return true;
      }
    }
    for (const other of this.customers) {
      if (other.uid === excludeCustUid) continue;
      if (other.selfCleanupSinkId === sinkId && other.state === 'self_washing') return true;
      if (
        other.selfCleanupSinkId === sinkId &&
        other.state === 'self_to_sink' &&
        st.interactTiles.some((pt) => Math.hypot(other.x - pt.x, other.y - pt.y) < 0.85)
      ) {
        return true;
      }
    }
    return false;
  }

  /**
   * 食事（および食後カフェ）完了時の分岐：
   * 地元住民かつ条件を満たせば西側洗い場→食器戸棚のセルフ片付けへ。それ以外は通常通り会計へ。
   */
  private finishCustomerMealOrStartSelfCleanup(c: CustomerEntity): void {
    const remaining = SHIFT_DURATION_SECONDS - this.elapsedSec;
    if (this.mode === 'shift' && this.phase === 'play' && c.isLocalResident && remaining > 12) {
      const activeSelfCleaners = this.customers.filter(
        (other) =>
          other.state === 'self_to_sink' ||
          other.state === 'self_washing' ||
          other.state === 'self_to_cupboard'
      ).length;

      if (activeSelfCleaners < LOCAL_SELF_CLEANUP_MAX_CONCURRENT) {
        const triggerChance = c.hadAnyDistraction
          ? LOCAL_SELF_CLEANUP_BASE_CHANCE
          : LOCAL_SELF_CLEANUP_HAPPY_CHANCE;
        if (Math.random() < triggerChance && this.tryStartLocalSelfCleanup(c)) {
          return;
        }
      }
    }
    this.sendCustomerToRegister(c, true);
  }

  private tryStartLocalSelfCleanup(c: CustomerEntity): boolean {
    const reservedByOther = new Set(
      this.customers
        .filter((o) => o.uid !== c.uid && o.selfCleanupSinkId !== null)
        .map((o) => o.selfCleanupSinkId!)
    );

    // Pick an unreserved west sink, preferring one not currently used by a player (NEVER east sink!)
    const candidates = WEST_SINK_IDS.filter((sid) => !reservedByOther.has(sid));
    if (candidates.length === 0) return false;
    candidates.sort((a, b) => Number(this.isWestSinkBusy(a, c.uid)) - Number(this.isWestSinkBusy(b, c.uid)));

    const chosenSinkId = candidates[0];
    const sinkDef = STATIONS.find((s) => s.id === chosenSinkId);
    if (!sinkDef) return false;

    const sinkPath = findBestPathToAny(this.map.solid, c, sinkDef.interactTiles);
    if (sinkPath.length === 0) return false;

    // Clear ONLY this customer's own table cleanly (not dirty!) so the next guest can sit right away
    const tblRt = this.tables.find((t) => t.tableId === c.tableId);
    if (tblRt && tblRt.occupantUid === c.uid) {
      tblRt.occupantUid = null;
      tblRt.dirty = false;
      tblRt.hasTeaCup = false;
      tblRt.hasServedMeal = false;
      tblRt.hasEventDish = false;
      tblRt.hasCafeCoffee = false;
      tblRt.hasCafeCake = false;
      tblRt.hasCafePudding = false;
      tblRt.cafePuddingRecipeId = undefined;
      tblRt.servedMenuChoice = null;
    }

    c.state = 'self_to_sink';
    c.carryKind = 'dirty_dishes';
    c.selfCleanupSinkId = chosenSinkId;
    c.selfCleanupWaitTimer = 0;
    c.stateTimer = 0;
    c.path = sinkPath;
    c.bubbleText =
      LOCAL_SELF_START_LINES[Math.floor(Math.random() * LOCAL_SELF_START_LINES.length)];
    c.bubbleTimer = 3.2;
    this.emitSound('trayPlace');
    return true;
  }

  private completeSelfCleanupFailSafe(c: CustomerEntity): void {
    c.carryKind = 'none';
    c.selfCleanupSinkId = null;
    c.selfCleanupWaitTimer = 0;
    this.metrics.localSelfCleanupsCompleted++;
    this.sendCustomerToRegister(c, false, 'ありがとね〜お会計いくよ♪');
  }

  private finishSelfCleanupAtCupboard(c: CustomerEntity): void {
    c.carryKind = 'none';
    c.selfCleanupSinkId = null;
    c.selfCleanupWaitTimer = 0;
    this.metrics.localSelfCleanupsCompleted++;
    this.emitSound('orderPop');
    this.spawnEffect(13.5, 9.5, '💛 セルフ片付けありがとう！', '#e07a5f');
    this.emitToast('💛 地元のお客さんが食器を洗って返してくれたにゃ！ありがとうにゃ♪');
    this.sendCustomerToRegister(c, false, 'ありがとうにゃ！お会計いくよ〜♪');
  }

  private sendCustomerToRegister(
    c: CustomerEntity,
    clearAndDirtyTable = true,
    customBubble?: string
  ): void {
    if (clearAndDirtyTable) {
      const tblRt = this.tables.find((t) => t.tableId === c.tableId);
      if (tblRt && (tblRt.occupantUid === c.uid || tblRt.occupantUid === null)) {
        tblRt.occupantUid = null;
        tblRt.dirty = true;
        tblRt.dirtySince = this.elapsedSec;
        tblRt.hasServedMeal = false;
        tblRt.hasEventDish = false;
        tblRt.hasCafeCoffee = false;
        tblRt.hasCafeCake = false;
        tblRt.hasCafePudding = false;
        tblRt.cafePuddingRecipeId = undefined;
      }
    }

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
    c.bubbleText =
      customBubble ??
      (c.cafeBonusYen > 0 ? 'カフェまで大満足〜お会計♪' : 'おいしかった〜お会計♪');
    c.bubbleTimer = 2.4;
    c.path = findPath(this.map.solid, c, regPos);
  }

  public computeNearestInteractHint(p: PlayerEntity): InteractHint | null {
    if (this.activeRegisterSession?.operatorSlot === p.slot) return null;
    if (this.fridgeRightPrompt?.slot === p.slot) return null;
    const candidates: Array<{ dist: number; priority: number; hint: InteractHint }> = [];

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
          cust.state === 'sleeping' ? `${tbl.badge} 優しく起こす` : `${tbl.badge} 声をかける`;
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
        const orderLabel =
          cust.menuChoice === 'EVENT' && this.activeSeasonalEvent
            ? `${this.activeSeasonalEvent.icon}${this.activeSeasonalEvent.shortName}`
            : `${cust.menuChoice}ランチ`;
        actionText = `${tbl.badge} 注文を聞く（${orderLabel}）`;
        shortIcon = '✋';
        shortLabel = '注文';
        priority = 9;
      } else if (cust && cust.state === 'waiting_food' && cust.menuChoice === 'EVENT' && p.carry.kind === 'event_dish') {
        actionText = `${tbl.badge} ${p.carry.icon}${p.carry.label}を届ける！`;
        shortIcon = p.carry.icon;
        shortLabel = 'お届け';
        priority = 10;
      } else if (cust && cust.state === 'waiting_food' && p.carry.kind === 'tray_ready') {
        actionText =
          p.carry.tableId === tbl.id
            ? `${tbl.badge} お料理を配膳する！`
            : `${tbl.badge} （別テーブルのおぼん）`;
        shortIcon = '🍱';
        shortLabel = '配膳';
        priority = p.carry.tableId === tbl.id ? 10 : 1;
      } else if (cust && cust.state === 'waiting_cafe' && cust.cafeOrder) {
        const ord = cust.cafeOrder;
        const canServe =
          (p.carry.kind === 'cafe_set' && (!ord.coffeeServed || (ord.needsCake && !ord.cakeServed))) ||
          (p.carry.kind === 'cafe_pudding_set' &&
            (!ord.coffeeServed || (ord.needsPudding && !ord.puddingServed))) ||
          (p.carry.kind === 'coffee' && !ord.coffeeServed) ||
          (p.carry.kind === 'cake' && ord.needsCake && !ord.cakeServed) ||
          (p.carry.kind === 'pudding' && Boolean(ord.needsPudding && !ord.puddingServed));
        if (canServe) {
          actionText = ord.needsPudding
            ? `${tbl.badge} 手作りプリン＆カフェを届ける🍮`
            : `${tbl.badge} 食後カフェを届ける☕`;
          shortIcon = ord.needsPudding ? '🍮' : '☕';
          shortLabel = 'お届け';
          priority = 10;
        } else {
          actionText =
            ord.needsPudding && !ord.puddingServed && !ord.coffeeServed
              ? `${tbl.badge} 食後カフェ待ち（☕＋🍮）`
              : ord.needsPudding && !ord.puddingServed
                ? `${tbl.badge} 手作りプリン待ち🍮`
                : ord.needsCake && !ord.cakeServed && !ord.coffeeServed
                  ? `${tbl.badge} 食後カフェ待ち（☕＋🍰）`
                  : !ord.coffeeServed
                    ? `${tbl.badge} 食後コーヒー待ち☕`
                    : `${tbl.badge} 食後ケーキ待ち🍰`;
          shortIcon = ord.needsPudding ? '🍮' : '☕';
          shortLabel = ord.needsPudding ? 'プリン' : 'カフェ';
          priority = 3;
        }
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

    const manualRegister = this.isPlayerRegisterActive();
    for (const st of STATIONS) {
      if (
        st.type === 'stove' ||
        st.type === 'oven' ||
        (st.type === 'register' && !manualRegister) ||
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
        if (st.fridgeKind === 'event_cake') {
          const ev = this.activeSeasonalEvent;
          const stock = this.puddingStock;
          const hasEventOrder = this.customers.some(
            (c) => c.menuChoice === 'EVENT' && c.state === 'waiting_food'
          );
          const hasCakeOrder = this.customers.some(
            (c) => c.state === 'waiting_cafe' && c.cafeOrder?.needsCake && !c.cafeOrder.cakeServed
          );
          const hasPuddingOrder = Boolean(
            stock &&
              this.customers.some(
                (c) => c.state === 'waiting_cafe' && c.cafeOrder?.needsPudding && !c.cafeOrder.puddingServed
              )
          );
          if (p.carry.kind === 'empty') {
            const needCount =
              (ev && hasEventOrder ? 1 : 0) + (hasCakeOrder ? 1 : 0) + (hasPuddingOrder ? 1 : 0);
            if (needCount >= 2 || (needCount === 0 && stock)) {
              actionText = stock
                ? '❄️ 冷蔵庫③（季節品／ケーキ／🍮プリン）'
                : `${ev?.icon ?? '✨'}季節メニュー／🍰ケーキを取り出す`;
              shortIcon = '❄️';
              shortLabel = '選ぶ';
              priority = needCount >= 2 ? 9 : 6;
            } else if (stock && hasPuddingOrder) {
              actionText = `🍮 ${stock.name}を取り出す`;
              shortIcon = '🍮';
              shortLabel = 'プリン';
              priority = 9;
            } else if (ev && (hasEventOrder || !hasCakeOrder)) {
              actionText = `${ev.icon} ${ev.shortName}を取り出す`;
              shortIcon = ev.icon;
              shortLabel = '季節品';
              priority = hasEventOrder ? 9 : 6;
            } else {
              actionText = '🍰 ケーキを取り出す';
              shortIcon = '🍰';
              shortLabel = 'ケーキ';
              priority = hasCakeOrder ? 9 : 6;
            }
          } else if (p.carry.kind === 'coffee') {
            actionText =
              stock && hasPuddingOrder && !hasCakeOrder
                ? '🍮 プリンも一緒に持つ（☕＋🍮セット）'
                : stock && hasPuddingOrder && hasCakeOrder
                  ? '🍰／🍮 スイーツを選ぶ'
                  : '🍰 ケーキも一緒に持つ（☕＋🍰セット）';
            shortIcon = stock && hasPuddingOrder ? '🍮' : '🍰';
            shortLabel = 'セット';
            priority = hasCakeOrder || hasPuddingOrder ? 9 : 6;
          } else if (
            p.carry.kind === 'event_dish' ||
            p.carry.kind === 'cake' ||
            p.carry.kind === 'pudding'
          ) {
            actionText = '冷蔵庫へ戻す❄️';
            shortIcon = '❄️';
            shortLabel = '戻す';
            priority = 3;
          }
        } else if (p.carry.kind === 'empty') {
          actionText =
            st.fridgeKind === 'salad'
              ? 'サラダを取り出す🥗'
              : '小鉢を取り出す🥢';
          shortIcon = st.fridgeKind === 'kobachi' ? '🥢' : '🥗';
          shortLabel = st.fridgeKind === 'salad' ? 'サラダ' : '小鉢';
          priority = 7;
        } else if (p.carry.kind === 'side') {
          actionText = '副菜を冷蔵庫に戻す';
          shortIcon = '❄️';
          shortLabel = '戻す';
          priority = 3;
        }
      } else if (st.type === 'coffee_station') {
        if (p.carry.kind === 'empty') {
          actionText = 'ハンドドリップでコーヒーを淹れる☕';
          shortIcon = '☕';
          shortLabel = 'コーヒー';
          const needsCoffee = this.customers.some(
            (c) => c.state === 'waiting_cafe' && c.cafeOrder && !c.cafeOrder.coffeeServed
          );
          priority = needsCoffee ? 9 : 6;
          isHoldAction = true;
        } else if (p.carry.kind === 'cake' || p.carry.kind === 'pudding') {
          actionText =
            p.carry.kind === 'pudding'
              ? 'コーヒーも淹れてセットにする☕🍮'
              : 'コーヒーも淹れてセットにする☕🍰';
          shortIcon = '☕';
          shortLabel = 'セット';
          priority = 9;
          isHoldAction = true;
        } else if (p.carry.kind === 'coffee') {
          actionText = 'コーヒーを戻す';
          shortIcon = '☕';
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
      } else if (st.type === 'register' && manualRegister) {
        if (this.activeRegisterSession?.operatorSlot === p.slot) {
          // Register checkout panel is already open for this player
          actionText = null;
        } else if (this.activeRegisterSession) {
          actionText = `${this.activeRegisterSession.operatorSlot}Pがレジ対応中💰`;
          shortIcon = '💰';
          shortLabel = '対応中';
          priority = 2;
        } else {
          const waiting = this.getRegisterWaitingCustomers();
          if (waiting.length > 0) {
            const front = waiting[0];
            const distracted =
              front.state === 'register_sleeping' || front.state === 'register_browsing';
            actionText = distracted
              ? 'レジで声をかけてお会計💰'
              : waiting.length > 1
                ? `レジでお会計する💰（${waiting.length}組待ち）`
                : 'レジでお会計する💰';
            shortIcon = '💰';
            shortLabel = 'レジ会計';
            priority = 10;
          }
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
            target:
              slotId !== undefined
                ? { kind: 'station', stationId: st.id, slotId }
                : { kind: 'station', stationId: st.id },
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

  // =========================================================================
  // Hangout Mode ("まめな食堂で過ごすモード") Simulation, Tea/Mikan & Babanuki
  // =========================================================================

  private setPlayerSpeech(p: PlayerEntity, text: string, duration = 2.6): void {
    p.speechText = text;
    p.speechTimer = duration;
  }

  private getPlayerDisplayName(p: PlayerEntity): string {
    const baseName = getCatById(p.catId).name;
    const activeCount = this.players.filter((pl) => pl.active).length;
    return activeCount > 1 ? `${p.slot}P・${baseName}` : baseName;
  }

  private updateHangout(dt: number): void {
    this.elapsedSec += dt;

    // 1. Repeating gentle Neighbor Osusowake visits & Island PA broadcasts
    this.updateHangoutNeighborAndBroadcast(dt);

    // 2. Update Babanuki NPC turns & animate seated NPC cats
    this.babanuki.update(dt, (sfx) => this.emitSound(sfx));
    for (const npc of this.hangoutNpcCats) {
      npc.animTime += dt * 3.0;
    }

    // 3. Auto-tidy mikan peels after 25s
    for (let i = this.hangoutMikanPeels.length - 1; i >= 0; i--) {
      this.hangoutMikanPeels[i].remainingSec -= dt;
      if (this.hangoutMikanPeels[i].remainingSec <= 0) {
        this.hangoutMikanPeels.splice(i, 1);
      }
    }

    // 4. Update players (free walking / seated breathing)
    for (const p of this.players) {
      if (p.active) {
        this.updateSinglePlayer(p, dt);
      }
    }

    // 5. Update relaxed Chef strolling (or sitting at Babanuki table)
    this.updateHangoutChef(dt);

    // 6. Floating effects & contextual interaction hints
    this.updateEffects(dt);
    for (const p of this.players) {
      if (p.active) {
        p.activeHint = this.computeHangoutInteractHint(p);
      }
    }
  }

  private updateHangoutNeighborAndBroadcast(dt: number): void {
    // Periodic Osusowake neighbor visits every ~65–95s!
    if (!this.neighborVisitor && this.elapsedSec >= this.hangoutNextVisitSec) {
      this.hangoutNextVisitSec = this.elapsedSec + 68 + Math.random() * 28;
      const spotIdx = this.placedGifts.length % OSUSOWAKE_SPOTS.length;
      const spot = OSUSOWAKE_SPOTS[spotIdx];
      const giftKind: OsusowakeGiftKind = spotIdx === 0 ? 'mikan_box' : 'veggie_basket';
      const activeCats = new Set(this.players.filter((p) => p.active).map((p) => p.catId));
      const fresh = NEIGHBOR_CAT_CANDIDATES.filter((id) => !activeCats.has(id));
      const pool = fresh.length > 0 ? fresh : NEIGHBOR_CAT_CANDIDATES;
      const catId = pool[Math.floor(Math.random() * pool.length)];

      const path = findPath(this.map.solid, ENTRANCE_SPAWN, spot.walkTarget);
      this.neighborVisitor = {
        uid: this.nextUid++,
        catId,
        giftKind,
        spotId: spot.id,
        x: ENTRANCE_SPAWN.x,
        y: ENTRANCE_SPAWN.y,
        facing: 1,
        phase: 'entering',
        timer: 0,
        animTime: 0,
        bubbleText: 'こんにちは〜おすそ分け持ってきたよ♪',
        path,
      };
      this.emitSound('doorbell');
    }

    const nv = this.neighborVisitor;
    if (nv) {
      nv.animTime += dt * (nv.phase === 'greeting' ? 9.0 : 6.8);
      const stepPath = (): boolean => {
        if (nv.path.length === 0) return true;
        const next = nv.path[0];
        const dx = next.x - nv.x;
        const dy = next.y - nv.y;
        const dist = Math.hypot(dx, dy);
        const step = 2.8 * dt;
        if (dist <= step) {
          nv.x = next.x;
          nv.y = next.y;
          nv.path.shift();
        } else {
          nv.x += (dx / dist) * step;
          nv.y += (dy / dist) * step;
        }
        if (Math.abs(dx) > 0.02) nv.facing = dx < 0 ? -1 : 1;
        return nv.path.length === 0;
      };

      if (nv.phase === 'entering') {
        if (stepPath()) {
          const spot = OSUSOWAKE_SPOTS[nv.spotId] ?? OSUSOWAKE_SPOTS[0];
          // Avoid stacking duplicate gifts at the exact same spot
          const alreadyAtSpot = this.placedGifts.some(
            (g) => Math.hypot(g.x - spot.giftPos.x, g.y - spot.giftPos.y) < 0.6
          );
          if (!alreadyAtSpot) {
            this.placedGifts.push({
              id: this.nextGiftId++,
              kind: nv.giftKind,
              x: spot.giftPos.x,
              y: spot.giftPos.y,
            });
          }
          nv.phase = 'greeting';
          nv.timer = 4.0;
          nv.bubbleText = pickOsusowakeLine(nv.giftKind);
          this.emitSound('osusowakeChime');
          this.spawnEffect(spot.giftPos.x, spot.giftPos.y - 0.3, '💛 おすそ分けありがとう！', '#d97a2b');
        }
      } else if (nv.phase === 'greeting') {
        nv.timer -= dt;
        if (nv.timer <= 0) {
          nv.phase = 'leaving';
          nv.bubbleText = 'ゆっくりしていってね〜♪';
          nv.path = findPath(this.map.solid, { x: Math.round(nv.x), y: Math.round(nv.y) }, ENTRANCE_EXIT);
        }
      } else if (nv.phase === 'leaving') {
        if (stepPath()) {
          this.neighborVisitor = null;
        }
      }
    }

    // Periodic gentle Island PA Broadcasts
    if (!this.activeBroadcast && this.elapsedSec >= this.hangoutNextBroadcastSec) {
      this.hangoutNextBroadcastSec = this.elapsedSec + 85 + Math.random() * 35;
      this.activeBroadcast = {
        id: this.nextBroadcastId++,
        text: pickIslandBroadcastLine(),
        remainingSec: 8.5,
      };
      this.emitSound('islandChime');
    }
    if (this.activeBroadcast) {
      this.activeBroadcast.remainingSec -= dt;
      if (this.activeBroadcast.remainingSec <= 0) {
        this.activeBroadcast = null;
      }
    }
  }

  private updateHangoutChef(dt: number): void {
    if (this.chef.bubbleTimer > 0) {
      this.chef.bubbleTimer -= dt;
      if (this.chef.bubbleTimer <= 0) {
        this.chef.bubbleText = null;
      }
    }

    // When Chef joined a Solo Babanuki game, keep Chef perched happily at the table!
    if (this.babanuki.isActive() && this.babanuki.includesChef()) {
      this.chef.path = [];
      this.chef.state = 'idle';
      this.chef.animTime += dt * 3.2;
      return;
    }

    if (this.chef.path.length > 0) {
      const next = this.chef.path[0];
      const dx = next.x - this.chef.x;
      const dy = next.y - this.chef.y;
      const dist = Math.hypot(dx, dy);
      const step = 2.2 * dt;
      if (dist <= step) {
        this.chef.x = next.x;
        this.chef.y = next.y;
        this.chef.path.shift();
      } else {
        this.chef.x += (dx / dist) * step;
        this.chef.y += (dy / dist) * step;
      }
      if (Math.abs(dx) > 0.02) this.chef.facing = dx < 0 ? -1 : 1;
      this.chef.animTime += dt * 7.2;
      return;
    }

    this.chef.animTime += dt * 2.4;
    this.chefHangoutRoamTimer -= dt;
    if (this.chefHangoutRoamTimer <= 0) {
      this.chefHangoutRoamTimer = 7.5 + Math.random() * 6.5;
      const dest =
        HANGOUT_CHEF_ROAM_POINTS[Math.floor(Math.random() * HANGOUT_CHEF_ROAM_POINTS.length)];
      this.chef.path = findPath(
        this.map.solid,
        { x: Math.round(this.chef.x), y: Math.round(this.chef.y) },
        dest
      );
    }
  }

  private getMikanSources(): Array<{ x: number; y: number; label: string }> {
    // Permanent hall mikan stand (x=1, y=23) + any placed Osusowake mikan box
    const sources: Array<{ x: number; y: number; label: string }> = [
      { x: 1.5, y: 23.5, label: '島みかん箱' },
    ];
    for (const g of this.placedGifts) {
      if (g.kind === 'mikan_box') {
        sources.push({ x: g.x, y: g.y, label: 'おすそ分けみかん箱' });
      }
    }
    return sources;
  }

  private isSeatOccupied(tableId: number, seatIndex: number, ignoreSlot?: PlayerSlot): boolean {
    if (
      this.players.some(
        (pl) =>
          pl.active &&
          pl.slot !== ignoreSlot &&
          pl.seated?.tableId === tableId &&
          pl.seated?.seatIndex === seatIndex
      )
    ) {
      return true;
    }
    if (this.hangoutNpcCats.some((n) => n.tableId === tableId && n.seatIndex === seatIndex)) {
      return true;
    }
    return false;
  }

  private sitPlayerAtTable(p: PlayerEntity, tableId: number, preferredSeatIdx?: number): boolean {
    const tbl = TABLES.find((t) => t.id === tableId);
    if (!tbl || tbl.seats.length === 0) return false;

    let bestIdx = -1;
    if (
      preferredSeatIdx !== undefined &&
      preferredSeatIdx >= 0 &&
      preferredSeatIdx < tbl.seats.length &&
      !this.isSeatOccupied(tableId, preferredSeatIdx, p.slot)
    ) {
      bestIdx = preferredSeatIdx;
    } else {
      let bestDist = Infinity;
      for (let i = 0; i < tbl.seats.length; i++) {
        if (this.isSeatOccupied(tableId, i, p.slot)) continue;
        const s = tbl.seats[i];
        const d = Math.hypot(p.x - s.x, p.y - s.y);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
    }
    if (bestIdx < 0) return false;

    const seat = tbl.seats[bestIdx];
    p.seated = { tableId, seatIndex: bestIdx };
    p.x = seat.x;
    p.y = seat.y;
    p.path = [];
    p.pendingInteractTarget = null;
    p.isMoving = false;
    p.facing = seat.facing === 'left' ? -1 : seat.facing === 'right' ? 1 : p.facing;
    this.emitSound('orderPop');
    this.setPlayerSpeech(p, 'よいしょっと♪', 1.6);
    return true;
  }

  public standUpSlot(slot: PlayerSlot): void {
    const p = this.getPlayerBySlot(slot);
    if (!p || !p.seated) return;
    if (this.babanuki.isActive() && this.babanuki.hasSlot(slot)) {
      this.leaveBabanuki(slot);
    }
    this.standUpPlayer(p, true);
  }

  private standUpPlayer(p: PlayerEntity, playSound = true): void {
    if (!p.seated) return;
    const tbl = TABLES.find((t) => t.id === p.seated!.tableId);
    p.seated = null;
    if (tbl && tbl.interactTiles.length > 0) {
      const closest = tbl.interactTiles.reduce(
        (best, pt) => {
          const d = Math.hypot(p.x - pt.x, p.y - pt.y);
          return d < best.d ? { d, pt } : best;
        },
        { d: Infinity, pt: tbl.interactTiles[0] }
      );
      p.x = closest.pt.x;
      p.y = closest.pt.y;
    }
    if (playSound) this.emitSound('footstep');
  }

  private placeHangoutTeaOnTable(
    p: PlayerEntity,
    tableId: number,
    drinkKind: 'tea' | 'coffee' | 'pudding' = 'tea',
    puddingMeta?: { recipeId: PuddingRecipeId; name: string }
  ): void {
    const tbl = TABLES.find((t) => t.id === tableId);
    if (!tbl) return;
    const existingOnTable = this.hangoutTableTeas.filter((t) => t.tableId === tableId);
    if (existingOnTable.length >= 4) {
      const oldest = existingOnTable[0];
      const idx = this.hangoutTableTeas.findIndex((t) => t.id === oldest.id);
      if (idx >= 0) this.hangoutTableTeas.splice(idx, 1);
    }

    const slotOrder = existingOnTable.length % 4;
    const cx = tbl.x + tbl.w / 2;
    const cz = tbl.y + tbl.h / 2;
    const offsets: [number, number][] = [
      [-0.36, -0.18],
      [0.36, -0.18],
      [-0.36, 0.22],
      [0.36, 0.22],
    ];
    const [ox, oz] = offsets[slotOrder];
    this.hangoutTableTeas.push({
      id: this.nextHangoutPropId++,
      tableId,
      seatIndex: slotOrder,
      x: Number((cx + ox).toFixed(2)),
      y: Number((cz + oz).toFixed(2)),
      kind: drinkKind,
      ...(puddingMeta
        ? { puddingRecipeId: puddingMeta.recipeId, puddingName: puddingMeta.name }
        : {}),
    });

    p.carry = { kind: 'empty' };
    this.setPlayerSpeech(
      p,
      drinkKind === 'pudding'
        ? `手作りプリン置いたよ〜🍮`
        : drinkKind === 'coffee'
          ? '淹れたてコーヒーどうぞ〜☕'
          : 'お茶どうぞ〜🍵',
      2.4
    );
    this.emitSound(drinkKind === 'pudding' ? 'trayPlace' : 'teaPour');
    this.emitSound('get');
    this.spawnEffect(
      cx + ox,
      cz + oz - 0.3,
      drinkKind === 'pudding'
        ? `🍮 ${puddingMeta?.name ?? '手作りプリン'}`
        : drinkKind === 'coffee'
          ? '☕ いい香り〜'
          : '🍵 ほっかほか〜',
      drinkKind === 'pudding' ? '#c97b28' : drinkKind === 'coffee' ? '#7a4b25' : '#4d8a55'
    );
  }

  private eatHangoutPudding(
    p: PlayerEntity,
    recipeId: PuddingRecipeId,
    tablePropId?: number
  ): void {
    const def = getPuddingRecipeById(recipeId);
    if (tablePropId !== undefined) {
      const idx = this.hangoutTableTeas.findIndex((t) => t.id === tablePropId);
      if (idx >= 0) this.hangoutTableTeas.splice(idx, 1);
    } else if (p.carry.kind === 'pudding') {
      p.carry = { kind: 'empty' };
    }
    this.setPlayerSpeech(p, def.hangoutEatBubble, 3.2);
    this.chef.bubbleText = def.hangoutChefBubble;
    this.chef.bubbleTimer = 4.2;
    this.emitSound('get');
    this.emitSound('emotePurr');
    this.spawnEffect(p.x + 0.5, p.y - 0.35, `🍮 ${def.shortName}♪`, '#d9822b');
  }

  private advanceMikanPeel(p: PlayerEntity): void {
    if (p.carry.kind !== 'mikan') return;
    if (p.carry.peelStage === 0) {
      p.carry = { kind: 'mikan', peelStage: 1 };
      this.setPlayerSpeech(p, 'ぽろっ…🍊', 2.0);
      this.emitSound('orderPop');
      this.spawnEffect(p.x + 0.5, p.y - 0.3, '🍊 ぽろっ', '#e68a2e');
    } else if (p.carry.peelStage === 1) {
      p.carry = { kind: 'mikan', peelStage: 2 };
      this.setPlayerSpeech(p, 'ぽろぽろっ…🍊', 2.0);
      this.emitSound('orderPop');
      this.spawnEffect(p.x + 0.5, p.y - 0.3, '🍊 ぽろぽろっ', '#e68a2e');
    } else {
      // Stage 2 -> Eat delicious Osakishimojima mikan & leave cute peels on table/beside player!
      p.carry = { kind: 'empty' };
      this.setPlayerSpeech(p, 'もぐもぐ♪ あま〜い🍊', 2.8);
      this.emitSound('get');
      this.emitSound('emotePurr');
      this.spawnEffect(p.x + 0.5, p.y - 0.35, '💛 もぐもぐ♪', '#e67e22');

      let px = p.x + 0.5;
      let py = p.y + 0.5;
      let tid: number | null = null;
      if (p.seated) {
        const tbl = TABLES.find((t) => t.id === p.seated!.tableId);
        if (tbl) {
          tid = tbl.id;
          px = tbl.x + tbl.w / 2 + (Math.random() - 0.5) * Math.max(0.4, tbl.w * 0.45);
          py = tbl.y + tbl.h / 2 + (Math.random() - 0.5) * Math.max(0.3, tbl.h * 0.4);
        }
      }
      if (this.hangoutMikanPeels.length >= 10) {
        this.hangoutMikanPeels.shift();
      }
      this.hangoutMikanPeels.push({
        id: this.nextHangoutPropId++,
        x: Number(px.toFixed(2)),
        y: Number(py.toFixed(2)),
        tableId: tid,
        remainingSec: 26,
      });
    }
  }

  private computeHangoutInteractHint(p: PlayerEntity): InteractHint | null {
    if (this.babanuki.isActive() && this.babanuki.hasSlot(p.slot)) return null;

    // 1. Seated interactions
    if (p.seated) {
      if (p.carry.kind === 'mikan') {
        const stepTxt =
          p.carry.peelStage === 0
            ? 'みかんの皮をむく (1/3)'
            : p.carry.peelStage === 1
              ? 'もっとむく (2/3)'
              : 'もぐもぐ食べる♪';
        return {
          label: '島みかん',
          actionText: `🍊 ${stepTxt}`,
          shortIcon: '🍊',
          shortLabel: p.carry.peelStage === 2 ? '食べる' : '皮むき',
          x: p.x + 0.5,
          y: p.y - 0.3,
          target: { kind: 'self' },
        };
      }
      if (p.carry.kind === 'pudding') {
        return {
          label: p.carry.name,
          actionText: `🍮 ${p.carry.name}を食べる`,
          shortIcon: '🍮',
          shortLabel: '食べる',
          x: p.x + 0.5,
          y: p.y - 0.3,
          target: { kind: 'self' },
        };
      }
      const tablePudding = this.hangoutTableTeas.find(
        (t) => t.tableId === p.seated!.tableId && t.kind === 'pudding'
      );
      if (tablePudding) {
        return {
          label: tablePudding.puddingName ?? '手作りプリン',
          actionText: `🍮 ${tablePudding.puddingName ?? '手作りプリン'}を食べる`,
          shortIcon: '🍮',
          shortLabel: '食べる',
          x: p.x + 0.5,
          y: p.y - 0.3,
          target: { kind: 'table', tableId: p.seated.tableId },
        };
      }
      const tableDrink = this.hangoutTableTeas.find((t) => t.tableId === p.seated!.tableId);
      if (tableDrink) {
        const isCoffee = tableDrink.kind === 'coffee';
        return {
          label: isCoffee ? 'テーブルのコーヒー' : 'テーブルのお茶',
          actionText: isCoffee ? '☕ コーヒーをひとくち飲む' : '🍵 お茶をひとくち飲む',
          shortIcon: isCoffee ? '☕' : '🍵',
          shortLabel: '飲む',
          x: p.x + 0.5,
          y: p.y - 0.3,
          target: { kind: 'table', tableId: p.seated.tableId },
        };
      }
      return {
        label: '座席',
        actionText: '🚶 立ち上がる',
        shortIcon: '🚶',
        shortLabel: '立つ',
        x: p.x + 0.5,
        y: p.y - 0.3,
        target: { kind: 'self' },
      };
    }

    // 2. Standing interactions
    const candidates: Array<{ dist: number; priority: number; hint: InteractHint }> = [];

    // 2a. Chat with Chef
    const chefDist = Math.hypot(p.x - this.chef.x, p.y - this.chef.y);
    if (chefDist <= 2.35) {
      candidates.push({
        dist: chefDist,
        priority: 8,
        hint: {
          label: '料理長',
          actionText: '🐾 料理長とおしゃべり',
          shortIcon: '💬',
          shortLabel: '話す',
          x: this.chef.x + 0.5,
          y: this.chef.y - 0.4,
          target: { kind: 'chef' },
        },
      });
    }

    // 2b. Tea Bookshelves, Coffee Station, Stove/Oven (Pudding!), and Fridge ③ (Pudding Stock!)
    for (const st of STATIONS) {
      if (
        st.type !== 'tea_station' &&
        st.type !== 'coffee_station' &&
        st.type !== 'stove' &&
        st.type !== 'oven' &&
        !(st.type === 'fridge' && st.fridgeKind === 'event_cake')
      ) {
        continue;
      }
      const d = Math.min(...st.interactTiles.map((pt) => Math.hypot(p.x - pt.x, p.y - pt.y)));
      if (d > 1.55) continue;
      if (st.type === 'stove' || st.type === 'oven') {
        candidates.push({
          dist: d,
          priority: 10,
          hint: {
            label: st.label,
            actionText: '🍮 プリンを作る（図鑑を見る）',
            shortIcon: '🍮',
            shortLabel: 'プリン',
            x: st.x + st.w / 2,
            y: st.y + st.h / 2,
            target: { kind: 'station', stationId: st.id },
          },
        });
        continue;
      }
      if (st.type === 'fridge' && st.fridgeKind === 'event_cake') {
        if (p.carry.kind === 'empty' && this.puddingStock) {
          candidates.push({
            dist: d,
            priority: 10,
            hint: {
              label: '業務用冷蔵庫③',
              actionText: `🍮 自家製プリンを取り出す（${this.puddingStock.name}）`,
              shortIcon: '🍮',
              shortLabel: 'プリン',
              x: st.x + st.w / 2,
              y: st.y + 0.5,
              target: { kind: 'station', stationId: st.id },
            },
          });
        } else if (p.carry.kind === 'pudding') {
          candidates.push({
            dist: d,
            priority: 6,
            hint: {
              label: '業務用冷蔵庫③',
              actionText: '❄️ プリンを冷蔵庫に戻す',
              shortIcon: '❄️',
              shortLabel: '戻す',
              x: st.x + st.w / 2,
              y: st.y + 0.5,
              target: { kind: 'station', stationId: st.id },
            },
          });
        }
        continue;
      }
      if (st.type === 'coffee_station') {
        if (p.carry.kind === 'empty') {
          candidates.push({
            dist: d,
            priority: 9,
            hint: {
              label: 'コーヒー用具置き場',
              actionText: '☕ ハンドドリップでコーヒーを淹れる',
              shortIcon: '☕',
              shortLabel: 'コーヒー',
              x: st.x + st.w / 2,
              y: st.y + st.h / 2,
              target: { kind: 'station', stationId: st.id },
              isHoldAction: true,
            },
          });
        } else if (p.carry.kind === 'coffee') {
          candidates.push({
            dist: d,
            priority: 5,
            hint: {
              label: 'コーヒー用具置き場',
              actionText: '☕ マグカップを戻す',
              shortIcon: '☕',
              shortLabel: '戻す',
              x: st.x + st.w / 2,
              y: st.y + st.h / 2,
              target: { kind: 'station', stationId: st.id },
            },
          });
        }
        continue;
      }
      if (p.carry.kind === 'empty') {
        candidates.push({
          dist: d,
          priority: 9,
          hint: {
            label: 'お茶コーナー',
            actionText: '🍵 温かいお茶を淹れる',
            shortIcon: '🍵',
            shortLabel: 'お茶',
            x: st.x + st.w / 2,
            y: st.y - 0.15,
            target: { kind: 'station', stationId: st.id },
          },
        });
      } else if (p.carry.kind === 'tea') {
        candidates.push({
          dist: d,
          priority: 5,
          hint: {
            label: 'お茶コーナー',
            actionText: '🍵 湯呑みを戻す',
            shortIcon: '🍵',
            shortLabel: '戻す',
            x: st.x + st.w / 2,
            y: st.y - 0.15,
            target: { kind: 'station', stationId: st.id },
          },
        });
      }
    }

    // 2c. Mikan stand & Osusowake mikan box
    if (p.carry.kind === 'empty') {
      for (const src of this.getMikanSources()) {
        const d = Math.hypot(p.x + 0.5 - src.x, p.y + 0.5 - src.y);
        if (d <= 2.15) {
          candidates.push({
            dist: d,
            priority: 9,
            hint: {
              label: src.label,
              actionText: '🍊 島みかんを1個もらう',
              shortIcon: '🍊',
              shortLabel: 'みかん',
              x: src.x,
              y: src.y - 0.3,
              target: { kind: 'mikan_source', x: src.x, y: src.y },
            },
          });
        }
      }
    }

    // 2d. Tables (place tea OR sit on any chair/sofa!)
    for (const tbl of TABLES) {
      const d = Math.min(...tbl.interactTiles.map((pt) => Math.hypot(p.x - pt.x, p.y - pt.y)));
      if (d > 1.35) continue;
      if (p.carry.kind === 'tea' || p.carry.kind === 'coffee' || p.carry.kind === 'pudding') {
        const isPudding = p.carry.kind === 'pudding';
        const isCoffee = p.carry.kind === 'coffee';
        candidates.push({
          dist: d,
          priority: 10,
          hint: {
            label: tbl.label,
            actionText: isPudding
              ? `${tbl.badge} テーブルにプリンを置く🍮`
              : isCoffee
                ? `${tbl.badge} テーブルにコーヒーを置く☕`
                : `${tbl.badge} テーブルにお茶を置く🍵`,
            shortIcon: isPudding ? '🍮' : isCoffee ? '☕' : '🍵',
            shortLabel: '置く',
            x: tbl.x + tbl.w / 2,
            y: tbl.y - 0.3,
            target: { kind: 'table', tableId: tbl.id },
          },
        });
      } else {
        const hasFreeSeat = tbl.seats.some((_, idx) => !this.isSeatOccupied(tbl.id, idx, p.slot));
        if (hasFreeSeat) {
          candidates.push({
            dist: d,
            priority: p.carry.kind === 'mikan' ? 7 : 8,
            hint: {
              label: tbl.label,
              actionText:
                p.carry.kind === 'mikan'
                  ? `${tbl.badge} 座ってみかんを食べる🪑`
                  : `${tbl.badge} この席に座る🪑`,
              shortIcon: '🪑',
              shortLabel: '座る',
              x: tbl.x + tbl.w / 2,
              y: tbl.y - 0.3,
              target: { kind: 'table', tableId: tbl.id },
            },
          });
        }
      }
    }

    // 2e. Holding mikan or tea anywhere else (standing peel / standing sip!)
    if (p.carry.kind === 'mikan') {
      const stepTxt =
        p.carry.peelStage === 0
          ? 'みかんの皮をむく (1/3)'
          : p.carry.peelStage === 1
            ? 'もっとむく (2/3)'
            : 'もぐもぐ食べる♪';
      candidates.push({
        dist: 1.8,
        priority: 6,
        hint: {
          label: '島みかん',
          actionText: `🍊 ${stepTxt}`,
          shortIcon: '🍊',
          shortLabel: p.carry.peelStage === 2 ? '食べる' : '皮むき',
          x: p.x + 0.5,
          y: p.y - 0.3,
          target: { kind: 'self' },
        },
      });
    } else if (p.carry.kind === 'pudding') {
      candidates.push({
        dist: 1.8,
        priority: 5,
        hint: {
          label: p.carry.name,
          actionText: `🍮 ${p.carry.name}を食べる`,
          shortIcon: '🍮',
          shortLabel: '食べる',
          x: p.x + 0.5,
          y: p.y - 0.3,
          target: { kind: 'self' },
        },
      });
    } else if (p.carry.kind === 'tea' || p.carry.kind === 'coffee') {
      const isCoffee = p.carry.kind === 'coffee';
      candidates.push({
        dist: 1.8,
        priority: 4,
        hint: {
          label: isCoffee ? '淹れたてコーヒー' : '温かいお茶',
          actionText: isCoffee ? '☕ ひとくち飲む' : '🍵 ひとくち飲む',
          shortIcon: isCoffee ? '☕' : '🍵',
          shortLabel: '飲む',
          x: p.x + 0.5,
          y: p.y - 0.3,
          target: { kind: 'self' },
        },
      });
    }

    if (candidates.length === 0) return null;
    candidates.sort((a, b) => {
      if (b.priority !== a.priority) return b.priority - a.priority;
      return a.dist - b.dist;
    });
    return candidates[0].hint;
  }

  private executeHangoutInteraction(p: PlayerEntity, target: PendingTarget): void {
    if (target.kind === 'self') {
      if (p.carry.kind === 'mikan') {
        this.advanceMikanPeel(p);
      } else if (p.carry.kind === 'pudding') {
        this.eatHangoutPudding(p, p.carry.recipeId);
      } else if (p.carry.kind === 'tea' || p.carry.kind === 'coffee') {
        const isCoffee = p.carry.kind === 'coffee';
        this.setPlayerSpeech(p, isCoffee ? 'ほろ苦くておいしい〜☕' : 'あたたかい〜💛', 2.4);
        this.emitSound('emotePurr');
        this.spawnEffect(p.x + 0.5, p.y - 0.35, isCoffee ? '☕ ほっこり〜' : '💛 ほっこり〜', '#8c542b');
      } else if (p.seated) {
        this.standUpPlayer(p, true);
      }
      return;
    }

    if (target.kind === 'chef') {
      const line =
        HANGOUT_CHEF_CHAT_LINES[Math.floor(Math.random() * HANGOUT_CHEF_CHAT_LINES.length)];
      this.chef.bubbleText = line;
      this.chef.bubbleTimer = 4.2;
      this.chef.facing = p.x < this.chef.x ? -1 : 1;
      this.emitSound('emotePurr');
      this.setPlayerSpeech(p, 'にゃ〜♪', 1.8);
      return;
    }

    if (target.kind === 'mikan_source') {
      if (p.carry.kind === 'empty') {
        p.carry = { kind: 'mikan', peelStage: 0 };
        this.setPlayerSpeech(p, 'おいしそうな島みかん🍊', 2.4);
        this.emitSound('orderPop');
      }
      return;
    }

    if (target.kind === 'station') {
      const st = STATIONS.find((s) => s.id === target.stationId);
      if (st?.type === 'tea_station') {
        if (p.carry.kind === 'empty') {
          p.carry = { kind: 'tea' };
          this.setPlayerSpeech(p, 'お茶いれたよ🍵', 2.2);
          this.emitSound('teaPour');
        } else if (p.carry.kind === 'tea') {
          p.carry = { kind: 'empty' };
          this.emitSound('orderPop');
        }
      } else if (st?.type === 'coffee_station') {
        if (p.carry.kind === 'empty') {
          this.emitSound('teaPour');
          p.busyAction = {
            kind: 'brewing_coffee',
            targetId: st.id,
            progress: 0,
            duration: 1.6,
            x: st.x + 0.5,
            y: st.y + 0.8,
          };
        } else if (p.carry.kind === 'coffee') {
          p.carry = { kind: 'empty' };
          this.emitSound('orderPop');
        }
      } else if (st?.type === 'fridge' && st.fridgeKind === 'event_cake') {
        if (p.carry.kind === 'empty' && this.puddingStock) {
          p.carry = {
            kind: 'pudding',
            recipeId: this.puddingStock.recipeId,
            name: this.puddingStock.name,
          };
          this.setPlayerSpeech(p, '手作りプリン取り出したよ🍮', 2.4);
          this.emitSound('fridgeOpen');
          this.emitSound('get');
        } else if (p.carry.kind === 'pudding') {
          p.carry = { kind: 'empty' };
          this.emitSound('fridgeOpen');
        }
      }
      return;
    }

    if (target.kind === 'table') {
      if (p.seated && p.seated.tableId === target.tableId) {
        const tablePudding = this.hangoutTableTeas.find(
          (t) => t.tableId === target.tableId && t.kind === 'pudding'
        );
        if (tablePudding && tablePudding.puddingRecipeId) {
          this.eatHangoutPudding(p, tablePudding.puddingRecipeId, tablePudding.id);
          return;
        }
        const tableDrink = this.hangoutTableTeas.find((t) => t.tableId === target.tableId);
        const isCoffee = tableDrink?.kind === 'coffee';
        this.setPlayerSpeech(p, isCoffee ? 'ほろ苦くておいしい〜☕' : 'ほっと一息〜💛', 2.6);
        this.emitSound('emotePurr');
        this.emitSound('teaPour');
        this.spawnEffect(p.x + 0.5, p.y - 0.35, isCoffee ? '☕ いい香り〜' : '💛 ほっこり〜', '#8c542b');
        return;
      }

      if (p.carry.kind === 'tea') {
        this.placeHangoutTeaOnTable(p, target.tableId, 'tea');
      } else if (p.carry.kind === 'coffee') {
        this.placeHangoutTeaOnTable(p, target.tableId, 'coffee');
      } else if (p.carry.kind === 'pudding') {
        this.placeHangoutTeaOnTable(p, target.tableId, 'pudding', {
          recipeId: p.carry.recipeId,
          name: p.carry.name,
        });
      } else {
        this.sitPlayerAtTable(p, target.tableId);
      }
    }
  }

  private handleHangoutMapClick(p: PlayerEntity, worldX: number, worldY: number): void {
    if (this.babanuki.isActive() && this.babanuki.hasSlot(p.slot)) return;

    const tx = Math.floor(worldX);
    const ty = Math.floor(worldY);
    if (tx < 0 || ty < 0 || tx >= MAP_COLS || ty >= MAP_ROWS) return;

    // If seated and user taps elsewhere, stand up cleanly first!
    if (p.seated) {
      this.standUpPlayer(p, false);
    }

    // 1. Clicking Chef
    if (Math.hypot(worldX - (this.chef.x + 0.5), worldY - (this.chef.y + 0.5)) <= 1.25) {
      if (Math.hypot(p.x - this.chef.x, p.y - this.chef.y) <= 2.35) {
        this.executeHangoutInteraction(p, { kind: 'chef' });
      } else {
        p.path = findPath(this.map.solid, p, { x: Math.round(this.chef.x), y: Math.round(this.chef.y) });
        p.pendingInteractTarget = { kind: 'chef' };
      }
      return;
    }

    // 2. Clicking Mikan source
    if (p.carry.kind === 'empty') {
      for (const src of this.getMikanSources()) {
        if (Math.hypot(worldX - src.x, worldY - src.y) <= 1.15) {
          const approachTiles: GridPoint[] = [
            { x: Math.round(src.x), y: Math.round(src.y) },
            { x: Math.round(src.x) + 1, y: Math.round(src.y) },
            { x: Math.round(src.x), y: Math.round(src.y) - 1 },
            { x: Math.round(src.x), y: Math.round(src.y) + 1 },
          ].filter((pt) => isWalkableTile(this.map.solid, pt.x, pt.y));
          if (approachTiles.length > 0) {
            this.walkAndInteract(p, { kind: 'mikan_source', x: src.x, y: src.y }, approachTiles);
            return;
          }
        }
      }
    }

    // 3. Clicking Tea Bookshelf, Coffee Station, Stove/Oven (Pudding), or Fridge ③ (Pudding Stock)
    for (const st of STATIONS) {
      const clickableInHangout =
        st.type === 'tea_station' ||
        st.type === 'coffee_station' ||
        st.type === 'stove' ||
        st.type === 'oven' ||
        (st.type === 'fridge' &&
          st.fridgeKind === 'event_cake' &&
          (Boolean(this.puddingStock) || p.carry.kind === 'pudding'));
      if (
        clickableInHangout &&
        worldX >= st.x - 0.2 &&
        worldX <= st.x + st.w + 0.2 &&
        worldY >= st.y - 0.2 &&
        worldY <= st.y + st.h + 0.2
      ) {
        this.walkAndInteract(p, { kind: 'station', stationId: st.id }, st.interactTiles);
        return;
      }
    }

    // 4. Clicking any Table / Chair / Sofa
    for (const tbl of TABLES) {
      const inTable =
        worldX >= tbl.x - 0.35 &&
        worldX <= tbl.x + tbl.w + 0.35 &&
        worldY >= tbl.y - 0.85 &&
        worldY <= tbl.y + tbl.h + (tbl.hasSofa ? 1.15 : 0.75);
      if (inTable) {
        this.walkAndInteract(p, { kind: 'table', tableId: tbl.id }, tbl.interactTiles);
        return;
      }
    }

    // 5. Walk freely to floor tile
    p.path = findPath(this.map.solid, p, { x: tx, y: ty });
    p.pendingInteractTarget = null;
  }

  // ---- Hangout Babanuki ("まめなババ抜き") Host-Authoritative Controls ----

  public openBabanuki(slot: PlayerSlot): void {
    if (this.mode !== 'hangout' || this.paused) return;
    const p = this.getPlayerBySlot(slot);
    if (!p || !p.seated) return;

    const tableId = p.seated.tableId;
    const tbl = TABLES.find((t) => t.id === tableId);
    if (!tbl) return;

    // If a finished round is on screen at this table, deal a fresh round!
    if (this.babanuki.isActive() && this.babanuki.getPhase() === 'finished' && this.babanuki.hasSlot(slot)) {
      this.babanuki.playAgain((s) => this.emitSound(s));
      return;
    }

    if (this.babanuki.isActive()) return;

    const activeHumans = this.players.filter((pl) => pl.active);
    const seatedHere = activeHumans.filter((pl) => pl.seated?.tableId === tableId);

    if (activeHumans.length === 1 || seatedHere.length >= 2) {
      // Solo (summon Chef + island cat!) OR 2+ players already sitting at the same table -> start right away!
      const humanInputs = seatedHere.map((pl) => ({
        slot: pl.slot,
        catId: pl.catId,
        name: this.getPlayerDisplayName(pl),
      }));
      this.babanuki.startMatch(tableId, slot, humanInputs, tbl.seats.length, (s) => this.emitSound(s));
      this.syncBabanukiNpcSeats(tableId);
      this.emitToast(`🃏 テーブル${tbl.badge}で「まめなババ抜き」スタート！`);
    } else {
      // Multiplayer with only 1 player seated here -> send gentle room-wide invite!
      this.babanuki.openInvite(tableId, {
        slot: p.slot,
        catId: p.catId,
        name: this.getPlayerDisplayName(p),
      });
      this.emitSound('orderPop');
      this.emitToast(`🃏 ${this.getPlayerDisplayName(p)} がテーブル${tbl.badge}でババ抜きに誘ってるよ！`);
    }
  }

  public joinBabanuki(slot: PlayerSlot): void {
    if (this.mode !== 'hangout' || !this.babanuki.isActive() || this.babanuki.getPhase() !== 'invite') {
      return;
    }
    const p = this.getPlayerBySlot(slot);
    if (!p) return;
    const tableId = this.babanuki.getTableId();
    if (p.seated?.tableId !== tableId) {
      if (p.seated) this.standUpPlayer(p, false);
      if (!this.sitPlayerAtTable(p, tableId)) {
        this.emitToast('🪑 このテーブルは満席みたいにゃ！');
        return;
      }
    }
    if (
      this.babanuki.joinInvite({
        slot: p.slot,
        catId: p.catId,
        name: this.getPlayerDisplayName(p),
      })
    ) {
      this.emitSound('get');
    }
  }

  public startBabanukiNow(slot: PlayerSlot): void {
    if (this.mode !== 'hangout' || !this.babanuki.isActive()) return;
    if (this.babanuki.getPhase() === 'finished' && this.babanuki.hasSlot(slot)) {
      this.babanuki.playAgain((s) => this.emitSound(s));
      return;
    }
    if (this.babanuki.getPhase() !== 'invite' || !this.babanuki.hasSlot(slot)) return;
    const tableId = this.babanuki.getTableId();
    const tbl = TABLES.find((t) => t.id === tableId);
    this.babanuki.startFromInvite(tbl?.seats.length ?? 3, (s) => this.emitSound(s));
    this.syncBabanukiNpcSeats(tableId);
  }

  public drawBabanukiCard(slot: PlayerSlot, cardIndex: number): void {
    if (this.mode !== 'hangout' || !this.babanuki.isActive()) return;
    this.babanuki.humanDrawCard(slot, cardIndex, (s) => this.emitSound(s));
  }

  public leaveBabanuki(slot: PlayerSlot): void {
    if (this.mode !== 'hangout' || !this.babanuki.isActive()) return;
    if (!this.babanuki.hasSlot(slot) && slot !== 1) return;
    this.babanuki.reset();
    this.hangoutNpcCats = [];
    this.emitSound('orderPop');
    this.emitToast('🃏 また今度遊ぼうね♪');
  }

  private syncBabanukiNpcSeats(tableId: number): void {
    this.hangoutNpcCats = [];
    const tbl = TABLES.find((t) => t.id === tableId);
    if (!tbl) return;

    const findFreeSeat = (): number => {
      for (let i = 0; i < tbl.seats.length; i++) {
        if (!this.isSeatOccupied(tableId, i)) return i;
      }
      return 0;
    };

    if (this.babanuki.includesChef()) {
      const idx = findFreeSeat();
      const seat = tbl.seats[idx];
      this.chef.x = seat.x;
      this.chef.y = seat.y;
      this.chef.path = [];
      this.chef.bubbleText = 'ババ抜きよろしくにゃ🃏';
      this.chef.bubbleTimer = 3.0;
    }

    for (const comp of this.babanuki.getNpcCompanions()) {
      const idx = findFreeSeat();
      const seat = tbl.seats[idx];
      this.hangoutNpcCats.push({
        uid: this.nextUid++,
        catId: comp.catId,
        name: comp.name,
        tableId,
        seatIndex: idx,
        x: seat.x,
        y: seat.y,
        facing: seat.facing === 'left' ? -1 : 1,
        animTime: Math.random() * 5,
        bubbleText: 'まぜてにゃ♪',
      });
    }
  }
}

export function getTableDef(tableId: number): TableDef | undefined {
  return TABLES.find((t) => t.id === tableId);
}
