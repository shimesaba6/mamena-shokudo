import { CUSTOMER_CATS, PLAYABLE_CATS } from '../data/cats';
import type { SoundEffectKey } from '../audio/soundEngine';
import type {
  BabanukiCard,
  BabanukiClientState,
  BabanukiParticipantPublic,
  BabanukiResolveStage,
  BabanukiResolveView,
  PlayerSlot,
} from '../types/game';

export interface BabanukiHumanInput {
  slot: PlayerSlot;
  catId: string;
  name: string;
}

interface InternalParticipant {
  id: string;
  slot: PlayerSlot | null;
  isNpc: boolean;
  catId: string;
  name: string;
  hand: BabanukiCard[];
  finishedRank: number | null;
}

interface InternalResolveAction {
  actionId: number;
  stage: BabanukiResolveStage;
  stageTimer: number;
  drawerIdx: number;
  targetIdx: number;
  drawerId: string;
  drawerName: string;
  drawerCatId: string;
  targetId: string;
  targetName: string;
  targetCatId: string;
  pickedCardIndex: number;
  drawnCard: BabanukiCard;
  isPairMatched: boolean;
  matchedPartnerCard: BabanukiCard | null;
  committed: boolean;
  agariNames: string[];
}

export interface BabanukiNpcCompanionInfo {
  catId: string;
  name: string;
}

/**
 * ほのぼの「まめなババ抜き」ホスト権限エンジン（演出フェーズ resolving 付き）
 * - カード選択 → 演出フェーズ（reveal → move → outcome [→ agari]）→ 次の手番 のステップ制
 * - 演出中は入力をロックして連打・二重引きを防止
 * - buildClientView(forSlot) で閲覧者の立場（引いた本人／引かれた本人／第3者）に応じて
 *   厳密にカード表裏・機密情報を出し分けて同期する
 */
export class BabanukiEngine {
  private active = false;
  private phase: 'invite' | 'playing' | 'finished' = 'invite';
  private tableId = 3;
  private hostSlot: PlayerSlot = 1;
  private hostName = '1P';
  private participants: InternalParticipant[] = [];
  private currentTurnIdx = 0;
  private nextFinishRank = 1;
  private npcThinkTimer = 0;
  private resolveAction: InternalResolveAction | null = null;
  private newCardHighlights = new Map<string, { uid: number; remainingSec: number }>();
  private lastEventText = '';
  private lastMatchedCatId: string | null = null;
  private lastMatchedLabel: string | null = null;
  private babaHolderId: string | null = null;
  private babaHolderName: string | null = null;
  private babaHolderCatId: string | null = null;
  private seq = 1;
  private nextCardUid = 1;
  private nextActionId = 1;

  public isActive(): boolean {
    return this.active;
  }

  public getPhase(): 'invite' | 'playing' | 'finished' {
    return this.phase;
  }

  public getTableId(): number {
    return this.tableId;
  }

  public hasSlot(slot: PlayerSlot): boolean {
    return this.participants.some((p) => p.slot === slot);
  }

  public getNpcCompanions(): BabanukiNpcCompanionInfo[] {
    return this.participants
      .filter((p) => p.isNpc && p.catId !== 'chef')
      .map((p) => ({ catId: p.catId, name: p.name }));
  }

  public includesChef(): boolean {
    return this.participants.some((p) => p.isNpc && p.catId === 'chef');
  }

  public reset(): void {
    this.active = false;
    this.phase = 'invite';
    this.participants = [];
    this.currentTurnIdx = 0;
    this.nextFinishRank = 1;
    this.npcThinkTimer = 0;
    this.resolveAction = null;
    this.newCardHighlights.clear();
    this.lastEventText = '';
    this.lastMatchedCatId = null;
    this.lastMatchedLabel = null;
    this.babaHolderId = null;
    this.babaHolderName = null;
    this.babaHolderCatId = null;
    this.seq++;
  }

  /** マルチプレイで1人だけ座っている状態から「ババ抜きを広げる」を押したときの穏やかなお誘い状態 */
  public openInvite(tableId: number, starter: BabanukiHumanInput): void {
    this.reset();
    this.active = true;
    this.phase = 'invite';
    this.tableId = tableId;
    this.hostSlot = starter.slot;
    this.hostName = starter.name;
    this.participants = [
      {
        id: `p${starter.slot}`,
        slot: starter.slot,
        isNpc: false,
        catId: starter.catId,
        name: starter.name,
        hand: [],
        finishedRank: null,
      },
    ];
    this.lastEventText = `${starter.name} がテーブルにトランプを広げたよ♪ みんなで遊ぼう！`;
    this.seq++;
  }

  /** お誘い中に他プレイヤーが参加する */
  public joinInvite(player: BabanukiHumanInput): boolean {
    if (!this.active || this.phase !== 'invite') return false;
    if (this.participants.length >= 4) return false;
    if (this.participants.some((p) => p.slot === player.slot)) return true;
    this.participants.push({
      id: `p${player.slot}`,
      slot: player.slot,
      isNpc: false,
      catId: player.catId,
      name: player.name,
      hand: [],
      finishedRank: null,
    });
    this.lastEventText = `${player.name} がテーブルに参加したにゃ！`;
    this.seq++;
    return true;
  }

  /** ゲーム開始＆配布（1人プレイ時は料理長＋島ねこNPCを自動で相席させる） */
  public startMatch(
    tableId: number,
    hostSlot: PlayerSlot,
    humans: BabanukiHumanInput[],
    maxSeatsAtTable: number,
    emitSound: (key: SoundEffectKey) => void
  ): void {
    const uniqueHumans: BabanukiHumanInput[] = [];
    for (const h of humans) {
      if (!uniqueHumans.some((u) => u.slot === h.slot)) {
        uniqueHumans.push(h);
      }
    }
    if (uniqueHumans.length === 0) return;

    this.reset();
    this.active = true;
    this.phase = 'playing';
    this.tableId = tableId;
    this.hostSlot = hostSlot;
    this.hostName = uniqueHumans.find((h) => h.slot === hostSlot)?.name ?? uniqueHumans[0].name;

    for (const h of uniqueHumans.slice(0, 4)) {
      this.participants.push({
        id: `p${h.slot}`,
        slot: h.slot,
        isNpc: false,
        catId: h.catId,
        name: h.name,
        hand: [],
        finishedRank: null,
      });
    }

    if (this.participants.length < 2) {
      const targetTotal = Math.min(4, Math.max(3, Math.min(maxSeatsAtTable, 3)));
      this.participants.push({
        id: 'npc-chef',
        slot: null,
        isNpc: true,
        catId: 'chef',
        name: '料理長',
        hand: [],
        finishedRank: null,
      });

      const usedCats = new Set(this.participants.map((p) => p.catId));
      const pool = [...CUSTOMER_CATS]
        .filter((c) => !usedCats.has(c.id))
        .sort(() => Math.random() - 0.5);

      let npcIdx = 1;
      while (this.participants.length < targetTotal && pool.length > 0) {
        const picked = pool.shift()!;
        this.participants.push({
          id: `npc-${npcIdx++}`,
          slot: null,
          isNpc: true,
          catId: picked.id,
          name: picked.name,
          hand: [],
          finishedRank: null,
        });
      }
    }

    this.dealCards(emitSound);
  }

  public startFromInvite(
    maxSeatsAtTable: number,
    emitSound: (key: SoundEffectKey) => void
  ): void {
    if (!this.active || this.phase !== 'invite') return;
    const humans: BabanukiHumanInput[] = this.participants
      .filter((p) => !p.isNpc && p.slot !== null)
      .map((p) => ({ slot: p.slot!, catId: p.catId, name: p.name }));
    this.startMatch(this.tableId, this.hostSlot, humans, maxSeatsAtTable, emitSound);
  }

  public playAgain(emitSound: (key: SoundEffectKey) => void): void {
    if (!this.active || this.participants.length < 2) return;
    this.phase = 'playing';
    this.nextFinishRank = 1;
    this.resolveAction = null;
    this.newCardHighlights.clear();
    this.babaHolderId = null;
    this.babaHolderName = null;
    this.babaHolderCatId = null;
    this.lastMatchedCatId = null;
    this.lastMatchedLabel = null;
    for (const p of this.participants) {
      p.hand = [];
      p.finishedRank = null;
    }
    this.dealCards(emitSound);
  }

  private dealCards(emitSound: (key: SoundEffectKey) => void): void {
    const pairCount = this.participants.length >= 4 ? 8 : 7;
    const chosenCats = [...PLAYABLE_CATS]
      .sort(() => Math.random() - 0.5)
      .slice(0, pairCount);

    const deck: BabanukiCard[] = [];
    for (const cat of chosenCats) {
      deck.push({ uid: this.nextCardUid++, kind: 'cat', catId: cat.id, label: cat.name });
      deck.push({ uid: this.nextCardUid++, kind: 'cat', catId: cat.id, label: cat.name });
    }
    deck.push({ uid: this.nextCardUid++, kind: 'baba', label: 'おひるねねこ' });

    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }

    const count = this.participants.length;
    const startDealOffset = Math.floor(Math.random() * count);
    deck.forEach((card, i) => {
      this.participants[(startDealOffset + i) % count].hand.push(card);
    });

    let initialPairs = 0;
    for (const p of this.participants) {
      const removed = this.stripPairs(p.hand);
      initialPairs += removed.length;
      this.shuffleHand(p.hand);
      if (p.hand.length === 0) {
        p.finishedRank = this.nextFinishRank++;
      }
    }

    const activeIndices = this.participants
      .map((p, idx) => (p.hand.length > 0 ? idx : -1))
      .filter((idx) => idx >= 0);

    if (activeIndices.length <= 1) {
      this.finishWithLastHolder(emitSound);
      return;
    }

    const firstHuman = activeIndices.find((idx) => !this.participants[idx].isNpc);
    this.currentTurnIdx = firstHuman !== undefined ? firstHuman : activeIndices[0];
    this.npcThinkTimer = this.participants[this.currentTurnIdx].isNpc ? 0.75 : 0;
    this.resolveAction = null;
    this.newCardHighlights.clear();
    this.lastMatchedCatId = null;
    this.lastMatchedLabel = null;
    this.lastEventText =
      initialPairs > 0
        ? `最初のペアを ${initialPairs}組 捨てたよ♪ ${this.participants[this.currentTurnIdx].name} の番だにゃ！`
        : `カード配り完了！${this.participants[this.currentTurnIdx].name} の番だにゃ♪`;
    emitSound('orderPop');
    this.seq++;
  }

  private stripPairs(hand: BabanukiCard[]): { catId: string; label: string }[] {
    const removed: { catId: string; label: string }[] = [];
    const seen = new Map<string, number>();
    let i = 0;
    while (i < hand.length) {
      const c = hand[i];
      if (c.kind === 'baba') {
        i++;
        continue;
      }
      const prevIdx = seen.get(c.catId);
      if (prevIdx !== undefined) {
        removed.push({ catId: c.catId, label: c.label });
        hand.splice(i, 1);
        hand.splice(prevIdx, 1);
        seen.clear();
        i = 0;
      } else {
        seen.set(c.catId, i);
        i++;
      }
    }
    return removed;
  }

  private shuffleHand(hand: BabanukiCard[]): void {
    for (let i = hand.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [hand[i], hand[j]] = [hand[j], hand[i]];
    }
  }

  private getDrawTargetIndex(drawerIdx: number): number | null {
    const n = this.participants.length;
    for (let step = 1; step < n; step++) {
      const idx = (drawerIdx + step) % n;
      if (this.participants[idx].hand.length > 0) {
        return idx;
      }
    }
    return null;
  }

  private getNextActiveTurnIndex(afterIdx: number): number | null {
    const n = this.participants.length;
    for (let step = 1; step <= n; step++) {
      const idx = (afterIdx + step) % n;
      if (this.participants[idx].hand.length > 0) {
        return idx;
      }
    }
    return null;
  }

  /** 人間プレイヤーが相手の裏向きカード index をタップ（演出中は厳密に入力ロック！） */
  public humanDrawCard(
    slot: PlayerSlot,
    cardIndex: number,
    emitSound: (key: SoundEffectKey) => void
  ): boolean {
    if (!this.active || this.phase !== 'playing') return false;
    if (this.resolveAction !== null) return false; // Input locked during animation!
    const drawer = this.participants[this.currentTurnIdx];
    if (!drawer || drawer.isNpc || drawer.slot !== slot) return false;
    return this.beginResolveDraw(this.currentTurnIdx, cardIndex, emitSound);
  }

  /** 毎フレーム更新：演出ステージタイマー、NEWバッジ寿命、NPC思考タイマーを進行 */
  public update(dt: number, emitSound: (key: SoundEffectKey) => void): void {
    if (!this.active || this.phase !== 'playing') return;

    // 1. Decay "NEW" highlight timers on recently received non-matched cards
    let highlightExpired = false;
    for (const [pid, entry] of this.newCardHighlights.entries()) {
      entry.remainingSec -= dt;
      if (entry.remainingSec <= 0) {
        this.newCardHighlights.delete(pid);
        highlightExpired = true;
      }
    }
    if (highlightExpired) {
      this.seq++;
    }

    // 2. Advance active resolving animation stage (Input locked while active!)
    if (this.resolveAction) {
      this.resolveAction.stageTimer -= dt;
      if (this.resolveAction.stageTimer <= 0) {
        this.advanceResolveStage(emitSound);
      }
      return;
    }

    // 3. Normal Turn Wait (Human waits for tap; NPC thinks ~0.65s then draws)
    const drawer = this.participants[this.currentTurnIdx];
    if (!drawer) return;

    if (drawer.hand.length === 0) {
      const next = this.getNextActiveTurnIndex(this.currentTurnIdx);
      if (next === null) {
        this.finishWithLastHolder(emitSound);
      } else {
        this.currentTurnIdx = next;
        this.npcThinkTimer = this.participants[next].isNpc ? 0.65 : 0;
        this.seq++;
      }
      return;
    }

    if (!drawer.isNpc) return;
    this.npcThinkTimer -= dt;
    if (this.npcThinkTimer <= 0) {
      const targetIdx = this.getDrawTargetIndex(this.currentTurnIdx);
      if (targetIdx === null) {
        this.finishWithLastHolder(emitSound);
        return;
      }
      const targetHandLen = this.participants[targetIdx].hand.length;
      const pick = Math.floor(Math.random() * Math.max(1, targetHandLen));
      this.beginResolveDraw(this.currentTurnIdx, pick, emitSound);
    }
  }

  /** Step 1: Begin 'reveal' stage WITHOUT mutating hands yet so both sides clearly see which card was picked! */
  private beginResolveDraw(
    drawerIdx: number,
    requestedIndex: number,
    emitSound: (key: SoundEffectKey) => void
  ): boolean {
    const drawer = this.participants[drawerIdx];
    const targetIdx = this.getDrawTargetIndex(drawerIdx);
    if (!drawer || targetIdx === null) {
      this.finishWithLastHolder(emitSound);
      return false;
    }
    const target = this.participants[targetIdx];
    if (target.hand.length === 0) return false;

    const safeIdx = Math.max(0, Math.min(target.hand.length - 1, Math.floor(requestedIndex)));
    const drawnCard = { ...target.hand[safeIdx] };

    // Pre-check whether drawer already holds a matching cat card (for smooth glow & outcome!)
    let matchedPartnerCard: BabanukiCard | null = null;
    if (drawnCard.kind === 'cat') {
      const partner = drawer.hand.find((c) => c.kind === 'cat' && c.catId === drawnCard.catId);
      if (partner) {
        matchedPartnerCard = { ...partner };
      }
    }

    const humanInvolved = !drawer.isNpc || !target.isNpc;
    const revealDuration = humanInvolved ? 0.95 : 0.72;

    this.resolveAction = {
      actionId: this.nextActionId++,
      stage: 'reveal',
      stageTimer: revealDuration,
      drawerIdx,
      targetIdx,
      drawerId: drawer.id,
      drawerName: drawer.name,
      drawerCatId: drawer.catId,
      targetId: target.id,
      targetName: target.name,
      targetCatId: target.catId,
      pickedCardIndex: safeIdx,
      drawnCard,
      isPairMatched: matchedPartnerCard !== null,
      matchedPartnerCard,
      committed: false,
      agariNames: [],
    };

    this.lastEventText = `🃏 ${drawer.name} が ${target.name} のカードを1枚引いたよ！`;
    emitSound('orderPop');
    this.seq++;
    return true;
  }

  /** Step 2 -> 3 -> 4: Advance timed animation stages cleanly on Host */
  private advanceResolveStage(emitSound: (key: SoundEffectKey) => void): void {
    const act = this.resolveAction;
    if (!act) return;

    if (act.stage === 'reveal') {
      // Transition to 'move' (card slides out of target's hand toward drawer / center)
      act.stage = 'move';
      act.stageTimer = 0.5;
      this.seq++;
      return;
    }

    if (act.stage === 'move') {
      // Commit hand mutation right as card reaches center/drawer!
      this.commitResolveMutation(act, emitSound);
      act.stage = 'outcome';
      act.stageTimer = act.isPairMatched ? 0.95 : 0.58;
      this.seq++;
      return;
    }

    if (act.stage === 'outcome') {
      if (act.agariNames.length > 0) {
        act.stage = 'agari';
        act.stageTimer = 0.85;
        this.lastEventText = `🎉 ${act.agariNames.join('・')} あがり！おつかれさまにゃ♪`;
        emitSound('dishReadyBell');
        this.seq++;
        return;
      }
      this.finishResolveAndAdvanceTurn(act, emitSound);
      return;
    }

    // stage === 'agari' -> complete!
    this.finishResolveAndAdvanceTurn(act, emitSound);
  }

  private commitResolveMutation(
    act: InternalResolveAction,
    emitSound: (key: SoundEffectKey) => void
  ): void {
    if (act.committed) return;
    act.committed = true;

    const drawer = this.participants[act.drawerIdx];
    const target = this.participants[act.targetIdx];
    if (!drawer || !target) return;

    // Remove the exact picked card from target's hand
    const tIdx = target.hand.findIndex((c) => c.uid === act.drawnCard.uid);
    if (tIdx >= 0) {
      target.hand.splice(tIdx, 1);
    } else if (act.pickedCardIndex < target.hand.length) {
      target.hand.splice(act.pickedCardIndex, 1);
    }

    const newlyFinishedNames: string[] = [];
    if (target.hand.length === 0 && target.finishedRank === null) {
      target.finishedRank = this.nextFinishRank++;
      newlyFinishedNames.push(target.name);
    }

    if (act.isPairMatched && act.matchedPartnerCard) {
      // Remove matching partner from drawer's hand (drawn card + partner discarded as pair!)
      const pIdx = drawer.hand.findIndex((c) => c.uid === act.matchedPartnerCard!.uid);
      if (pIdx >= 0) {
        drawer.hand.splice(pIdx, 1);
      }
      if (act.drawnCard.kind === 'cat') {
        this.lastMatchedCatId = act.drawnCard.catId;
        this.lastMatchedLabel = act.drawnCard.label;
        this.lastEventText = `✨ ${drawer.name} が「${act.drawnCard.label}」ペアを揃えたにゃ！`;
      }
      emitSound('get');
    } else {
      // Insert drawn card into drawer's hand & mark it "NEW" for ~1.6s so drawer spots it immediately!
      if (drawer.isNpc) {
        drawer.hand.push({ ...act.drawnCard });
        this.shuffleHand(drawer.hand);
      } else {
        // Keep human's hand order stable and append clearly so the NEW highlight lands cleanly
        drawer.hand.push({ ...act.drawnCard });
      }
      this.newCardHighlights.set(drawer.id, { uid: act.drawnCard.uid, remainingSec: 1.65 });
      this.lastMatchedCatId = null;
      this.lastMatchedLabel = null;
      this.lastEventText = `🃏 ${drawer.name} の手札にカードが入ったよ`;
    }

    if (drawer.hand.length === 0 && drawer.finishedRank === null) {
      drawer.finishedRank = this.nextFinishRank++;
      newlyFinishedNames.push(drawer.name);
    }

    act.agariNames = newlyFinishedNames;
  }

  private finishResolveAndAdvanceTurn(
    act: InternalResolveAction,
    emitSound: (key: SoundEffectKey) => void
  ): void {
    this.resolveAction = null;

    const remaining = this.participants.filter((p) => p.hand.length > 0);
    if (remaining.length <= 1) {
      this.finishWithLastHolder(emitSound);
      return;
    }

    const nextIdx = this.getNextActiveTurnIndex(act.drawerIdx);
    if (nextIdx === null) {
      this.finishWithLastHolder(emitSound);
      return;
    }

    this.currentTurnIdx = nextIdx;
    const nextP = this.participants[nextIdx];
    this.npcThinkTimer = nextP.isNpc ? 0.65 : 0;
    this.lastEventText = `🐾 次は ${nextP.name} の番だにゃ！`;
    this.seq++;
  }

  private finishWithLastHolder(emitSound: (key: SoundEffectKey) => void): void {
    this.resolveAction = null;
    this.phase = 'finished';
    const holder =
      this.participants.find((p) => p.hand.some((c) => c.kind === 'baba')) ??
      this.participants.find((p) => p.hand.length > 0) ??
      this.participants[0];

    this.babaHolderId = holder?.id ?? null;
    this.babaHolderName = holder?.name ?? '島ねこ';
    this.babaHolderCatId = holder?.catId ?? 'player';
    this.lastEventText = `💤 ${this.babaHolderName} が「今日ののんびり担当」になったにゃ！（おつかれさま〜）`;
    emitSound('resultFanfare');
    emitSound('emotePurr');
    this.seq++;
  }

  public handleSlotDisconnected(slot: PlayerSlot): boolean {
    if (!this.active) return false;
    if (!this.participants.some((p) => p.slot === slot)) return false;
    this.reset();
    return true;
  }

  /**
   * 閲覧者ごとのプライバシー保護ビューを生成：
   * - 引いた本人(Drawer)：引いたカード表向き＋自分のペア相手ハイライト＋手札入りNEW表示
   * - 引かれた本人(Target)：自分の抜かれたカード表向きハイライト＋ババ抜け演出
   * - 第3者(Observer)：引かれたカードは厳密に裏向き（drawnCard: null）、ペア成立時のみ2枚表向き公開！
   */
  public buildClientView(forSlot: PlayerSlot | null): BabanukiClientState | null {
    if (!this.active) return null;

    const publicParticipants: BabanukiParticipantPublic[] = this.participants.map((p) => ({
      id: p.id,
      slot: p.slot,
      isNpc: p.isNpc,
      catId: p.catId,
      name: p.name,
      cardCount: p.hand.length,
      finishedRank: p.finishedRank,
    }));

    const me = forSlot !== null ? this.participants.find((p) => p.slot === forSlot) : null;
    const currentP = this.phase === 'playing' ? this.participants[this.currentTurnIdx] ?? null : null;
    const targetIdx =
      this.phase === 'playing' ? this.getDrawTargetIndex(this.currentTurnIdx) : null;
    const targetP = targetIdx !== null ? this.participants[targetIdx] ?? null : null;

    let resolveView: BabanukiResolveView | null = null;
    if (this.resolveAction) {
      const a = this.resolveAction;
      const isDrawer = Boolean(me && me.id === a.drawerId);
      const isTarget = Boolean(me && me.id === a.targetId);
      const isPublicPair = a.isPairMatched && a.stage === 'outcome';

      const canSeeDrawnCard = isDrawer || isTarget || isPublicPair;
      resolveView = {
        actionId: a.actionId,
        stage: a.stage,
        drawerId: a.drawerId,
        drawerName: a.drawerName,
        drawerCatId: a.drawerCatId,
        targetId: a.targetId,
        targetName: a.targetName,
        targetCatId: a.targetCatId,
        pickedCardIndex: a.pickedCardIndex,
        pickedCardUid: isTarget ? a.drawnCard.uid : null,
        drawnCard: canSeeDrawnCard ? { ...a.drawnCard } : null,
        drawnIsBaba: (isDrawer || isTarget) && a.drawnCard.kind === 'baba',
        isPairMatched: a.isPairMatched,
        matchedCard:
          a.isPairMatched && a.matchedPartnerCard && (isPublicPair || isDrawer)
            ? { ...a.matchedPartnerCard }
            : null,
        matchedPartnerUid: isDrawer && a.matchedPartnerCard ? a.matchedPartnerCard.uid : null,
        agariNames: a.stage === 'agari' ? [...a.agariNames] : [],
      };
    }

    const myHighlight = me ? this.newCardHighlights.get(me.id) : undefined;

    return {
      active: true,
      phase: this.phase,
      tableId: this.tableId,
      hostSlot: this.hostSlot,
      hostName: this.hostName,
      participants: publicParticipants,
      myParticipantId: me?.id ?? null,
      myHand: me ? me.hand.map((c) => ({ ...c })) : [],
      currentTurnId: currentP?.id ?? null,
      drawTargetId: targetP?.id ?? null,
      resolve: resolveView,
      newCardUid: myHighlight ? myHighlight.uid : null,
      lastEventText: this.lastEventText,
      lastMatchedCatId: this.lastMatchedCatId,
      lastMatchedLabel: this.lastMatchedLabel,
      babaHolderId: this.babaHolderId,
      babaHolderName: this.babaHolderName,
      babaHolderCatId: this.babaHolderCatId,
      seq: this.seq,
    };
  }
}
