import { getCatSprite } from '../assets/spriteLoader';
import { TABLES } from '../data/mapLayout';
import type {
  BabanukiClientState,
  PlayerEntity,
  PlayerSlot,
} from '../types/game';

export interface BabanukiUiCallbacks {
  onOpen: () => void;
  onJoin: () => void;
  onStartNow: () => void;
  onDrawCard: (cardIndex: number) => void;
  onLeave: () => void;
  onStandUp: () => void;
}

const EMOTE_BADGE_MAP = {
  meow: '🐾 にゃー♪',
  purr: '💛 ごろごろ〜',
  bow: '🙇 ぺこり',
} as const;

/**
 * ほのぼの「まめなババ抜き」2D木目テーブルUI（スマホ横持ち1画面完結・差分再描画）
 * - 追加画像アセット0：既存の透過済み猫イラスト12種をそのままカード絵柄に描画
 * - ババ（ジョーカー）は「💤 おひるねねこ」（島レモン添えSVG）カード
 * - 「負け」表記は一切使わず、「💤 今日ののんびり担当になったにゃ！（おつかれさま〜）」で和やかに決着
 */
export class BabanukiUiController {
  private lastModalKey = '';
  private lastSeatBarKey = '';
  private lastInviteKey = '';

  constructor(private cb: BabanukiUiCallbacks) {
    this.bindStaticEvents();
  }

  private bindStaticEvents(): void {
    const modal = document.getElementById('babanuki-modal');
    modal?.addEventListener('pointerdown', (e) => e.stopPropagation());

    const seatBar = document.getElementById('hangout-seat-bar');
    seatBar?.addEventListener('pointerdown', (e) => e.stopPropagation());

    const inviteBanner = document.getElementById('babanuki-invite-banner');
    inviteBanner?.addEventListener('pointerdown', (e) => e.stopPropagation());

    document.getElementById('btn-open-babanuki')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.cb.onOpen();
    });
    document.getElementById('btn-hangout-standup')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.cb.onStandUp();
    });
    document.getElementById('btn-join-babanuki')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.cb.onJoin();
    });
    document.getElementById('btn-babanuki-leave')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.cb.onLeave();
    });
    document.getElementById('btn-babanuki-start-now')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.cb.onStartNow();
    });
    document.getElementById('btn-babanuki-again')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.cb.onStartNow();
    });
    document.getElementById('btn-babanuki-done')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.cb.onLeave();
    });
  }

  public reset(): void {
    this.lastModalKey = '';
    this.lastSeatBarKey = '';
    this.lastInviteKey = '';
    document.getElementById('babanuki-modal')?.classList.add('hidden');
    document.getElementById('hangout-seat-bar')?.classList.add('hidden');
    document.getElementById('babanuki-invite-banner')?.classList.add('hidden');
  }

  public isOverlayOpen(): boolean {
    const el = document.getElementById('babanuki-modal');
    return Boolean(el && !el.classList.contains('hidden'));
  }

  public update(
    isHangout: boolean,
    babanuki: BabanukiClientState | null,
    localPlayer: PlayerEntity,
    allPlayers: PlayerEntity[],
    localSlot: PlayerSlot
  ): void {
    const seatBar = document.getElementById('hangout-seat-bar');
    const inviteBanner = document.getElementById('babanuki-invite-banner');
    const modal = document.getElementById('babanuki-modal');
    if (!seatBar || !inviteBanner || !modal) return;

    if (!isHangout) {
      if (this.lastModalKey || this.lastSeatBarKey || this.lastInviteKey) {
        this.reset();
      }
      return;
    }

    const amParticipant = Boolean(babanuki?.active && babanuki.myParticipantId);

    // 1. Seated Floating Bar ("🃏 ババ抜きを広げる" + "🚶 席を立つ")
    const showSeatBar = Boolean(localPlayer.seated && !amParticipant);
    const seatBarKey = `${showSeatBar}|${localPlayer.seated?.tableId ?? 0}|${Boolean(babanuki?.active)}`;
    if (seatBarKey !== this.lastSeatBarKey) {
      this.lastSeatBarKey = seatBarKey;
      seatBar.classList.toggle('hidden', !showSeatBar);
      const openBtn = document.getElementById('btn-open-babanuki') as HTMLButtonElement | null;
      if (openBtn && showSeatBar) {
        const otherActive = Boolean(babanuki?.active);
        openBtn.classList.toggle('hidden', otherActive);
      }
    }

    // 2. Room-wide Invite Banner for players NOT yet joined
    const showInviteBanner = Boolean(
      babanuki?.active && babanuki.phase === 'invite' && !amParticipant
    );
    const inviteKey = showInviteBanner
      ? `${babanuki!.tableId}|${babanuki!.hostName}|${babanuki!.participants.length}`
      : '';
    if (inviteKey !== this.lastInviteKey) {
      this.lastInviteKey = inviteKey;
      inviteBanner.classList.toggle('hidden', !showInviteBanner);
      if (showInviteBanner && babanuki) {
        const badge = TABLES.find((t) => t.id === babanuki.tableId)?.badge ?? `${babanuki.tableId}`;
        const txt = document.getElementById('babanuki-invite-text');
        if (txt) {
          txt.textContent = `🃏 ${babanuki.hostName} がテーブル${badge}でババ抜きに誘ってるよ！`;
        }
      }
    }

    // 3. Main 2D Wooden Tabletop Babanuki Overlay (ONLY shown to participants!)
    if (!amParticipant || !babanuki) {
      if (this.lastModalKey !== '') {
        this.lastModalKey = '';
        modal.classList.add('hidden');
      }
      return;
    }

    // Build diff key including active emotes so emote bubbles update immediately without blinking cards!
    const emoteSig = allPlayers
      .map((pl) => `${pl.slot}:${pl.emote ? `${pl.emote.kind}:${pl.emote.seq}` : '-'}`)
      .join(',');
    const modalKey = `${babanuki.seq}|${babanuki.phase}|${babanuki.currentTurnId}|${babanuki.myHand.length}|${emoteSig}`;
    if (modalKey === this.lastModalKey) return;
    this.lastModalKey = modalKey;

    modal.classList.remove('hidden');

    const badge = TABLES.find((t) => t.id === babanuki.tableId)?.badge ?? `${babanuki.tableId}`;
    const titleEl = document.getElementById('babanuki-table-title');
    if (titleEl) titleEl.textContent = `🃏 まめなババ抜き（テーブル${badge}）`;

    const logEl = document.getElementById('babanuki-event-log');
    if (logEl) logEl.textContent = babanuki.lastEventText;

    const invitePanel = document.getElementById('babanuki-phase-invite');
    const playPanel = document.getElementById('babanuki-phase-playing');
    const finishPanel = document.getElementById('babanuki-phase-finished');
    invitePanel?.classList.toggle('hidden', babanuki.phase !== 'invite');
    playPanel?.classList.toggle('hidden', babanuki.phase !== 'playing');
    finishPanel?.classList.toggle('hidden', babanuki.phase !== 'finished');

    const emoteBySlot = new Map<PlayerSlot, string>();
    for (const pl of allPlayers) {
      if (pl.emote && pl.emote.remainingSec > 0) {
        emoteBySlot.set(pl.slot, EMOTE_BADGE_MAP[pl.emote.kind]);
      }
    }

    if (babanuki.phase === 'invite') {
      this.renderInvitePhase(babanuki, emoteBySlot, localSlot);
    } else if (babanuki.phase === 'playing') {
      this.renderPlayingPhase(babanuki, emoteBySlot);
    } else if (babanuki.phase === 'finished') {
      this.renderFinishedPhase(babanuki);
    }
  }

  private renderInvitePhase(
    babanuki: BabanukiClientState,
    emoteBySlot: Map<PlayerSlot, string>,
    localSlot: PlayerSlot
  ): void {
    const membersEl = document.getElementById('babanuki-invite-members');
    if (membersEl) {
      membersEl.innerHTML = '';
      for (const p of babanuki.participants) {
        const chip = document.createElement('div');
        chip.className = 'baba-invite-chip';
        const c = document.createElement('canvas');
        c.width = 46;
        c.height = 46;
        this.drawCatOnCanvas(c, p.catId, 3);
        const nm = document.createElement('span');
        nm.textContent = p.name;
        chip.append(c, nm);
        if (p.slot && emoteBySlot.has(p.slot)) {
          const em = document.createElement('span');
          em.className = 'baba-emote-pop';
          em.textContent = emoteBySlot.get(p.slot)!;
          chip.appendChild(em);
        }
        membersEl.appendChild(chip);
      }
    }

    const startBtn = document.getElementById('btn-babanuki-start-now') as HTMLButtonElement | null;
    if (startBtn) {
      const canStart = babanuki.hostSlot === localSlot || localSlot === 1;
      startBtn.classList.toggle('hidden', !canStart);
      startBtn.textContent =
        babanuki.participants.length >= 2
          ? `🃏 この ${babanuki.participants.length}人でスタート！`
          : '🃏 島ねこも呼んでスタート！';
    }
  }

  private renderPlayingPhase(
    babanuki: BabanukiClientState,
    emoteBySlot: Map<PlayerSlot, string>
  ): void {
    const isMyTurn = babanuki.currentTurnId === babanuki.myParticipantId;
    const turnBanner = document.getElementById('babanuki-turn-banner');
    if (turnBanner) {
      const cur = babanuki.participants.find((p) => p.id === babanuki.currentTurnId);
      const tgt = babanuki.participants.find((p) => p.id === babanuki.drawTargetId);
      if (isMyTurn && tgt) {
        turnBanner.textContent = `✨ あなたの番！ ${tgt.name} の裏向きカードを1枚タップしてね`;
        turnBanner.className = 'baba-turn-banner is-my-turn';
      } else if (cur) {
        turnBanner.textContent = `🐾 ${cur.name} がカードを選んでいるにゃ…`;
        turnBanner.className = 'baba-turn-banner';
      } else {
        turnBanner.textContent = '';
      }
    }

    // Opponents row (strictly face-down card backs only!)
    const oppsEl = document.getElementById('babanuki-opponents');
    if (oppsEl) {
      oppsEl.innerHTML = '';
      const others = babanuki.participants.filter((p) => p.id !== babanuki.myParticipantId);
      for (const opp of others) {
        const isDrawTarget = isMyTurn && babanuki.drawTargetId === opp.id && opp.cardCount > 0;
        const isThinking = babanuki.currentTurnId === opp.id;

        const box = document.createElement('div');
        box.className = `baba-opp-card ${isDrawTarget ? 'is-draw-target' : ''} ${isThinking ? 'is-thinking' : ''} ${opp.finishedRank ? 'is-done' : ''}`;

        const head = document.createElement('div');
        head.className = 'baba-opp-head';

        const avatar = document.createElement('canvas');
        avatar.width = 36;
        avatar.height = 36;
        this.drawCatOnCanvas(avatar, opp.catId, 2);

        const meta = document.createElement('div');
        meta.className = 'baba-opp-meta';
        const nm = document.createElement('strong');
        nm.textContent = opp.name;
        const cnt = document.createElement('span');
        cnt.textContent = opp.finishedRank ? '✨ あがり♪' : `残り ${opp.cardCount}枚`;
        meta.append(nm, cnt);
        head.append(avatar, meta);

        if (opp.slot && emoteBySlot.has(opp.slot)) {
          const em = document.createElement('span');
          em.className = 'baba-emote-pop';
          em.textContent = emoteBySlot.get(opp.slot)!;
          head.appendChild(em);
        }

        const fan = document.createElement('div');
        fan.className = 'baba-opp-fan';
        if (opp.cardCount === 0) {
          const doneTag = document.createElement('span');
          doneTag.className = 'baba-done-pill';
          doneTag.textContent = '🌸 ぬけたよ♪';
          fan.appendChild(doneTag);
        } else {
          for (let i = 0; i < opp.cardCount; i++) {
            const backBtn = document.createElement('button');
            backBtn.type = 'button';
            backBtn.className = `baba-card-back ${isDrawTarget ? 'is-pickable' : ''}`;
            backBtn.disabled = !isDrawTarget;
            backBtn.innerHTML = `<span class="bcb-paw">🐾</span>`;
            if (isDrawTarget) {
              backBtn.title = `${opp.name} の ${i + 1}枚目を引く`;
              const idx = i;
              backBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.cb.onDrawCard(idx);
              });
            }
            fan.appendChild(backBtn);
          }
        }

        box.append(head, fan);
        oppsEl.appendChild(box);
      }
    }

    // My own hand (face-up cat illustrations + cute "💤 おひるねねこ" Baba card)
    const handEl = document.getElementById('babanuki-my-hand');
    const handCountEl = document.getElementById('babanuki-my-hand-count');
    const me = babanuki.participants.find((p) => p.id === babanuki.myParticipantId);
    if (handCountEl) {
      const myEmote = me?.slot && emoteBySlot.has(me.slot) ? `  ${emoteBySlot.get(me.slot)}` : '';
      handCountEl.textContent = me?.finishedRank
        ? `🌸 あがり！みんなで応援しよう♪${myEmote}`
        : `あなたの手札（${babanuki.myHand.length}枚）${myEmote}`;
    }

    if (handEl) {
      handEl.innerHTML = '';
      if (babanuki.myHand.length === 0) {
        const done = document.createElement('div');
        done.className = 'baba-my-done';
        done.textContent = '✨ 手札がぜんぶ揃ったにゃ！ほかの猫ちゃんを見守ろう♪';
        handEl.appendChild(done);
      } else {
        for (const card of babanuki.myHand) {
          const el = document.createElement('div');
          el.className = `baba-hand-card ${card.kind === 'baba' ? 'is-baba-card' : ''}`;
          if (card.kind === 'baba') {
            el.innerHTML = `
              <span class="bhc-badge baba-badge">ババ</span>
              <div class="bhc-baba-art" aria-hidden="true">💤🍋</div>
              <span class="bhc-name">おひるねねこ</span>
            `;
          } else {
            const c = document.createElement('canvas');
            c.width = 52;
            c.height = 52;
            this.drawCatOnCanvas(c, card.catId, 3);
            const nm = document.createElement('span');
            nm.className = 'bhc-name';
            nm.textContent = card.label;
            el.append(c, nm);
          }
          handEl.appendChild(el);
        }
      }
    }
  }

  private renderFinishedPhase(babanuki: BabanukiClientState): void {
    const canvas = document.getElementById('babanuki-finish-cat') as HTMLCanvasElement | null;
    if (canvas && babanuki.babaHolderCatId) {
      this.drawCatOnCanvas(canvas, babanuki.babaHolderCatId, 4);
    }
    const nameEl = document.getElementById('babanuki-finish-name');
    if (nameEl) {
      nameEl.textContent = `${babanuki.babaHolderName ?? '島ねこ'} が`;
    }
    const msgEl = document.getElementById('babanuki-finish-msg');
    if (msgEl) {
      msgEl.textContent = '💤 今日ののんびり担当になったにゃ！（おつかれさま〜）';
    }
  }

  private drawCatOnCanvas(canvas: HTMLCanvasElement, catId: string, pad = 3): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const sp = getCatSprite(catId);
    if (!sp) return;
    const { bounds } = sp;
    const availW = Math.max(8, canvas.width - pad * 2);
    const availH = Math.max(8, canvas.height - pad * 2);
    const sc = Math.min(availW / bounds.w, availH / bounds.h);
    const dw = bounds.w * sc;
    const dh = bounds.h * sc;
    ctx.drawImage(
      sp.canvas,
      bounds.x,
      bounds.y,
      bounds.w,
      bounds.h,
      (canvas.width - dw) / 2,
      (canvas.height - dh) / 2,
      dw,
      dh
    );
  }
}
