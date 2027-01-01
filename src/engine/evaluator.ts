import type {
  CategoryScore,
  DifficultyConfig,
  EvaluationResult,
  GameMetrics,
  PlayerContribution,
  StaffAwardItem,
  StaffAwardKey,
} from '../types/game';

function avg(arr: number[]): number {
  if (arr.length === 0) return 0;
  return arr.reduce((sum, v) => sum + v, 0) / arr.length;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function createEmptyMetrics(): GameMetrics {
  return {
    teaTimes: [],
    orderRelayTimes: [],
    prepCorrectSteps: 0,
    prepMistakes: 0,
    dressingsCompleted: 0,
    soupsLadled: 0,
    trayPrepDurations: [],
    serveTimes: [],
    sleepCount: 0,
    playCount: 0,
    wakeCount: 0,
    cleanupTimes: [],
    cleanupCyclesCompleted: 0,
    localSelfCleanupsCompleted: 0,
    totalGuestsArrived: 0,
    mealsServed: 0,
    checkoutsCompleted: 0,
    playerCheckoutsCompleted: 0,
    registerPerfectCount: 0,
    registerMistakes: 0,
    totalSalesYen: 0,
    wasThreePlayerRegisterMode: false,
  };
}

export function evaluateShift(
  metrics: GameMetrics,
  difficulty: DifficultyConfig,
  playerCount = 1,
  contributions: PlayerContribution[] = []
): EvaluationResult {
  // 1. お茶出しの素早さ
  const avgTea = avg(metrics.teaTimes);
  const teaHasSamples = metrics.teaTimes.length > 0;
  const teaScore = teaHasSamples
    ? clamp(Math.round(105 - (avgTea - 4) * 3.8), 35, 100)
    : 45;

  // 2. 注文伺い〜料理長への伝達スピード
  const avgRelay = avg(metrics.orderRelayTimes);
  const orderHasSamples = metrics.orderRelayTimes.length > 0;
  const orderScore = orderHasSamples
    ? clamp(Math.round(105 - (avgRelay - 6) * 3.2), 35, 100)
    : 45;

  // 3. 副菜・ドレッシング・スープ準備の正確さと段取り
  const prepTotal = metrics.prepCorrectSteps + metrics.prepMistakes;
  const prepHasSamples = prepTotal > 0;
  const accuracyRatio = prepHasSamples ? metrics.prepCorrectSteps / prepTotal : 0.7;
  const avgPrep = avg(metrics.trayPrepDurations);
  const speedBonus = metrics.trayPrepDurations.length > 0 ? clamp(100 - (avgPrep - 10) * 2.5, 45, 100) : 70;
  const prepScore = prepHasSamples
    ? clamp(Math.round(accuracyRatio * 65 + speedBonus * 0.35), 35, 100)
    : 45;

  // 4. 配膳スピード＆島ねこ見守り（寝かせ・遊び回数）
  const avgServe = avg(metrics.serveTimes);
  const serveHasSamples = metrics.serveTimes.length > 0;
  const distractionTotal = metrics.sleepCount + metrics.playCount;
  const distractionDeduction = Math.min(28, distractionTotal * 5);
  const serveScore = serveHasSamples
    ? clamp(Math.round(102 - (avgServe - 16) * 1.9 - distractionDeduction), 35, 100)
    : 45;

  // 5. 片付け・洗い場・食器戸棚の効率
  const avgClean = avg(metrics.cleanupTimes);
  const cleanupHasSamples = metrics.cleanupCyclesCompleted > 0;
  const cleanupScore = cleanupHasSamples
    ? clamp(Math.round(105 - (avgClean - 10) * 2.6), 35, 100)
    : metrics.mealsServed > 0
      ? 48
      : 50;

  const categories: CategoryScore[] = [
    {
      key: 'tea',
      label: 'お茶出しの素早さ',
      score: teaScore,
      hasSamples: teaHasSamples,
      metricSummary: teaHasSamples
        ? `平均 ${avgTea.toFixed(1)}秒（${metrics.teaTimes.length}杯提供）`
        : 'まだお茶出し前でした',
      goodQuote:
        'お茶出しがとても早くて、座ったお客さんねこもほっと嬉しそうだったにゃ！本棚2箇所を使い分けられたのも見事だにゃ〜。',
      tipQuote:
        'お客さんが席についたら、近い方の本棚（③の横か⑤の上）からサッとお茶を注いであげると、ぐんと気持ちよくスタートできるにゃよ。',
    },
    {
      key: 'order',
      label: '注文伺い〜厨房への伝達',
      score: orderScore,
      hasSamples: orderHasSamples,
      metricSummary: orderHasSamples
        ? `平均 ${avgRelay.toFixed(1)}秒（${metrics.orderRelayTimes.length}件伝達）`
        : 'まだ注文伝達前でした',
      goodQuote:
        '注文を聞いて厨房へ伝えてくれるテンポが最高だったにゃ！わしもコンロで気持ちよくメインを焼けたにゃ〜。',
      tipQuote:
        'お客さんが注文を決めている間に別テーブルのお茶を出して、まとめて注文メモをわしに渡すと、廊下の往復が減って楽になるにゃよ。',
    },
    {
      key: 'prep',
      label: '副菜・ドレッシング・スープの段取り',
      score: prepScore,
      hasSamples: prepHasSamples,
      metricSummary: prepHasSamples
        ? `正確さ ${Math.round(accuracyRatio * 100)}%（ドレッシング${metrics.dressingsCompleted}回・スープ${metrics.soupsLadled}杯）`
        : 'まだ盛り付け前でした',
      goodQuote:
        '冷蔵庫の副菜も、ドレッシングかけも、調理台のスープ鍋よそいも丁寧で完璧だったにゃ！まさにまめな段取りだにゃ〜。',
      tipQuote:
        'サラダのドレッシングかけとスープよそいを調理台まわりでまとめて済ませておくと、わしがメインをのせた瞬間にすぐ運べるにゃよ。',
    },
    {
      key: 'serve',
      label: '配膳スピードと見守り',
      score: serveScore,
      hasSamples: serveHasSamples,
      metricSummary: serveHasSamples
        ? `平均 ${avgServe.toFixed(1)}秒（ぐうぐう${metrics.sleepCount}回・遊び${metrics.playCount}回）`
        : 'まだ配膳前でした',
      goodQuote:
        distractionTotal === 0
          ? 'お客さんを一度も寝かせずにアツアツのランチを届けられたにゃ！島ねこたちも大満足だにゃ〜。'
          : 'マイペースな島ねこたちにも優しく声をかけて起こして、温かく配膳してくれたにゃ！お店の空気がぽかぽかだったにゃ〜。',
      tipQuote:
        distractionTotal >= 2
          ? `今日は島ねこたちが${distractionTotal}回ほどくつろいで寝たり遊んだりしていたにゃ。声をかけるとすぐ起きるから、おぼんができる前後に様子を見てあげるとさらに安心にゃよ。`
          : '調理台の完成おぼんがキラキラしたら優先して運んであげると、お客さんがアツアツのうちに食べ始められるにゃよ。',
    },
    {
      key: 'cleanup',
      label: '食器回収〜洗い場・戸棚の片付け',
      score: cleanupScore,
      hasSamples: cleanupHasSamples,
      metricSummary: cleanupHasSamples
        ? `平均 ${avgClean.toFixed(1)}秒（${metrics.cleanupCyclesCompleted}回完了）`
        : 'まだ片付け完了前でした',
      goodQuote:
        '食べ終わった食器の回収から洗い場、ステンレス食器戸棚への収納までピカピカだったにゃ！次の席もすぐ案内できたにゃ〜。',
      tipQuote:
        '厨房の西側は「洗い場」と「ステンレス食器戸棚」がすぐ隣同士にゃ！空いたお皿を下げたらそのまま一気に洗って戻すと動線がスッキリするにゃよ。',
    },
  ];

  // Volume factor calibrated to difficulty
  const served = metrics.mealsServed;
  let volumeScore = 50;
  if (served >= difficulty.targetServedForS) volumeScore = 100;
  else if (served >= difficulty.targetServedForA) {
    volumeScore =
      82 +
      ((served - difficulty.targetServedForA) /
        Math.max(1, difficulty.targetServedForS - difficulty.targetServedForA)) *
        18;
  } else if (served >= difficulty.targetServedForB) {
    volumeScore =
      62 +
      ((served - difficulty.targetServedForB) /
        Math.max(1, difficulty.targetServedForA - difficulty.targetServedForB)) *
        20;
  } else {
    volumeScore = 30 + (served / Math.max(1, difficulty.targetServedForB)) * 32;
  }

  const avgCategoryScore = avg(categories.map((c) => c.score));
  // 3-player manual register bonus (rewards team accuracy & checkout handling above Chef auto-checkout)
  let registerBonus = 0;
  if (metrics.playerCheckoutsCompleted > 0) {
    const regAttempts = metrics.playerCheckoutsCompleted + metrics.registerMistakes;
    const regAccuracy = regAttempts > 0 ? metrics.playerCheckoutsCompleted / regAttempts : 1;
    registerBonus = Math.min(8, Math.round(metrics.playerCheckoutsCompleted * 1.6 * regAccuracy));
  }
  const totalScore = clamp(
    Math.round(volumeScore * 0.52 + avgCategoryScore * 0.48) + registerBonus,
    0,
    100
  );

  let rank: 'S' | 'A' | 'B' | 'C';
  let headline: string;
  if (totalScore >= 86 && served >= difficulty.targetServedForA) {
    rank = 'S';
    headline = '大崎下島いちばんのまめな接客だったにゃ！島ねこみんなが笑顔になったにゃ〜✨';
  } else if (totalScore >= 72 && served >= difficulty.targetServedForB) {
    rank = 'A';
    headline = 'とっても温かくて手際のいい営業だったにゃ！お客さんねこも大満足だにゃ♪';
  } else if (totalScore >= 54) {
    rank = 'B';
    headline = 'ほのぼの素敵なランチ営業だったにゃ！この調子で段取りを磨いていこうにゃ〜';
  } else {
    rank = 'C';
    headline = 'まずはのんびりスタートできたにゃ！まめな食堂のペースはすぐ掴めるから大丈夫にゃよ🍵';
  }

  // Pick 1–2 strongest areas & 1–2 areas to improve next
  const sortedDesc = [...categories].sort((a, b) => {
    if (a.hasSamples !== b.hasSamples) return a.hasSamples ? -1 : 1;
    return b.score - a.score;
  });
  const goods = sortedDesc.slice(0, 2);
  const goodKeys = new Set(goods.map((g) => g.key));

  const sortedAsc = [...categories]
    .filter((c) => !goodKeys.has(c.key))
    .sort((a, b) => a.score - b.score);
  const tips = sortedAsc.slice(0, 2);

  // Pick the single best-fitting "称号 (Title)" + crisp 1-line reason + Chef speech bubble!
  const { titleName, titleReason, chefComment } = pickPlayerTitle({
    rank,
    totalScore,
    teaScore,
    orderScore,
    prepScore,
    serveScore,
    cleanupScore,
    accuracyRatio,
    distractionTotal,
    metrics,
  });

  const staffAwards =
    playerCount > 1 && contributions.length > 0
      ? computeStaffAwards(contributions, metrics.wasThreePlayerRegisterMode)
      : undefined;

  return {
    rank,
    totalScore,
    difficultyKey: difficulty.key,
    playerCount: Math.max(1, Math.min(4, playerCount)),
    titleName,
    titleReason,
    chefComment,
    headline,
    goods,
    tips,
    allCategories: categories,
    metrics,
    ...(staffAwards ? { staffAwards } : {}),
  };
}

export function computeStaffAwards(
  contributions: PlayerContribution[],
  includeRegisterAward: boolean
): StaffAwardItem[] {
  const defs: Array<{
    key: StaffAwardKey;
    icon: string;
    title: string;
    unit: string;
    getter: (c: PlayerContribution) => number;
    enabled: boolean;
  }> = [
    {
      key: 'tea',
      icon: '🍵',
      title: 'お茶出しの達人',
      unit: '杯',
      getter: (c) => c.teaServed,
      enabled: true,
    },
    {
      key: 'prep',
      icon: '🥗',
      title: '仕込み・段取り名人',
      unit: '回',
      getter: (c) => c.prepSteps,
      enabled: true,
    },
    {
      key: 'serve',
      icon: '🍽️',
      title: '配膳マスター',
      unit: '食',
      getter: (c) => c.mealsServed,
      enabled: true,
    },
    {
      key: 'cleanup',
      icon: '🧼',
      title: 'ピカピカお片付け王',
      unit: '回',
      getter: (c) => c.cleanupSteps,
      enabled: true,
    },
    {
      key: 'register',
      icon: '💰',
      title: '看板レジねこ',
      unit: '組',
      getter: (c) => c.registerCheckouts,
      enabled: includeRegisterAward,
    },
    {
      key: 'wake',
      icon: '💤',
      title: 'お昼寝起こし隊長',
      unit: '回',
      getter: (c) => c.wakes,
      enabled: true,
    },
  ];

  const awards: StaffAwardItem[] = [];
  for (const def of defs) {
    if (!def.enabled) continue;
    let best = 0;
    for (const c of contributions) {
      const val = def.getter(c);
      if (val > best) best = val;
    }
    // Hide 0-count categories so real player achievements shine!
    if (best <= 0) continue;
    const winners = contributions
      .filter((c) => def.getter(c) === best)
      .sort((a, b) => a.slot - b.slot)
      .map((c) => ({ slot: c.slot, catId: c.catId }));

    awards.push({
      key: def.key,
      icon: def.icon,
      title: def.title,
      unit: def.unit,
      count: best,
      winners,
    });
  }
  return awards;
}

function pickPlayerTitle(ctx: {
  rank: 'S' | 'A' | 'B' | 'C';
  totalScore: number;
  teaScore: number;
  orderScore: number;
  prepScore: number;
  serveScore: number;
  cleanupScore: number;
  accuracyRatio: number;
  distractionTotal: number;
  metrics: GameMetrics;
}): { titleName: string; titleReason: string; chefComment: string } {
  const {
    rank,
    teaScore,
    orderScore,
    prepScore,
    serveScore,
    cleanupScore,
    accuracyRatio,
    distractionTotal,
    metrics,
  } = ctx;

  // 1. Top S-Rank overall titles (with special 3-player register recognition!)
  if (
    metrics.wasThreePlayerRegisterMode &&
    metrics.playerCheckoutsCompleted >= 3 &&
    metrics.registerMistakes === 0
  ) {
    return {
      titleName: '島民の顔なじみマスター',
      titleReason: `地元住民と観光客を完璧に見分けて、全${metrics.playerCheckoutsCompleted}組（¥${metrics.totalSalesYen.toLocaleString()}）のお会計をミスなし達成！`,
      chefComment: '島の顔なじみも旅の人もバッチリ見分けたにゃ！最高のレジさばきだったにゃ✨',
    };
  }
  if (rank === 'S' && distractionTotal === 0 && metrics.cleanupCyclesCompleted >= 2) {
    return {
      titleName: '伝説の看板ねこ',
      titleReason: 'お茶出しから配膳・片付けまで、島ねこ全員を笑顔にした完璧な営業！',
      chefComment: '大崎下島いちばんの名コンビだにゃ！本当にありがとうにゃ〜✨',
    };
  }
  if (
    metrics.wasThreePlayerRegisterMode &&
    metrics.playerCheckoutsCompleted >= 4 &&
    metrics.registerMistakes <= 1
  ) {
    return {
      titleName: 'まめな食堂の看板レジねこ',
      titleReason: `みんなの連携と気持ちいいレジ会計で、売上¥${metrics.totalSalesYen.toLocaleString()}をバッチリ記録！`,
      chefComment: 'わしが調理に集中できたのはレジのみんなのおかげだにゃ〜💰',
    };
  }
  if (rank === 'S') {
    return {
      titleName: 'まめな食堂のエース',
      titleReason: '素早い段取りと温かい接客で、ランチタイムを見事に切り盛り！',
      chefComment: 'あんたがホールにいると安心だにゃ！最高の営業だったにゃ♪',
    };
  }
  if (metrics.wasThreePlayerRegisterMode && metrics.playerCheckoutsCompleted >= 2) {
    const regAttempts = metrics.playerCheckoutsCompleted + metrics.registerMistakes;
    const regAcc = regAttempts > 0 ? metrics.playerCheckoutsCompleted / regAttempts : 1;
    if (regAcc >= 0.75) {
      return {
        titleName: 'ほがらか会計スタッフ',
        titleReason: `島の言葉を聞き分けながら${metrics.playerCheckoutsCompleted}組のお会計を温かくこなしました！`,
        chefComment: 'レジの笑顔が最高だったにゃ！お客さんも嬉しそうに帰っていったにゃよ♪',
      };
    }
    if (metrics.registerMistakes >= 2) {
      return {
        titleName: 'うっかり愛されレジ係',
        titleReason: '地元割でちょっとお茶目なやり取りもありつつ、みんな笑顔でお会計できました！',
        chefComment: '地元のお客さんと笑い合えてほのぼのだったにゃ〜、次は一発正解ねらうにゃ♪',
      };
    }
  }

  // 2. Standout specialty process titles (when a specific skill shone brightly!)
  const allProcs: Array<{ key: 'tea' | 'order' | 'prep' | 'serve' | 'cleanup'; score: number; eligible: boolean }> = [
    { key: 'tea', score: teaScore, eligible: metrics.teaTimes.length >= 2 },
    { key: 'order', score: orderScore, eligible: metrics.orderRelayTimes.length >= 2 },
    { key: 'prep', score: prepScore, eligible: metrics.prepCorrectSteps >= 3 },
    { key: 'serve', score: serveScore, eligible: metrics.mealsServed >= 2 },
    { key: 'cleanup', score: cleanupScore, eligible: metrics.cleanupCyclesCompleted >= 2 },
  ];
  const processScores = allProcs.filter((p) => p.eligible);

  processScores.sort((a, b) => b.score - a.score);
  const topProc = processScores[0];

  if (topProc && topProc.score >= 84) {
    switch (topProc.key) {
      case 'tea':
        return {
          titleName: teaScore >= 93 ? 'お茶出しの達人' : 'ほかほか湯呑み名人',
          titleReason: '着席してすぐの素早いお茶出しで、島ねこたちをほっこりおもてなし！',
          chefComment: 'あたたかいお茶が早くて、お客さんも嬉しそうだったにゃ🍵',
        };
      case 'order':
        return {
          titleName: '聞き上手のホール係',
          titleReason: '注文伺いから厨房への伝達がスムーズで、調理がテンポよく進みました！',
          chefComment: '注文の伝え方がバッチリで、わしも気持ちよく焼けたにゃ！',
        };
      case 'prep':
        if (metrics.dressingsCompleted >= 2 && accuracyRatio >= 0.95) {
          return {
            titleName: 'ドレッシングの魔術師',
            titleReason: 'サラダの仕上げと副菜・スープの盛り付けが正確で美しい手際でした！',
            chefComment: 'サラダもスープも手際がピカ一！まさにまめな段取りだにゃ✨',
          };
        }
        return {
          titleName: '段取り名人のねこ',
          titleReason: '冷蔵庫の副菜とスープ鍋の準備を手際よくまとめてこなしました！',
          chefComment: '調理台のおぼん準備が丁寧で、とっても助かったにゃ〜！',
        };
      case 'cleanup':
        return {
          titleName: 'ピカピカ皿洗いマスター',
          titleReason: '食べ終わった食器の回収から洗い場・戸棚への収納まで完璧な効率！',
          chefComment: 'お皿がどんどんピカピカに戻ってきて気持ちよかったにゃ🫧',
        };
      case 'serve':
        return {
          titleName: 'おぼん運びの達人',
          titleReason: '完成した定食をアツアツのうちに素早く客席へ届けました！',
          chefComment: 'できたてのランチをサッと運んでくれて最高だったにゃ🍽️',
        };
    }
  }

  // 3. Solid A-rank all-rounder
  if (rank === 'A') {
    return {
      titleName: '大崎下島の人気店員',
      titleReason: 'どの工程もバランスよくこなす、頼もしいホール係ぶりでした！',
      chefComment: 'とっても温かくて心地いいランチ営業だったにゃ〜♪',
    };
  }

  // 4. Warm / humorous cat-life & apprentice titles
  if (distractionTotal >= 4) {
    return {
      titleName: 'お昼寝見守り隊長',
      titleReason: `ぐうぐう寝たり遊んだりする島ねこ（${distractionTotal}回）を優しく見守りました！`,
      chefComment: '居心地がよすぎて猫たちもくつろぎ放題だったにゃ〜💤',
    };
  }
  if (distractionTotal >= 2 && metrics.mealsServed >= 1) {
    return {
      titleName: 'のんびり癒やし係',
      titleReason: 'マイペースな島ねこたちに声をかけながら、ほのぼの接客しました！',
      chefComment: 'お店の空気がぽかぽかで癒やされたにゃ。また一緒に頑張ろうにゃ♪',
    };
  }
  if (metrics.mealsServed >= 1 && metrics.cleanupCyclesCompleted === 0) {
    return {
      titleName: '食器洗い見習い',
      titleReason: '配膳はバッチリ！次は食後のお皿を洗い場→食器戸棚へ戻してみよう！',
      chefComment: 'お料理を届けられたにゃ！次は片付けも一緒に挑戦するにゃよ🫧',
    };
  }
  if (metrics.mealsServed === 0) {
    return {
      titleName: 'まめな食堂の見習いねこ',
      titleReason: 'まずはお茶出し→注文→おぼん準備の1食お届けを目指してみよう！',
      chefComment: '最初はのんびりで大丈夫にゃよ！少しずつコツを掴もうにゃ🍵',
    };
  }

  return {
    titleName: 'マイペースな島ねこ',
    titleReason: '大崎下島のゆったりした島時間のように、マイペースに営業を楽しみました！',
    chefComment: 'おつかれさまにゃ！次はもっと手際よく回せるようになるにゃよ🍊',
  };
}
