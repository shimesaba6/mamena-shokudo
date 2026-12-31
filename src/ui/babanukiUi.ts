import { getCatSprite } from '../assets/spriteLoader';
import { TABLES } from '../data/mapLayout';
import type {
  BabanukiCard,
  BabanukiClientState,
  BabanukiResolveView,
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
 * ほのぼの「まめなババ抜き」2D木目テーブルUI（スマホ横持ち1画面完結・演出アニメーション付き）
 * - カード引き抜きフリップ演出、ババ引きのプルプル揺れ、ペア成立の2枚並び＆キラキラ消去、
 *   手札入り時の NEW ハイライト、相手に引かれたカードの表向き浮き上がり＋吹き出し、第3者裏向き移動、
 *   あがり祝福演出を閲覧者の立場ごとにプライバシー厳守で表示する。
 */
export class BabanukiUiController {
  private lastModalKey = '';
  private lastStageKey = '';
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
    this.lastStageKey = '';
    this.lastSeatBarKey = '';
    this.lastInviteKey = '';
    document.getElementById('babanuki-modal')?.classList.add('hidden');
    document.getElementById('babanuki-stage')?.classList.add('hidden');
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
        this.lastStageKey = '';
        modal.classList.add('hidden');
      }
      return;
    }

    const emoteSig = allPlayers
      .map((pl) => `${pl.slot}:${pl.emote ? `${pl.emote.kind}:${pl.emote.seq}` : '-'}`)
      .join(',');
    const resSig = babanuki.resolve
      ? `${babanuki.resolve.actionId}:${babanuki.resolve.stage}`
      : 'idle';
    const modalKey = `${babanuki.seq}|${babanuki.phase}|${babanuki.currentTurnId}|${babanuki.myHand.length}|${resSig}|${babanuki.newCardUid ?? 0}|${emoteSig}`;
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
      this.hideCenterStage();
      this.renderInvitePhase(babanuki, emoteBySlot, localSlot);
    } else if (babanuki.phase === 'playing') {
      this.renderPlayingPhase(babanuki, emoteBySlot);
    } else if (babanuki.phase === 'finished') {
      this.hideCenterStage();
      this.renderFinishedPhase(babanuki);
    }
  }

  private hideCenterStage(): void {
    if (this.lastStageKey !== '') {
      this.lastStageKey = '';
      const stageEl = document.getElementById('babanuki-stage');
      if (stageEl) {
        stageEl.classList.add('hidden');
        stageEl.innerHTML = '';
      }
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
    const resolve = babanuki.resolve;
    const isResolving = Boolean(resolve);
    const isMyTurn = !isResolving && babanuki.currentTurnId === babanuki.myParticipantId;
    const isDrawer = Boolean(resolve && resolve.drawerId === babanuki.myParticipantId);
    const isTarget = Boolean(resolve && resolve.targetId === babanuki.myParticipantId);

    // 1. Contextual Turn / Action Status Banner
    const turnBanner = document.getElementById('babanuki-turn-banner');
    if (turnBanner) {
      if (resolve) {
        if (resolve.stage === 'agari') {
          turnBanner.textContent = `🎉 ${resolve.agariNames.join('・')} あがり！拍手〜👏`;
          turnBanner.className = 'baba-turn-banner is-agari';
        } else if (resolve.stage === 'outcome' && resolve.isPairMatched && resolve.drawnCard) {
          turnBanner.textContent = `✨ ${resolve.drawerName} が「${resolve.drawnCard.label}」ペア成立！`;
          turnBanner.className = 'baba-turn-banner is-pair';
        } else if (isDrawer && resolve.drawnCard) {
          if (resolve.drawnIsBaba) {
            turnBanner.textContent = '💤 おひるねねこ（ババ）を引いちゃった…！';
            turnBanner.className = 'baba-turn-banner is-baba-alert';
          } else {
            turnBanner.textContent = `🃏 「${resolve.drawnCard.label}」を引いたよ！`;
            turnBanner.className = 'baba-turn-banner is-my-turn';
          }
        } else if (isTarget && resolve.drawnCard) {
          if (resolve.drawnIsBaba) {
            turnBanner.textContent = `✨ ${resolve.drawerName} にババを引いてもらったにゃ！`;
            turnBanner.className = 'baba-turn-banner is-pair';
          } else {
            turnBanner.textContent = `👀 ${resolve.drawerName} に「${resolve.drawnCard.label}」を引かれたよ！`;
            turnBanner.className = 'baba-turn-banner is-pulled-alert';
          }
        } else {
          turnBanner.textContent = `🃏 ${resolve.drawerName} が ${resolve.targetName} から1枚引いているにゃ…`;
          turnBanner.className = 'baba-turn-banner';
        }
      } else {
        const cur = babanuki.participants.find((p) => p.id === babanuki.currentTurnId);
        const tgt = babanuki.participants.find((p) => p.id === babanuki.drawTargetId);
        if (isMyTurn && tgt) {
          turnBanner.textContent = `✨ あなたの番！ ${tgt.name} の裏向きカードを1枚タップしてね`;
          turnBanner.className = 'baba-turn-banner is-my-turn';
        } else if (cur) {
          turnBanner.textContent = `🐾 ${cur.name} が考え中にゃ…`;
          turnBanner.className = 'baba-turn-banner';
        } else {
          turnBanner.textContent = '';
          turnBanner.className = 'baba-turn-banner';
        }
      }
    }

    // 2. Opponents row (strictly face-down backs; input locked during resolving!)
    const oppsEl = document.getElementById('babanuki-opponents');
    if (oppsEl) {
      oppsEl.innerHTML = '';
      const others = babanuki.participants.filter((p) => p.id !== babanuki.myParticipantId);
      for (const opp of others) {
        const isDrawTarget =
          isMyTurn && !isResolving && babanuki.drawTargetId === opp.id && opp.cardCount > 0;
        const isThinking = !isResolving && babanuki.currentTurnId === opp.id;
        const isActiveDrawer = Boolean(resolve && resolve.drawerId === opp.id);
        const isActiveTarget = Boolean(resolve && resolve.targetId === opp.id);

        const box = document.createElement('div');
        box.className = `baba-opp-card ${isDrawTarget ? 'is-draw-target' : ''} ${isThinking || isActiveDrawer ? 'is-thinking' : ''} ${opp.finishedRank ? 'is-done' : ''}`;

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
            let extraCls = '';
            if (isActiveTarget && resolve && i === resolve.pickedCardIndex) {
              if (resolve.stage === 'reveal') extraCls = ' is-opp-pulled';
              else if (resolve.stage === 'move') extraCls = ' is-opp-flying';
            }
            backBtn.className = `baba-card-back ${isDrawTarget ? 'is-pickable' : ''}${extraCls}`;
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

    // 3. Animated Center Stage Overlay (rebuilt ONLY on actionId/stage change so CSS animations never stutter!)
    this.renderCenterStage(babanuki, resolve, isDrawer, isTarget);

    // 4. My Own Hand (with Pulled-Card Highlight + Speech Tag, Match-Partner Glow, and NEW Badge!)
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
          const isMyPulledReveal = Boolean(
            isTarget &&
              resolve &&
              resolve.stage === 'reveal' &&
              card.uid === resolve.pickedCardUid
          );
          const isMyPulledMove = Boolean(
            isTarget &&
              resolve &&
              resolve.stage === 'move' &&
              card.uid === resolve.pickedCardUid
          );
          const isMyMatchPartner = Boolean(
            isDrawer &&
              resolve &&
              (resolve.stage === 'reveal' || resolve.stage === 'move') &&
              resolve.isPairMatched &&
              card.uid === resolve.matchedPartnerUid
          );
          const isNewCard = Boolean(!isResolving || resolve?.stage === 'outcome') &&
            babanuki.newCardUid === card.uid;

          const cardEl = this.createFaceUpCardEl(card, 'baba-hand-card');
          if (isMyPulledReveal) {
            cardEl.classList.add('is-my-pulled');
            if (resolve?.drawnIsBaba) cardEl.classList.add('is-baba-escaped');
            const tag = document.createElement('span');
            tag.className = `baba-pulled-tag ${resolve?.drawnIsBaba ? 'is-escaped' : ''}`;
            tag.textContent = resolve?.drawnIsBaba
              ? '✨ ババがぬけた〜！'
              : `${resolve?.drawerName ?? '相手'}に引かれた！`;
            cardEl.appendChild(tag);
          } else if (isMyPulledMove) {
            cardEl.classList.add('is-my-flying-out');
          } else if (isMyMatchPartner) {
            cardEl.classList.add('is-match-partner');
            const tag = document.createElement('span');
            tag.className = 'baba-partner-tag';
            tag.textContent = '✨ ペア！';
            cardEl.appendChild(tag);
          }

          if (isNewCard) {
            cardEl.classList.add('is-new-card');
            if (resolve?.stage === 'outcome') {
              cardEl.classList.add('anim-new-settle');
            }
            const nb = document.createElement('span');
            nb.className = 'bhc-new-badge';
            nb.textContent = 'NEW';
            cardEl.appendChild(nb);
          }

          handEl.appendChild(cardEl);
        }
      }
    }
  }

  private renderCenterStage(
    _babanuki: BabanukiClientState,
    resolve: BabanukiResolveView | null,
    isDrawer: boolean,
    isTarget: boolean
  ): void {
    const stageEl = document.getElementById('babanuki-stage');
    if (!stageEl) return;

    if (!resolve) {
      this.hideCenterStage();
      return;
    }

    const stageKey = `${resolve.actionId}|${resolve.stage}|${isDrawer ? 'D' : isTarget ? 'T' : 'O'}`;
    if (stageKey === this.lastStageKey) return;
    this.lastStageKey = stageKey;

    stageEl.innerHTML = '';

    // Stage 4: Agari Celebration (visible to everyone!)
    if (resolve.stage === 'agari' && resolve.agariNames.length > 0) {
      stageEl.classList.remove('hidden');
      const wrap = document.createElement('div');
      wrap.className = 'baba-stage-agari anim-pop-in';
      wrap.innerHTML = `
        <span class="bs-sparkles" aria-hidden="true">✨🌸✨</span>
        <strong>🎉 ${resolve.agariNames.join('・')} あがり！</strong>
        <span>手札がぜんぶ揃ったにゃ〜👏</span>
      `;
      stageEl.appendChild(wrap);
      return;
    }

    // Stage 3: Outcome
    if (resolve.stage === 'outcome') {
      if (resolve.isPairMatched && resolve.drawnCard) {
        // Public pair match celebration: 2 matching face-up cards + sparkles!
        stageEl.classList.remove('hidden');
        const wrap = document.createElement('div');
        wrap.className = 'baba-stage-pair anim-pair-burst';

        const badge = document.createElement('div');
        badge.className = 'bs-pair-badge';
        badge.textContent = isDrawer
          ? `✨ ペア成立！（${resolve.drawnCard.label}）`
          : `✨ ${resolve.drawerName} がペアを揃えたよ！`;

        const row = document.createElement('div');
        row.className = 'bs-pair-cards';
        const c1 = this.createFaceUpCardEl(resolve.drawnCard, 'baba-stage-card is-pair-left');
        const c2 = this.createFaceUpCardEl(
          resolve.matchedCard ?? resolve.drawnCard,
          'baba-stage-card is-pair-right'
        );
        row.append(c1, c2);

        const sparks = document.createElement('div');
        sparks.className = 'bs-sparkle-ring';
        sparks.setAttribute('aria-hidden', 'true');
        sparks.innerHTML = '<span>✨</span><span>⭐</span><span>✨</span><span>💛</span>';

        wrap.append(badge, row, sparks);
        stageEl.appendChild(wrap);
        return;
      }

      // Not matched -> keep center clean so Drawer immediately sees the NEW card in their hand!
      stageEl.classList.add('hidden');
      return;
    }

    // Stage 1 ('reveal') & Stage 2 ('move')
    if (isDrawer && resolve.drawnCard) {
      stageEl.classList.remove('hidden');
      const wrap = document.createElement('div');
      wrap.className = 'baba-stage-reveal';

      if (resolve.stage === 'reveal') {
        const cardEl = this.createFaceUpCardEl(resolve.drawnCard, 'baba-stage-card anim-flip-in');
        if (resolve.drawnIsBaba) {
          cardEl.classList.add('anim-baba-shake');
        }
        const caption = document.createElement('div');
        caption.className = `bs-caption ${resolve.drawnIsBaba ? 'is-baba' : ''}`;
        caption.textContent = resolve.drawnIsBaba
          ? '💤 おひるねねこ（ババ）を引いちゃった…！'
          : `✨ 「${resolve.drawnCard.label}」を引いた！`;
        wrap.append(cardEl, caption);
      } else {
        // stage === 'move' for Drawer
        if (resolve.isPairMatched) {
          const cardEl = this.createFaceUpCardEl(resolve.drawnCard, 'baba-stage-card anim-pulse-gold');
          const caption = document.createElement('div');
          caption.className = 'bs-caption is-pair';
          caption.textContent = '✨ おっ、同じカードがあるにゃ…！';
          wrap.append(cardEl, caption);
        } else {
          const cardEl = this.createFaceUpCardEl(
            resolve.drawnCard,
            'baba-stage-card anim-slide-to-hand'
          );
          const caption = document.createElement('div');
          caption.className = 'bs-caption';
          caption.textContent = '🃏 あなたの手札へ…';
          wrap.append(cardEl, caption);
        }
      }
      stageEl.appendChild(wrap);
      return;
    }

    if (isTarget) {
      // Target's own hand card is dramatically rising face-up in .baba-my-hand!
      // Keep center compact so it never hides the rising hand card.
      if (resolve.stage === 'reveal') {
        stageEl.classList.remove('hidden');
        const pill = document.createElement('div');
        pill.className = `baba-stage-pill anim-pop-in ${resolve.drawnIsBaba ? 'is-escaped' : 'is-pulled'}`;
        pill.textContent = resolve.drawnIsBaba
          ? `✨ ${resolve.drawerName} にババを引いてもらった〜！`
          : `👀 ${resolve.drawerName} に「${resolve.drawnCard?.label ?? ''}」を引かれた！`;
        stageEl.appendChild(pill);
      } else {
        stageEl.classList.remove('hidden');
        const pill = document.createElement('div');
        pill.className = 'baba-stage-pill anim-fade-up';
        pill.textContent = `🃏 ${resolve.drawerName} のもとへ渡ったよ`;
        stageEl.appendChild(pill);
      }
      return;
    }

    // Third-Party Observer (3-4 player mode, or watching 2 NPCs draw from each other!)
    // STRICTLY face-down card back — zero card identity leak!
    stageEl.classList.remove('hidden');
    const wrap = document.createElement('div');
    wrap.className = 'baba-stage-observer';

    const backCard = document.createElement('div');
    backCard.className = `baba-stage-back ${resolve.stage === 'move' ? 'anim-slide-across' : 'anim-lift-back'}`;
    backCard.innerHTML = '<span>🐾</span>';

    const cap = document.createElement('div');
    cap.className = 'bs-caption';
    cap.textContent = `🃏 ${resolve.targetName} → ${resolve.drawerName}`;

    wrap.append(backCard, cap);
    stageEl.appendChild(wrap);
  }

  private createFaceUpCardEl(card: BabanukiCard, baseClass: string): HTMLDivElement {
    const el = document.createElement('div');
    el.className = `${baseClass} ${card.kind === 'baba' ? 'is-baba-card' : ''}`;
    if (card.kind === 'baba') {
      el.innerHTML = `
        <span class="bhc-badge baba-badge">ババ</span>
        <div class="bhc-baba-art" aria-hidden="true">💤🍋</div>
        <span class="bhc-name">おひるねねこ</span>
      `;
    } else {
      const c = document.createElement('canvas');
      c.width = 56;
      c.height = 56;
      this.drawCatOnCanvas(c, card.catId, 3);
      const nm = document.createElement('span');
      nm.className = 'bhc-name';
      nm.textContent = card.label;
      el.append(c, nm);
    }
    return el;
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
