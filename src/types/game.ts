import type { PuddingRecipeId, PuddingStockInfo } from '../engine/puddingEngine';

export type DifficultyKey = 'easy' | 'normal' | 'hard';

export type GameMode = 'shift' | 'hangout';

export type ScreenId = 'title' | 'lobby' | 'menu' | 'play' | 'result';

export type PlayerSlot = 1 | 2 | 3 | 4;

export const PLAYER_SLOT_COLORS: Record<PlayerSlot, { ring: string; badgeBg: string; label: string }> = {
  1: { ring: '#ef5350', badgeBg: '#d93d38', label: '1P' },
  2: { ring: '#3b82f6', badgeBg: '#2563eb', label: '2P' },
  3: { ring: '#facc15', badgeBg: '#ca8a04', label: '3P' },
  4: { ring: '#22c55e', badgeBg: '#16a34a', label: '4P' },
};

export type MenuChoice = 'A' | 'B' | 'EVENT';

export type SideType = 'salad' | 'kobachi';

export interface SeasonalEventMenu {
  id: string;
  name: string;
  shortName: string;
  icon: string;
  seasonTag: string;
  color: string;
  priceYen: number;
}

export interface CafeOrderState {
  needsCoffee: boolean;
  needsCake: boolean;
  needsPudding?: boolean;
  coffeeServed: boolean;
  cakeServed: boolean;
  puddingServed?: boolean;
  bonusYen: number;
}

export interface FridgeRightPrompt {
  slot: PlayerSlot;
  eventMenu: SeasonalEventMenu | null;
  hasCake: boolean;
  puddingStock: PuddingStockInfo | null;
}

export interface LunchSet {
  choice: MenuChoice;
  mainName: string;
  mainShort: string;
  mainColor: string;
  sideName: string;
  sideShort: string;
  sideType: SideType;
  requiresDressing: boolean;
}

export interface DailyMenu {
  lunchA: LunchSet;
  lunchB: LunchSet;
  soupName: string;
  soupShort: string;
  soupColor: string;
}

export interface DifficultyConfig {
  key: DifficultyKey;
  label: string;
  subtitle: string;
  maxConcurrentGuests: number;
  spawnIntervalMin: number;
  spawnIntervalMax: number;
  initialSpawnDelay: number;
  idleToDistractedSec: number; // お客さんが寝始める／遊び始めるまでの猶予
  chefCookDurationSec: number;
  eatDurationMin: number;
  eatDurationMax: number;
  targetServedForS: number;
  targetServedForA: number;
  targetServedForB: number;
}

export interface CatProfile {
  id: string;
  fileName: string;
  name: string;
  role: 'player' | 'chef' | 'customer';
  playLines: string[];
  happyLines: string[];
  sleepTendency: number; // 0..1 probability of sleeping vs playing when waiting
}

export interface GridPoint {
  x: number;
  y: number;
}

export type StationType =
  | 'table'
  | 'tea_station'
  | 'fridge'
  | 'prep_counter'
  | 'soup_station'
  | 'coffee_station'
  | 'sink'
  | 'dish_cupboard'
  | 'stove'
  | 'oven'
  | 'register'
  | 'bookshelf_decor';

export interface SeatDef {
  x: number; // tile x where cat sits visually
  y: number; // tile y where cat sits visually
  facing: 'up' | 'down' | 'left' | 'right';
}

export interface TableDef {
  id: number; // 1..7
  badge: string; // ①..⑦
  label: string;
  shape: 'rect' | 'round' | 'counter';
  // Solid table tiles
  x: number;
  y: number;
  w: number;
  h: number;
  seats: SeatDef[];
  primarySeatIndex: number;
  // Walkable interaction tiles around table
  interactTiles: GridPoint[];
  hasSofa?: { x: number; y: number; w: number; h: number };
}

export interface StationDef {
  id: string;
  type: StationType;
  label: string;
  subLabel?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  interactTiles: GridPoint[];
  fridgeKind?: 'salad' | 'kobachi' | 'event_cake';
  teaCupCount?: number;
  traySlotIds?: number[];
}

export interface TraySlotDef {
  slotId: number; // 0..6
  x: number; // tile x on prep counter
  y: number; // tile y on prep counter
  interactTiles: GridPoint[];
}

export type PlayerCarryItem =
  | { kind: 'empty' }
  | { kind: 'tea' }
  | { kind: 'mikan'; peelStage: 0 | 1 | 2 }
  | { kind: 'side'; sideType: SideType; label: string }
  | { kind: 'soup'; label: string }
  | { kind: 'tray_ready'; tableId: number; menuChoice: MenuChoice }
  | { kind: 'event_dish'; eventId: string; icon: string; label: string; color: string }
  | { kind: 'coffee' }
  | { kind: 'cake' }
  | { kind: 'cafe_set' }
  | { kind: 'pudding'; recipeId: PuddingRecipeId; name: string }
  | { kind: 'cafe_pudding_set'; recipeId: PuddingRecipeId; name: string }
  | { kind: 'dirty_dishes'; tableId: number; dirtySince: number }
  | { kind: 'clean_dishes'; tableId: number; dirtySince: number };

export interface OrderMemo {
  tableId: number;
  menuChoice: MenuChoice;
  takenAt: number;
  readyToOrderAt: number;
}

export type CustomerCarryKind = 'none' | 'dirty_dishes' | 'clean_dishes';

export type CustomerState =
  | 'entering'
  | 'waiting_tea'
  | 'deciding'
  | 'waiting_order'
  | 'waiting_food'
  | 'sleeping'
  | 'playing'
  | 'waking_up'
  | 'eating'
  | 'waiting_cafe'
  | 'cafe_enjoying'
  | 'self_to_sink'
  | 'self_washing'
  | 'self_to_cupboard'
  | 'walking_to_register'
  | 'waiting_register'
  | 'register_sleeping'
  | 'register_browsing'
  | 'paying'
  | 'leaving';

export interface CustomerEntity {
  uid: number;
  catId: string;
  tableId: number;
  seatIndex: number;
  x: number; // world tile coordinates (float)
  y: number;
  facing: number; // 1 right, -1 left
  state: CustomerState;
  resumeState: 'waiting_tea' | 'waiting_order' | 'waiting_food' | 'waiting_cafe' | 'waiting_register';
  menuChoice: MenuChoice | null;
  cafeOrder: CafeOrderState | null;
  cafeBonusYen: number;
  path: GridPoint[];
  stateTimer: number;
  idleTimer: number; // counts toward sleeping/playing
  animTime: number;
  bubbleText: string | null;
  bubbleTimer: number;
  // Local customer self-cleanup state (Host-authoritative; carryKind synced to Guests!)
  carryKind: CustomerCarryKind;
  hadAnyDistraction: boolean;
  selfCleanupSinkId: 'sink_west_1' | 'sink_west_2' | null;
  selfCleanupWaitTimer: number;
  // 3-player manual register checkout profile (Host-authoritative)
  isLocalResident: boolean;
  registerLineId: number;
  registerArrivedAt: number;
  // Metrics timestamps
  seatedAt: number;
  teaServedAt: number;
  orderReadyAt: number;
  orderTakenAt: number;
  foodServedAt: number;
  registerQueueSlot: number;
  hadDistractionThisWait: boolean;
}

export interface ActiveRegisterSession {
  operatorSlot: PlayerSlot;
  customerUid: number;
  catId: string;
  catName: string;
  isLocalResident: boolean;
  hintIcon: string;
  dialogueLine: string;
  correctionMessage: string | null;
  wrongAttempts: number;
  queueCount: number;
}

export type TraySideState = 'none' | 'salad_undressed' | 'salad_dressed' | 'kobachi_done';

export interface KitchenTray {
  slotId: number;
  tableId: number;
  menuChoice: MenuChoice;
  requiredSide: SideType;
  sideState: TraySideState;
  hasSoup: boolean;
  hasMain: boolean;
  dressingProgress: number; // 0..1
  createdAt: number;
  completedAt: number | null;
}

export type MainOrderStatus = 'queued' | 'cooking' | 'ready_waiting_tray' | 'plated';

export interface ChefOrder {
  orderId: number;
  tableId: number;
  menuChoice: MenuChoice;
  status: MainOrderStatus;
  cookProgress: number; // 0..1
  receivedAt: number;
}

export type ChefState =
  | 'idle'
  | 'walking_to_stove'
  | 'cooking'
  | 'walking_to_tray'
  | 'plating'
  | 'walking_to_register'
  | 'checkout';

export interface ChefEntity {
  x: number;
  y: number;
  facing: number;
  state: ChefState;
  path: GridPoint[];
  activeOrderId: number | null;
  activeCustomerUid: number | null;
  actionTimer: number;
  animTime: number;
  bubbleText: string | null;
  bubbleTimer: number;
}

export type CatEmoteKind = 'meow' | 'purr' | 'bow';

export interface PlayerEmoteState {
  kind: CatEmoteKind;
  remainingSec: number; // counts down from 2.0 -> 0
  seq: number;
}

export type GamePhase = 'play' | 'makanai' | 'result';

export interface PlacedGift {
  id: number;
  kind: 'mikan_box' | 'veggie_basket';
  x: number;
  y: number;
}

export interface NeighborVisitorState {
  uid: number;
  catId: string;
  giftKind: 'mikan_box' | 'veggie_basket';
  spotId: number;
  x: number;
  y: number;
  facing: number;
  phase: 'entering' | 'greeting' | 'leaving';
  timer: number;
  animTime: number;
  bubbleText: string | null;
  path: GridPoint[];
}

export interface ActiveBroadcastState {
  id: number;
  text: string;
  remainingSec: number;
}

export interface HangoutSeatRef {
  tableId: number;
  seatIndex: number;
}

export interface HangoutTableTea {
  id: number;
  tableId: number;
  seatIndex: number;
  x: number;
  y: number;
  kind?: 'tea' | 'coffee' | 'pudding';
  puddingRecipeId?: PuddingRecipeId;
  puddingName?: string;
}

export interface HangoutMikanPeel {
  id: number;
  x: number;
  y: number;
  tableId: number | null;
  remainingSec: number;
}

export interface HangoutNpcCat {
  uid: number;
  catId: string;
  name: string;
  tableId: number;
  seatIndex: number;
  x: number;
  y: number;
  facing: number;
  animTime: number;
  bubbleText: string | null;
}

export type BabanukiCard =
  | { uid: number; kind: 'cat'; catId: string; label: string }
  | { uid: number; kind: 'baba'; label: string };

export interface BabanukiParticipantPublic {
  id: string;
  slot: PlayerSlot | null;
  isNpc: boolean;
  catId: string;
  name: string;
  cardCount: number;
  finishedRank: number | null;
}

export type BabanukiResolveStage = 'reveal' | 'move' | 'outcome' | 'agari';

export interface BabanukiResolveView {
  actionId: number;
  stage: BabanukiResolveStage;
  drawerId: string;
  drawerName: string;
  drawerCatId: string;
  targetId: string;
  targetName: string;
  targetCatId: string;
  pickedCardIndex: number;
  pickedCardUid: number | null; // Only populated when viewer is Target (for stable card highlight)
  drawnCard: BabanukiCard | null; // Only populated when viewer is Drawer, Target, or public pair match!
  drawnIsBaba: boolean; // Only true when viewer is Drawer or Target
  isPairMatched: boolean;
  matchedCard: BabanukiCard | null; // Populated on pair match reveal (or for Drawer)
  matchedPartnerUid: number | null; // Only populated when viewer is Drawer (highlights matching card in hand)
  agariNames: string[];
}

export interface BabanukiClientState {
  active: boolean;
  phase: 'invite' | 'playing' | 'finished';
  tableId: number;
  hostSlot: PlayerSlot;
  hostName: string;
  participants: BabanukiParticipantPublic[];
  myParticipantId: string | null;
  myHand: BabanukiCard[];
  currentTurnId: string | null;
  drawTargetId: string | null;
  resolve: BabanukiResolveView | null;
  newCardUid: number | null;
  lastEventText: string;
  lastMatchedCatId: string | null;
  lastMatchedLabel: string | null;
  babaHolderId: string | null;
  babaHolderName: string | null;
  babaHolderCatId: string | null;
  seq: number;
}

export interface HangoutRuntimeState {
  tableTeas: HangoutTableTea[];
  mikanPeels: HangoutMikanPeel[];
  npcCats: HangoutNpcCat[];
  babanuki: BabanukiClientState | null;
}

export interface PlayerEntity {
  slot: PlayerSlot;
  catId: string;
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  inputX: number;
  inputY: number;
  facing: number;
  animTime: number;
  isMoving: boolean;
  carry: PlayerCarryItem;
  memos: OrderMemo[];
  path: GridPoint[];
  pendingInteractTarget: PendingTarget | null;
  busyAction: BusyAction | null;
  activeHint: InteractHint | null;
  emote: PlayerEmoteState | null;
  emoteCooldown: number;
  footstepAccum: number;
  seated: HangoutSeatRef | null;
  speechText: string | null;
  speechTimer: number;
}

export interface BusyAction {
  kind: 'dressing' | 'washing' | 'pouring_tea' | 'ladling_soup' | 'brewing_coffee';
  targetId: string;
  slotId?: number;
  progress: number; // 0..1
  duration: number;
  x: number;
  y: number;
}

export type PendingTarget =
  | { kind: 'table'; tableId: number }
  | { kind: 'station'; stationId: string; slotId?: number }
  | { kind: 'chef' }
  | { kind: 'mikan_source'; x: number; y: number }
  | { kind: 'self' };

export interface TableRuntime {
  tableId: number;
  occupantUid: number | null;
  dirty: boolean;
  dirtySince: number;
  hasTeaCup: boolean;
  hasServedMeal: boolean;
  servedMenuChoice: MenuChoice | null;
  hasEventDish?: boolean;
  eventDishColor?: string;
  hasCafeCoffee?: boolean;
  hasCafeCake?: boolean;
  hasCafePudding?: boolean;
  cafePuddingRecipeId?: PuddingRecipeId;
}

export interface FloatingEffect {
  id: number;
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  vy: number;
}

export interface GameMetrics {
  teaTimes: number[];
  orderRelayTimes: number[];
  prepCorrectSteps: number;
  prepMistakes: number;
  dressingsCompleted: number;
  soupsLadled: number;
  trayPrepDurations: number[];
  serveTimes: number[];
  sleepCount: number;
  playCount: number;
  wakeCount: number;
  cleanupTimes: number[];
  cleanupCyclesCompleted: number;
  localSelfCleanupsCompleted: number;
  totalGuestsArrived: number;
  mealsServed: number;
  checkoutsCompleted: number;
  playerCheckoutsCompleted: number;
  registerPerfectCount: number;
  registerMistakes: number;
  totalSalesYen: number;
  wasThreePlayerRegisterMode: boolean;
}

export interface CategoryScore {
  key: 'tea' | 'order' | 'prep' | 'serve' | 'cleanup';
  label: string;
  score: number; // 0..100
  metricSummary: string;
  goodQuote: string;
  tipQuote: string;
  hasSamples: boolean;
}

export interface PlayerContribution {
  slot: PlayerSlot;
  catId: string;
  teaServed: number;
  prepSteps: number;
  mealsServed: number;
  cleanupSteps: number;
  registerCheckouts: number;
  wakes: number;
}

export type StaffAwardKey = 'tea' | 'prep' | 'serve' | 'cleanup' | 'register' | 'wake';

export interface StaffAwardWinner {
  slot: PlayerSlot;
  catId: string;
}

export interface StaffAwardItem {
  key: StaffAwardKey;
  icon: string;
  title: string;
  unit: string;
  count: number;
  winners: StaffAwardWinner[];
}

export interface EvaluationResult {
  rank: 'S' | 'A' | 'B' | 'C';
  totalScore: number;
  difficultyKey: DifficultyKey;
  playerCount: number;
  titleName: string;
  titleReason: string;
  chefComment: string;
  headline: string;
  goods: CategoryScore[];
  tips: CategoryScore[];
  allCategories: CategoryScore[];
  metrics: GameMetrics;
  staffAwards?: StaffAwardItem[];
}

export interface InteractHint {
  label: string;
  actionText: string;
  shortIcon?: string;
  shortLabel?: string;
  x: number;
  y: number;
  target: PendingTarget;
  isHoldAction?: boolean;
}
