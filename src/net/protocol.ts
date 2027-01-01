import type { SoundEffectKey } from '../audio/soundEngine';
import type { IslandEnvironment } from '../data/islandWeather';
import type { PuddingRecipeId, PuddingStockInfo } from '../engine/puddingEngine';
import type {
  ActiveBroadcastState,
  ActiveRegisterSession,
  BusyAction,
  CafeOrderState,
  CatEmoteKind,
  ChefOrder,
  ChefState,
  CustomerCarryKind,
  CustomerState,
  DailyMenu,
  DifficultyKey,
  EvaluationResult,
  FloatingEffect,
  FridgeRightPrompt,
  GameMode,
  GamePhase,
  HangoutRuntimeState,
  HangoutSeatRef,
  InteractHint,
  KitchenTray,
  MenuChoice,
  OrderMemo,
  PlacedGift,
  PlayerCarryItem,
  PlayerEmoteState,
  PlayerSlot,
  SeasonalEventMenu,
  TableRuntime,
} from '../types/game';

export interface LobbyMember {
  slot: PlayerSlot;
  connected: boolean;
  isHost: boolean;
  label: string;
  catId: string;
}

export interface NetPlayerState {
  slot: PlayerSlot;
  catId: string;
  active: boolean;
  x: number;
  y: number;
  facing: number;
  isMoving: boolean;
  animTime: number;
  carry: PlayerCarryItem;
  memos: OrderMemo[];
  busyAction: BusyAction | null;
  activeHint: InteractHint | null;
  emote: PlayerEmoteState | null;
  seated?: HangoutSeatRef | null;
  speechText?: string | null;
}

export interface NetNeighborState {
  uid: number;
  catId: string;
  giftKind: 'mikan_box' | 'veggie_basket';
  x: number;
  y: number;
  facing: number;
  phase: 'entering' | 'greeting' | 'leaving';
  animTime: number;
  bubbleText: string | null;
}

export interface NetCustomerState {
  uid: number;
  catId: string;
  tableId: number;
  x: number;
  y: number;
  facing: number;
  state: CustomerState;
  menuChoice: MenuChoice | null;
  stateTimer: number;
  animTime: number;
  bubbleText: string | null;
  isWalking: boolean;
  carryKind: CustomerCarryKind;
  isLocalResident: boolean;
  registerLineId: number;
  cafeOrder?: CafeOrderState | null;
}

export interface NetChefState {
  x: number;
  y: number;
  facing: number;
  state: ChefState;
  animTime: number;
  bubbleText: string | null;
  isWalking: boolean;
}

export interface NetWorldSnapshot {
  seq: number;
  mode: GameMode;
  phase: GamePhase;
  elapsedSec: number;
  remainingSec: number;
  makanaiRemainingSec: number;
  clockText: string;
  isLastOrder: boolean;
  paused: boolean;
  finished: boolean;
  mealsServed: number;
  checkoutsCompleted: number;
  totalSalesYen: number;
  localSelfCleanupsCompleted: number;
  playerRegisterMode: boolean;
  registerSession: ActiveRegisterSession | null;
  environment: IslandEnvironment;
  neighborVisitor: NetNeighborState | null;
  placedGifts: PlacedGift[];
  activeBroadcast: ActiveBroadcastState | null;
  activeSeasonalEvent?: SeasonalEventMenu | null;
  fridgeRightPrompt?: FridgeRightPrompt | null;
  puddingStock?: PuddingStockInfo | null;
  hangout?: HangoutRuntimeState | null;
  resultData?: EvaluationResult | null;
  players: NetPlayerState[];
  chef: NetChefState;
  customers: NetCustomerState[];
  tables: TableRuntime[];
  trays: KitchenTray[];
  chefOrders: ChefOrder[];
  effects: FloatingEffect[];
  sounds: SoundEffectKey[];
  toast: string | null;
}

// Host -> Guest messages
export type HostToGuestMsg =
  | { type: 'welcome'; assignedSlot: PlayerSlot; passcode: string[]; difficulty: DifficultyKey; members: LobbyMember[] }
  | { type: 'room_full' }
  | { type: 'lobby_state'; passcode: string[]; difficulty: DifficultyKey; members: LobbyMember[] }
  | { type: 'start_menu'; menu: DailyMenu; difficulty: DifficultyKey; playerCount: number; seasonalEvent?: SeasonalEventMenu | null }
  | { type: 'start_game'; menu: DailyMenu; difficulty: DifficultyKey; playerCount: number; seasonalEvent?: SeasonalEventMenu | null }
  | { type: 'start_hangout'; playerCount: number }
  | { type: 'world_state'; state: NetWorldSnapshot }
  | { type: 'game_result'; result: EvaluationResult }
  | { type: 'return_lobby'; passcode: string[]; difficulty: DifficultyKey; members: LobbyMember[] };

// Guest -> Host messages
export type GuestToHostMsg =
  | { type: 'guest_input'; ix: number; iy: number }
  | { type: 'guest_action' }
  | { type: 'guest_click'; wx: number; wz: number }
  | { type: 'guest_register_pay'; amount: 500 | 800 }
  | { type: 'guest_register_close' }
  | { type: 'guest_emote'; kind: CatEmoteKind }
  | { type: 'guest_set_cat'; catId: string }
  | { type: 'guest_babanuki_open' }
  | { type: 'guest_babanuki_join' }
  | { type: 'guest_babanuki_start_now' }
  | { type: 'guest_babanuki_draw'; cardIndex: number }
  | { type: 'guest_babanuki_leave' }
  | { type: 'guest_stand_up' }
  | { type: 'guest_fridge_pick'; pick: 'event' | 'cake' | 'pudding' | 'cancel' }
  | { type: 'guest_pudding_made'; recipeId: PuddingRecipeId; name: string; makerName: string }
  | { type: 'guest_ping' }
  | { type: 'guest_bye' };
