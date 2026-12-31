import { CUSTOMER_CATS, PLAYABLE_CATS } from '../data/cats';
import type { SoundEffectKey } from '../audio/soundEngine';
import type {
  BabanukiCard,
  BabanukiClientState,
  BabanukiParticipantPublic,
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

export interface BabanukiNpcCompanionInfo {
  catId: string;
  name: string;
}

/**
 * ほのぼの「まめなババ抜き」ホスト権限エンジン（追加アセット0・猫イラスト12種カード構成）
 * - 既存猫イラストから7ペア（14枚）＋ ババ「💤 おひるねねこ」（1枚）＝計15枚でテンポよく数分で決着
 * - 「負け」表現は一切使わず、最後の1人は「💤 今日ののんびり担当になったにゃ！（おつかれさま〜）」と温かく祝福
 * - buildClientView(forSlot) で閲覧者本人の手札のみを公開し、他人のカードは厳密に枚数のみ同期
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
  private lastEventText = '';
  private lastMatchedCatId: string | null = null;
  private lastMatchedLabel: string | null = null;
  private babaHolderId: string | null = null;
  private babaHolderName: string | null = null;
  private babaHolderCatId: string | null = null;
  private seq = 1;
  private nextCardUid = 1;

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
    this.lastEventText = '';
    this.lastMatchedCatId = null;
    this.lastMatchedLabel = null;
    this.babaHolderId = null;
    this.babaHolderName = null;
    this.babaHolderCatId = null;
    this.seq++;
  }

  /**
   * マルチプレイで1人だけ座っている状態から「ババ抜きを広げる」を押したときの穏やかなお誘い状態
   */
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

  /** お誘い中または開始前に他プレイヤーが参加する */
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

  /**
   * ゲーム開始＆配布（1人プレイ時は料理長＋島ねこNPCを自動で相席させる。マルチ2〜4人時はそのまま開始）
   */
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

    // If solo (or only 1 human joined invite), bring Chef + 1 friendly island cat to join!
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

  /** お誘い中メンバー（1人なら料理長＋島ねこ追加）で今すぐ開始する */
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

  /** 同じメンバーでもう1回遊ぶ */
  public playAgain(emitSound: (key: SoundEffectKey) => void): void {
    if (!this.active || this.participants.length < 2) return;
    this.phase = 'playing';
    this.nextFinishRank = 1;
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
    // 7 random cat pairs (14 cards) + 1 Baba card = 15 cards total (brisk, cozy ~1–2 min round!)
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

    // Fisher-Yates shuffle
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }

    // Deal round-robin
    const count = this.participants.length;
    const startDealOffset = Math.floor(Math.random() * count);
    deck.forEach((card, i) => {
      this.participants[(startDealOffset + i) % count].hand.push(card);
    });

    // Auto-discard initial pairs from every participant's hand
    let initialPairs = 0;
    for (const p of this.participants) {
      const removed = this.stripPairs(p.hand);
      initialPairs += removed.length;
      this.shuffleHand(p.hand);
      if (p.hand.length === 0) {
        p.finishedRank = this.nextFinishRank++;
      }
    }

    // Pick first active participant (prefer a human so the game feels responsive right away!)
    const activeIndices = this.participants
      .map((p, idx) => (p.hand.length > 0 ? idx : -1))
      .filter((idx) => idx >= 0);

    if (activeIndices.length <= 1) {
      this.finishWithLastHolder(emitSound);
      return;
    }

    const firstHuman = activeIndices.find((idx) => !this.participants[idx].isNpc);
    this.currentTurnIdx = firstHuman !== undefined ? firstHuman : activeIndices[0];
    this.npcThinkTimer = this.participants[this.currentTurnIdx].isNpc ? 1.1 : 0;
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
        // Remove higher index first, then lower index
        hand.splice(i, 1);
        hand.splice(prevIdx, 1);
        // Rebuild map since indices shifted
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

  /** 人間プレイヤーが相手の裏向きカード index をタップして1枚引く */
  public humanDrawCard(
    slot: PlayerSlot,
    cardIndex: number,
    emitSound: (key: SoundEffectKey) => void
  ): boolean {
    if (!this.active || this.phase !== 'playing') return false;
    const drawer = this.participants[this.currentTurnIdx];
    if (!drawer || drawer.isNpc || drawer.slot !== slot) return false;
    return this.executeDraw(this.currentTurnIdx, cardIndex, emitSound);
  }

  /** NPCターンのゆったり進行 */
  public update(dt: number, emitSound: (key: SoundEffectKey) => void): void {
    if (!this.active || this.phase !== 'playing') return;
    const drawer = this.participants[this.currentTurnIdx];
    if (!drawer) return;

    // Guard against disconnected/empty drawer
    if (drawer.hand.length === 0) {
      const next = this.getNextActiveTurnIndex(this.currentTurnIdx);
      if (next === null) {
        this.finishWithLastHolder(emitSound);
      } else {
        this.currentTurnIdx = next;
        this.npcThinkTimer = this.participants[next].isNpc ? 1.15 : 0;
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
      this.executeDraw(this.currentTurnIdx, pick, emitSound);
    }
  }

  private executeDraw(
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
    const [drawn] = target.hand.splice(safeIdx, 1);

    // Check if target just emptied their hand!
    const newlyFinishedNames: string[] = [];
    if (target.hand.length === 0 && target.finishedRank === null) {
      target.finishedRank = this.nextFinishRank++;
      newlyFinishedNames.push(target.name);
    }

    drawer.hand.push(drawn);
    const matched = this.stripPairs(drawer.hand);
    this.shuffleHand(drawer.hand);

    if (drawer.hand.length === 0 && drawer.finishedRank === null) {
      drawer.finishedRank = this.nextFinishRank++;
      newlyFinishedNames.push(drawer.name);
    }

    if (matched.length > 0) {
      this.lastMatchedCatId = matched[0].catId;
      this.lastMatchedLabel = matched[0].label;
      emitSound('get');
      this.lastEventText = `✨ ${drawer.name} が「${matched[0].label}」ペアを揃えたにゃ！`;
    } else {
      this.lastMatchedCatId = null;
      this.lastMatchedLabel = null;
      emitSound('orderPop');
      this.lastEventText = `🃏 ${drawer.name} が ${target.name} から1枚引いたよ`;
    }

    if (newlyFinishedNames.length > 0) {
      this.lastEventText += `（${newlyFinishedNames.join('・')} あがり♪）`;
    }

    // Check how many participants still hold cards
    const remaining = this.participants.filter((p) => p.hand.length > 0);
    if (remaining.length <= 1) {
      this.finishWithLastHolder(emitSound);
      return true;
    }

    // Advance turn to next active participant clockwise
    const nextIdx = this.getNextActiveTurnIndex(drawerIdx);
    if (nextIdx === null) {
      this.finishWithLastHolder(emitSound);
      return true;
    }
    this.currentTurnIdx = nextIdx;
    this.npcThinkTimer = this.participants[nextIdx].isNpc ? 1.25 : 0;
    this.seq++;
    return true;
  }

  private finishWithLastHolder(emitSound: (key: SoundEffectKey) => void): void {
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

  /**
   * プレイヤー切断時：途中でも詰まらないよう穏やかに終了させる
   */
  public handleSlotDisconnected(slot: PlayerSlot): boolean {
    if (!this.active) return false;
    if (!this.participants.some((p) => p.slot === slot)) return false;
    this.reset();
    return true;
  }

  /**
   * 各閲覧者（1P〜4P）ごとに「本人の手札のみ絵柄付き・他人は裏向き枚数のみ」を返す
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
