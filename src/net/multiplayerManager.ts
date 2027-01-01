import Peer, { type DataConnection } from 'peerjs';
import { DEFAULT_PLAYER_CAT_ID, isPlayableCatId } from '../data/cats';
import type { PuddingRecipeId } from '../engine/puddingEngine';
import type {
  CatEmoteKind,
  DailyMenu,
  DifficultyKey,
  EvaluationResult,
  PlayerSlot,
  SeasonalEventMenu,
} from '../types/game';
import { buildRoomPeerId } from './passcode';
import type {
  GuestToHostMsg,
  HostToGuestMsg,
  LobbyMember,
  NetWorldSnapshot,
} from './protocol';

export type NetRole = 'solo' | 'host' | 'guest';

export interface MultiplayerCallbacks {
  onStatus: (text: string, isError?: boolean) => void;
  onLobbyUpdated: (info: {
    role: NetRole;
    mySlot: PlayerSlot;
    passcode: string[];
    difficulty: DifficultyKey;
    members: LobbyMember[];
  }) => void;
  onStartMenu: (
    menu: DailyMenu,
    difficulty: DifficultyKey,
    playerCount: number,
    seasonalEvent: SeasonalEventMenu | null
  ) => void;
  onStartGame: (
    menu: DailyMenu,
    difficulty: DifficultyKey,
    playerCount: number,
    seasonalEvent: SeasonalEventMenu | null
  ) => void;
  onStartHangout: (playerCount: number) => void;
  onWorldState: (state: NetWorldSnapshot) => void;
  onGameResult: (result: EvaluationResult) => void;
  onReturnLobby: () => void;
  onGuestInput: (slot: PlayerSlot, ix: number, iy: number) => void;
  onGuestAction: (slot: PlayerSlot) => void;
  onGuestClick: (slot: PlayerSlot, wx: number, wz: number) => void;
  onGuestRegisterPay: (slot: PlayerSlot, amount: 500 | 800) => void;
  onGuestRegisterClose: (slot: PlayerSlot) => void;
  onGuestEmote: (slot: PlayerSlot, kind: CatEmoteKind) => void;
  onGuestBabanukiOpen: (slot: PlayerSlot) => void;
  onGuestBabanukiJoin: (slot: PlayerSlot) => void;
  onGuestBabanukiStartNow: (slot: PlayerSlot) => void;
  onGuestBabanukiDraw: (slot: PlayerSlot, cardIndex: number) => void;
  onGuestBabanukiLeave: (slot: PlayerSlot) => void;
  onGuestStandUp: (slot: PlayerSlot) => void;
  onGuestFridgePick: (slot: PlayerSlot, pick: 'event' | 'cake' | 'pudding' | 'cancel') => void;
  onGuestPuddingMade: (slot: PlayerSlot, recipeId: PuddingRecipeId, name: string, makerName: string) => void;
  onGuestDisconnected: (slot: PlayerSlot) => void;
  onHostDisconnected: () => void;
}

export class MultiplayerManager {
  public role: NetRole = 'solo';
  public mySlot: PlayerSlot = 1;
  public passcode: string[] = [];
  public difficulty: DifficultyKey = 'normal';

  private peer: Peer | null = null;
  private hostConn: DataConnection | null = null; // Guest -> Host
  private guestConns = new Map<PlayerSlot, DataConnection>(); // Host -> Guests (slots 2, 3, 4)
  private guestLastSeenAt = new Map<PlayerSlot, number>();
  private slotCatIds: Record<PlayerSlot, string> = {
    1: DEFAULT_PLAYER_CAT_ID,
    2: DEFAULT_PLAYER_CAT_ID,
    3: DEFAULT_PLAYER_CAT_ID,
    4: DEFAULT_PLAYER_CAT_ID,
  };
  private myCatId: string = DEFAULT_PLAYER_CAT_ID;
  private heartbeatTimer: number | null = null;
  private joinTimer: number | null = null;
  private lastInputSentAt = 0;
  private lastSentIx = 0;
  private lastSentIy = 0;

  constructor(private cb: MultiplayerCallbacks) {
    // Notify Host immediately when a Guest closes the tab or switches away permanently
    const sendBye = () => {
      if (this.role === 'guest' && this.hostConn?.open) {
        try {
          this.hostConn.send({ type: 'guest_bye' } satisfies GuestToHostMsg);
        } catch {
          // Ignore unload send errors
        }
      }
    };
    window.addEventListener('pagehide', sendBye);
    window.addEventListener('beforeunload', sendBye);
  }

  public isMultiplayer(): boolean {
    return this.role === 'host' || this.role === 'guest';
  }

  public getActiveSlots(): PlayerSlot[] {
    if (this.role === 'solo') return [1];
    const slots: PlayerSlot[] = [1];
    if (this.guestConns.has(2)) slots.push(2);
    if (this.guestConns.has(3)) slots.push(3);
    if (this.guestConns.has(4)) slots.push(4);
    return slots;
  }

  public getSlotCatIds(): Record<PlayerSlot, string> {
    return { ...this.slotCatIds };
  }

  public setLocalCat(catId: string): void {
    const validId = isPlayableCatId(catId) ? catId : DEFAULT_PLAYER_CAT_ID;
    this.myCatId = validId;
    this.slotCatIds[this.mySlot] = validId;
    if (this.role === 'host') {
      this.broadcastLobbyState();
    } else if (this.role === 'guest' && this.hostConn?.open) {
      this.sendToConn(this.hostConn, { type: 'guest_set_cat', catId: validId });
      // Optimistically update local member list right away while Host confirms
      if (this.lastKnownMembers.length >= this.mySlot) {
        this.lastKnownMembers = this.lastKnownMembers.map((m) =>
          m.slot === this.mySlot ? { ...m, catId: validId } : m
        );
        this.cb.onLobbyUpdated({
          role: 'guest',
          mySlot: this.mySlot,
          passcode: this.passcode,
          difficulty: this.difficulty,
          members: this.lastKnownMembers,
        });
      }
    }
  }

  public getMembers(): LobbyMember[] {
    return [
      {
        slot: 1,
        connected: true,
        isHost: true,
        label: '1P（ホスト・赤）',
        catId: this.role === 'host' ? this.slotCatIds[1] : this.lastKnownMembers[0]?.catId ?? DEFAULT_PLAYER_CAT_ID,
      },
      {
        slot: 2,
        connected: this.role === 'host' ? this.guestConns.has(2) : this.lastKnownMembers[1]?.connected ?? false,
        isHost: false,
        label: '2P（ゲスト・青）',
        catId: this.role === 'host' ? this.slotCatIds[2] : this.lastKnownMembers[1]?.catId ?? DEFAULT_PLAYER_CAT_ID,
      },
      {
        slot: 3,
        connected: this.role === 'host' ? this.guestConns.has(3) : this.lastKnownMembers[2]?.connected ?? false,
        isHost: false,
        label: '3P（ゲスト・黄）',
        catId: this.role === 'host' ? this.slotCatIds[3] : this.lastKnownMembers[2]?.catId ?? DEFAULT_PLAYER_CAT_ID,
      },
      {
        slot: 4,
        connected: this.role === 'host' ? this.guestConns.has(4) : this.lastKnownMembers[3]?.connected ?? false,
        isHost: false,
        label: '4P（ゲスト・緑）',
        catId: this.role === 'host' ? this.slotCatIds[4] : this.lastKnownMembers[3]?.catId ?? DEFAULT_PLAYER_CAT_ID,
      },
    ];
  }

  private lastKnownMembers: LobbyMember[] = [];

  /** ホストとして食材あいことばの部屋を作成（最大4人） */
  public createRoom(
    passcode: string[],
    difficulty: DifficultyKey,
    hostCatId: string = DEFAULT_PLAYER_CAT_ID
  ): void {
    this.leaveRoom();
    this.role = 'host';
    this.mySlot = 1;
    this.passcode = [...passcode];
    this.difficulty = difficulty;
    const validHostCat = isPlayableCatId(hostCatId) ? hostCatId : DEFAULT_PLAYER_CAT_ID;
    this.myCatId = validHostCat;
    this.slotCatIds = {
      1: validHostCat,
      2: DEFAULT_PLAYER_CAT_ID,
      3: DEFAULT_PLAYER_CAT_ID,
      4: DEFAULT_PLAYER_CAT_ID,
    };

    const roomId = buildRoomPeerId(passcode);
    this.cb.onStatus('お部屋を準備中にゃ…');

    const peer = new Peer(roomId, { debug: 0 });
    this.peer = peer;

    peer.on('open', () => {
      if (this.peer !== peer) return;
      this.cb.onStatus('お部屋が開きました！同じあいことばを友達に伝えてね');
      this.notifyLobbyLocal();
      this.startHostHeartbeatWatch();
    });

    peer.on('connection', (conn) => {
      if (this.peer !== peer) return;
      conn.on('open', () => {
        // Assign free slot (2, 3, or 4)
        let assigned: PlayerSlot | null = null;
        if (!this.guestConns.has(2)) assigned = 2;
        else if (!this.guestConns.has(3)) assigned = 3;
        else if (!this.guestConns.has(4)) assigned = 4;

        if (!assigned) {
          this.sendToConn(conn, { type: 'room_full' });
          window.setTimeout(() => conn.close(), 300);
          return;
        }

        this.guestConns.set(assigned, conn);
        this.guestLastSeenAt.set(assigned, Date.now());
        this.slotCatIds[assigned] = DEFAULT_PLAYER_CAT_ID;
        const members = this.getMembers();
        this.sendToConn(conn, {
          type: 'welcome',
          assignedSlot: assigned,
          passcode: this.passcode,
          difficulty: this.difficulty,
          members,
        });
        this.broadcastLobbyState();
        this.cb.onStatus(`${assigned}P がお部屋に参加したにゃ！`);

        const handleLeave = () => {
          if (this.guestConns.get(assigned!) === conn) {
            this.guestConns.delete(assigned!);
            this.guestLastSeenAt.delete(assigned!);
            this.slotCatIds[assigned!] = DEFAULT_PLAYER_CAT_ID;
            this.broadcastLobbyState();
            this.cb.onGuestDisconnected(assigned!);
          }
        };

        conn.on('data', (raw) => {
          this.guestLastSeenAt.set(assigned!, Date.now());
          const msg = raw as GuestToHostMsg;
          if (!msg || typeof msg !== 'object') return;
          if (msg.type === 'guest_input') {
            this.cb.onGuestInput(assigned!, msg.ix, msg.iy);
          } else if (msg.type === 'guest_action') {
            this.cb.onGuestAction(assigned!);
          } else if (msg.type === 'guest_click') {
            this.cb.onGuestClick(assigned!, msg.wx, msg.wz);
          } else if (msg.type === 'guest_register_pay') {
            this.cb.onGuestRegisterPay(assigned!, msg.amount);
          } else if (msg.type === 'guest_register_close') {
            this.cb.onGuestRegisterClose(assigned!);
          } else if (msg.type === 'guest_emote') {
            this.cb.onGuestEmote(assigned!, msg.kind);
          } else if (msg.type === 'guest_babanuki_open') {
            this.cb.onGuestBabanukiOpen(assigned!);
          } else if (msg.type === 'guest_babanuki_join') {
            this.cb.onGuestBabanukiJoin(assigned!);
          } else if (msg.type === 'guest_babanuki_start_now') {
            this.cb.onGuestBabanukiStartNow(assigned!);
          } else if (msg.type === 'guest_babanuki_draw') {
            this.cb.onGuestBabanukiDraw(assigned!, msg.cardIndex);
          } else if (msg.type === 'guest_babanuki_leave') {
            this.cb.onGuestBabanukiLeave(assigned!);
          } else if (msg.type === 'guest_stand_up') {
            this.cb.onGuestStandUp(assigned!);
          } else if (msg.type === 'guest_fridge_pick') {
            this.cb.onGuestFridgePick(assigned!, msg.pick);
          } else if (msg.type === 'guest_pudding_made') {
            this.cb.onGuestPuddingMade(assigned!, msg.recipeId, msg.name, msg.makerName);
          } else if (msg.type === 'guest_set_cat') {
            if (isPlayableCatId(msg.catId)) {
              this.slotCatIds[assigned!] = msg.catId;
              this.broadcastLobbyState();
            }
          } else if (msg.type === 'guest_bye') {
            handleLeave();
            try {
              conn.close();
            } catch {
              // Ignore
            }
          }
        });

        conn.on('close', handleLeave);
        conn.on('error', handleLeave);
      });
    });

    peer.on('error', (err) => {
      if (this.peer !== peer) return;
      const errType = (err as { type?: string }).type ?? '';
      if (errType === 'unavailable-id') {
        this.cb.onStatus(
          '同じあいことばのお部屋がすでに開かれています。別の食材3つを選んでみてね',
          true
        );
      } else {
        this.cb.onStatus(
          '通信サーバーへの接続に少し時間がかかっています。もう一度お試しください',
          true
        );
      }
      this.leaveRoom();
    });
  }

  /** ゲストとして同じ食材あいことばの部屋へ参加 */
  public joinRoom(passcode: string[], guestCatId: string = DEFAULT_PLAYER_CAT_ID): void {
    this.leaveRoom();
    this.role = 'guest';
    this.passcode = [...passcode];
    this.myCatId = isPlayableCatId(guestCatId) ? guestCatId : DEFAULT_PLAYER_CAT_ID;

    const targetId = buildRoomPeerId(passcode);
    this.cb.onStatus('同じあいことばのお部屋を探しています…');

    const peer = new Peer({ debug: 0 });
    this.peer = peer;

    this.joinTimer = window.setTimeout(() => {
      if (this.role === 'guest' && (!this.hostConn || !this.hostConn.open)) {
        this.cb.onStatus('同じあいことばの部屋が見つかりませんでした。食材を確認してね', true);
        this.leaveRoom();
      }
    }, 9000);

    peer.on('open', () => {
      if (this.peer !== peer) return;
      // Use standard JSON serialization (avoids BinaryPack undefined->null conversion & mobile WebView stalls)
      const conn = peer.connect(targetId, { reliable: true, serialization: 'json' });
      this.hostConn = conn;

      conn.on('open', () => {
        if (this.joinTimer !== null) {
          window.clearTimeout(this.joinTimer);
          this.joinTimer = null;
        }
        this.startGuestHeartbeatPing();
        // Send saved character choice immediately upon connecting!
        this.sendToConn(conn, { type: 'guest_set_cat', catId: this.myCatId });
        this.cb.onStatus('お部屋に接続しました！メンバー情報を同期中…');
      });

      conn.on('data', (raw) => {
        const msg = raw as HostToGuestMsg;
        if (!msg || typeof msg !== 'object') return;
        this.handleHostMessage(msg);
      });

      const handleDisconnect = () => {
        if (this.hostConn !== conn) return;
        this.clearJoinTimer();
        this.hostConn = null;
        this.cb.onHostDisconnected();
      };
      conn.on('close', handleDisconnect);
      conn.on('error', handleDisconnect);
    });

    peer.on('error', (err) => {
      if (this.peer !== peer) return;
      this.clearJoinTimer();
      const errType = (err as { type?: string }).type ?? '';
      if (errType === 'peer-unavailable') {
        this.cb.onStatus(
          '同じあいことばの部屋が見つかりませんでした。ホストが部屋を開いているか確認してね',
          true
        );
      } else {
        this.cb.onStatus(
          'お部屋への接続に失敗しました。あいことばを確認してもう一度試してね',
          true
        );
      }
      this.leaveRoom();
    });
  }

  private handleHostMessage(msg: HostToGuestMsg): void {
    switch (msg.type) {
      case 'room_full':
        this.cb.onStatus('このお部屋は満員（4/4人）だったにゃ。別のあいことばで遊ぼうね', true);
        this.leaveRoom();
        break;
      case 'welcome':
        this.clearJoinTimer();
        this.mySlot = msg.assignedSlot;
        this.passcode = msg.passcode;
        this.difficulty = msg.difficulty;
        this.lastKnownMembers = msg.members;
        this.slotCatIds[this.mySlot] = this.myCatId;
        if (this.hostConn?.open) {
          this.sendToConn(this.hostConn, { type: 'guest_set_cat', catId: this.myCatId });
        }
        this.cb.onStatus(`${msg.assignedSlot}P として参加しました！キャラを選んで開始を待ってね`);
        this.cb.onLobbyUpdated({
          role: 'guest',
          mySlot: this.mySlot,
          passcode: this.passcode,
          difficulty: this.difficulty,
          members: msg.members.map((m) =>
            m.slot === this.mySlot ? { ...m, catId: this.myCatId } : m
          ),
        });
        break;
      case 'lobby_state':
        this.passcode = msg.passcode;
        this.difficulty = msg.difficulty;
        this.lastKnownMembers = msg.members;
        this.cb.onLobbyUpdated({
          role: 'guest',
          mySlot: this.mySlot,
          passcode: this.passcode,
          difficulty: this.difficulty,
          members: msg.members,
        });
        break;
      case 'start_menu':
        this.cb.onStartMenu(msg.menu, msg.difficulty, msg.playerCount, msg.seasonalEvent ?? null);
        break;
      case 'start_game':
        this.lastSentIx = 0;
        this.lastSentIy = 0;
        this.lastInputSentAt = 0;
        this.cb.onStartGame(msg.menu, msg.difficulty, msg.playerCount, msg.seasonalEvent ?? null);
        break;
      case 'start_hangout':
        this.lastSentIx = 0;
        this.lastSentIy = 0;
        this.lastInputSentAt = 0;
        this.cb.onStartHangout(msg.playerCount);
        break;
      case 'world_state':
        this.cb.onWorldState(msg.state);
        break;
      case 'game_result':
        this.cb.onGameResult(msg.result);
        break;
      case 'return_lobby':
        this.passcode = msg.passcode;
        this.difficulty = msg.difficulty;
        this.lastKnownMembers = msg.members;
        this.cb.onLobbyUpdated({
          role: 'guest',
          mySlot: this.mySlot,
          passcode: this.passcode,
          difficulty: this.difficulty,
          members: msg.members,
        });
        this.cb.onReturnLobby();
        break;
    }
  }

  public setHostDifficulty(diff: DifficultyKey): void {
    if (this.role !== 'host') return;
    this.difficulty = diff;
    this.broadcastLobbyState();
  }

  public broadcastLobbyState(): void {
    if (this.role !== 'host') return;
    const members = this.getMembers();
    this.broadcastToGuests({
      type: 'lobby_state',
      passcode: this.passcode,
      difficulty: this.difficulty,
      members,
    });
    this.notifyLobbyLocal();
  }

  private notifyLobbyLocal(): void {
    this.cb.onLobbyUpdated({
      role: this.role,
      mySlot: this.mySlot,
      passcode: this.passcode,
      difficulty: this.difficulty,
      members: this.getMembers(),
    });
  }

  public broadcastStartMenu(
    menu: DailyMenu,
    difficulty: DifficultyKey,
    seasonalEvent: SeasonalEventMenu | null = null
  ): void {
    if (this.role !== 'host') return;
    this.broadcastToGuests({
      type: 'start_menu',
      menu,
      difficulty,
      playerCount: this.getActiveSlots().length,
      seasonalEvent,
    });
  }

  public broadcastStartGame(
    menu: DailyMenu,
    difficulty: DifficultyKey,
    seasonalEvent: SeasonalEventMenu | null = null
  ): void {
    if (this.role !== 'host') return;
    this.broadcastToGuests({
      type: 'start_game',
      menu,
      difficulty,
      playerCount: this.getActiveSlots().length,
      seasonalEvent,
    });
  }

  public broadcastStartHangout(): void {
    if (this.role !== 'host') return;
    this.broadcastToGuests({
      type: 'start_hangout',
      playerCount: this.getActiveSlots().length,
    });
  }

  public broadcastWorldState(state: NetWorldSnapshot): void {
    if (this.role !== 'host' || this.guestConns.size === 0) return;
    this.broadcastToGuests({ type: 'world_state', state });
  }

  /** Per-slot personalized snapshot broadcast (keeps each Guest's Babanuki hand private!) */
  public broadcastWorldStatesPerSlot(snapshots: Map<PlayerSlot, NetWorldSnapshot>): void {
    if (this.role !== 'host' || this.guestConns.size === 0) return;
    for (const [slot, conn] of this.guestConns.entries()) {
      const state = snapshots.get(slot);
      if (state) {
        this.sendToConn(conn, { type: 'world_state', state });
      }
    }
  }

  public broadcastGameResult(result: EvaluationResult): void {
    if (this.role !== 'host') return;
    this.broadcastToGuests({ type: 'game_result', result });
  }

  public broadcastReturnLobby(): void {
    if (this.role !== 'host') return;
    const members = this.getMembers();
    this.broadcastToGuests({
      type: 'return_lobby',
      passcode: this.passcode,
      difficulty: this.difficulty,
      members,
    });
    this.notifyLobbyLocal();
  }

  /** Guest -> Host: throttled (~25Hz) directional vector + immediate on stop */
  public sendGuestInput(ix: number, iy: number): void {
    if (this.role !== 'guest' || !this.hostConn || !this.hostConn.open) return;
    const now = performance.now();
    const isStop = ix === 0 && iy === 0;
    const wasMoving = this.lastSentIx !== 0 || this.lastSentIy !== 0;
    const changed = Math.abs(ix - this.lastSentIx) > 0.04 || Math.abs(iy - this.lastSentIy) > 0.04;

    if ((isStop && wasMoving) || (changed && now - this.lastInputSentAt >= 38)) {
      this.lastInputSentAt = now;
      this.lastSentIx = ix;
      this.lastSentIy = iy;
      this.sendToConn(this.hostConn, { type: 'guest_input', ix, iy });
    }
  }

  /** Guest -> Host: immediate action press */
  public sendGuestAction(): void {
    if (this.role !== 'guest' || !this.hostConn || !this.hostConn.open) return;
    this.sendToConn(this.hostConn, { type: 'guest_action' });
  }

  /** Guest -> Host: tap/click world destination */
  public sendGuestClick(wx: number, wz: number): void {
    if (this.role !== 'guest' || !this.hostConn || !this.hostConn.open) return;
    this.sendToConn(this.hostConn, { type: 'guest_click', wx, wz });
  }

  /** Guest -> Host: submit 500 or 800 yen register checkout button */
  public sendGuestRegisterPay(amount: 500 | 800): void {
    if (this.role !== 'guest' || !this.hostConn || !this.hostConn.open) return;
    this.sendToConn(this.hostConn, { type: 'guest_register_pay', amount });
  }

  /** Guest -> Host: close register checkout panel */
  public sendGuestRegisterClose(): void {
    if (this.role !== 'guest' || !this.hostConn || !this.hostConn.open) return;
    this.sendToConn(this.hostConn, { type: 'guest_register_close' });
  }

  /** Guest -> Host: cat meow/purr/bow emote action */
  public sendGuestEmote(kind: CatEmoteKind): void {
    if (this.role !== 'guest' || !this.hostConn || !this.hostConn.open) return;
    this.sendToConn(this.hostConn, { type: 'guest_emote', kind });
  }

  public sendGuestBabanukiOpen(): void {
    if (this.role !== 'guest' || !this.hostConn || !this.hostConn.open) return;
    this.sendToConn(this.hostConn, { type: 'guest_babanuki_open' });
  }

  public sendGuestBabanukiJoin(): void {
    if (this.role !== 'guest' || !this.hostConn || !this.hostConn.open) return;
    this.sendToConn(this.hostConn, { type: 'guest_babanuki_join' });
  }

  public sendGuestBabanukiStartNow(): void {
    if (this.role !== 'guest' || !this.hostConn || !this.hostConn.open) return;
    this.sendToConn(this.hostConn, { type: 'guest_babanuki_start_now' });
  }

  public sendGuestBabanukiDraw(cardIndex: number): void {
    if (this.role !== 'guest' || !this.hostConn || !this.hostConn.open) return;
    this.sendToConn(this.hostConn, { type: 'guest_babanuki_draw', cardIndex });
  }

  public sendGuestBabanukiLeave(): void {
    if (this.role !== 'guest' || !this.hostConn || !this.hostConn.open) return;
    this.sendToConn(this.hostConn, { type: 'guest_babanuki_leave' });
  }

  public sendGuestStandUp(): void {
    if (this.role !== 'guest' || !this.hostConn || !this.hostConn.open) return;
    this.sendToConn(this.hostConn, { type: 'guest_stand_up' });
  }

  public sendGuestFridgePick(pick: 'event' | 'cake' | 'pudding' | 'cancel'): void {
    if (this.role !== 'guest' || !this.hostConn || !this.hostConn.open) return;
    this.sendToConn(this.hostConn, { type: 'guest_fridge_pick', pick });
  }

  public sendGuestPuddingMade(recipeId: PuddingRecipeId, name: string, makerName: string): void {
    if (this.role !== 'guest' || !this.hostConn || !this.hostConn.open) return;
    this.sendToConn(this.hostConn, { type: 'guest_pudding_made', recipeId, name, makerName });
  }

  public leaveRoom(): void {
    this.clearJoinTimer();
    this.stopHeartbeat();
    for (const c of this.guestConns.values()) {
      try {
        c.close();
      } catch {
        // Ignore
      }
    }
    this.guestConns.clear();
    this.guestLastSeenAt.clear();
    if (this.hostConn) {
      if (this.role === 'guest' && this.hostConn.open) {
        try {
          this.hostConn.send({ type: 'guest_bye' } satisfies GuestToHostMsg);
        } catch {
          // Ignore
        }
      }
      try {
        this.hostConn.close();
      } catch {
        // Ignore
      }
      this.hostConn = null;
    }
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // Ignore
      }
      this.peer = null;
    }
    this.role = 'solo';
    this.mySlot = 1;
    this.lastKnownMembers = [];
    this.lastSentIx = 0;
    this.lastSentIy = 0;
    this.lastInputSentAt = 0;
  }

  private startGuestHeartbeatPing(): void {
    this.stopHeartbeat();
    this.heartbeatTimer = window.setInterval(() => {
      if (this.role === 'guest' && this.hostConn?.open) {
        this.sendToConn(this.hostConn, { type: 'guest_ping' });
      }
    }, 2500);
  }

  private startHostHeartbeatWatch(): void {
    this.stopHeartbeat();
    this.heartbeatTimer = window.setInterval(() => {
      if (this.role !== 'host') return;
      const now = Date.now();
      for (const [slot, conn] of Array.from(this.guestConns.entries())) {
        const last = this.guestLastSeenAt.get(slot) ?? now;
        if (!conn.open || now - last > 9000) {
          this.guestConns.delete(slot);
          this.guestLastSeenAt.delete(slot);
          this.slotCatIds[slot] = DEFAULT_PLAYER_CAT_ID;
          try {
            conn.close();
          } catch {
            // Ignore
          }
          this.broadcastLobbyState();
          this.cb.onGuestDisconnected(slot);
        }
      }
    }, 2500);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private clearJoinTimer(): void {
    if (this.joinTimer !== null) {
      window.clearTimeout(this.joinTimer);
      this.joinTimer = null;
    }
  }

  private broadcastToGuests(msg: HostToGuestMsg): void {
    for (const conn of this.guestConns.values()) {
      this.sendToConn(conn, msg);
    }
  }

  private sendToConn(conn: DataConnection, msg: HostToGuestMsg | GuestToHostMsg): void {
    if (!conn.open) return;
    // Drop stale play world_state frames if WebRTC send buffer backs up on slower mobile links
    // (NEVER drop 'result' phase snapshots so Guests are guaranteed to receive end-of-shift results!)
    if (msg.type === 'world_state' && msg.state.phase !== 'result') {
      const dc = (conn as unknown as { dataChannel?: RTCDataChannel }).dataChannel;
      if (dc && dc.bufferedAmount > 49152) {
        return;
      }
    }
    try {
      conn.send(msg);
    } catch {
      // Ignore transient send errors
    }
  }
}
