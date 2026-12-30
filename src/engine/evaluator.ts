import type {
  CategoryScore,
  DifficultyConfig,
  EvaluationResult,
  GameMetrics,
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
    totalGuestsArrived: 0,
    mealsServed: 0,
    checkoutsCompleted: 0,
  };
}

export function evaluateShift(
  metrics: GameMetrics,
  difficulty: DifficultyConfig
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
        '冷蔵庫の副菜も、ドレッシングかけも、炊飯ジャー横のスープよそいも丁寧で完璧だったにゃ！まさにまめな段取りだにゃ〜。',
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
  const totalScore = Math.round(volumeScore * 0.52 + avgCategoryScore * 0.48);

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

  return {
    rank,
    totalScore,
    headline,
    goods,
    tips,
    allCategories: categories,
    metrics,
  };
}
