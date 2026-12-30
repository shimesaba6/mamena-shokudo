export const TOURIST_PRICE_YEN = 800;
export const LOCAL_PRICE_YEN = 500;

export interface RegisterDialogueEntry {
  id: number;
  isLocal: boolean;
  hintIcon: string;
  line: string;
  wrongPriceLine: string;
}

/**
 * 3人マルチプレイ限定レジ会計用セリフ集
 * - 地元住民（大崎下島）：500円（広島弁や島暮らしトーク＋さりげない小アイコン）
 * - 通常のお客さん（観光・島外）：800円（旅行・フェリー・観光トーク＋さりげない小アイコン）
 */
export const REGISTER_DIALOGUES: RegisterDialogueEntry[] = [
  // ---- 地元住民（500円）----
  {
    id: 0,
    isLocal: true,
    hintIcon: '🏠',
    line: 'ごちそうさまじゃったよ〜、今日もおいしかったわ！',
    wrongPriceLine: 'あれれ？ワシ地元の住人じゃけぇ500円じゃよ〜（笑）',
  },
  {
    id: 1,
    isLocal: true,
    hintIcon: '🌾',
    line: '裏の畑の帰りじゃけぇ助かるわ〜、お会計ね！',
    wrongPriceLine: 'おっと！ワシ近所の畑から来た地元民じゃけぇ500円じゃよ〜（笑）',
  },
  {
    id: 2,
    isLocal: true,
    hintIcon: '🏠',
    line: 'また明日も食べに来るけぇね〜♪',
    wrongPriceLine: 'あれれ？ワシ地元の住人じゃけぇ500円じゃよ〜（笑）',
  },
  {
    id: 3,
    isLocal: true,
    hintIcon: '🍊',
    line: 'ご近所割引うれしいにゃ〜、みかん採れたら持ってくるね！',
    wrongPriceLine: 'あはは、ご近所割引の地元住民じゃけぇ500円でええんよ〜♪',
  },
  {
    id: 4,
    isLocal: true,
    hintIcon: '🚲',
    line: '町の集会前に食べに来たよ〜、ごちそうさん！',
    wrongPriceLine: 'あれれ？ワシ大崎下島の住人じゃけぇ500円じゃよ〜（笑）',
  },
  {
    id: 5,
    isLocal: true,
    hintIcon: '🏠',
    line: '回覧板まわした帰りに寄ったんじゃ〜、おいしかったわ！',
    wrongPriceLine: 'おっ、ワシご近所の住人じゃけぇ500円じゃよ〜（笑）',
  },
  {
    id: 6,
    isLocal: true,
    hintIcon: '🍊',
    line: 'いつものランチ最高じゃったわ〜、また顔出すけぇね！',
    wrongPriceLine: 'あれれ？ワシ地元の住人じゃけぇ500円じゃよ〜（笑）',
  },

  // ---- 通常のお客さん・観光（800円）----
  {
    id: 100,
    isLocal: false,
    hintIcon: '📷',
    line: '大崎下島、いいところですね！写真いっぱい撮りました♪',
    wrongPriceLine: 'わっ、お安い！…あ、私、観光なので800円払いますね♪',
  },
  {
    id: 101,
    isLocal: false,
    hintIcon: '🗺️',
    line: '旅行のガイドブックを見て来ました！美味しかったです♪',
    wrongPriceLine: 'わっ、お安い！…あ、私、観光なので800円払いますね♪',
  },
  {
    id: 102,
    isLocal: false,
    hintIcon: '⛴️',
    line: 'フェリーの時間までゆっくりできました〜！',
    wrongPriceLine: 'えっサービスですか？…あ、島外からの観光なので800円ですね♪',
  },
  {
    id: 103,
    isLocal: false,
    hintIcon: '📷',
    line: '観光のすてきな思い出になったにゃ♪',
    wrongPriceLine: 'わっ、お安い！…あ、私、観光なので800円払いますね♪',
  },
  {
    id: 104,
    isLocal: false,
    hintIcon: '🎒',
    line: '遠くから来た甲斐がありました！また旅行で来ますね！',
    wrongPriceLine: 'おトクすぎますよ〜！私は旅行客なので800円払いますね♪',
  },
  {
    id: 105,
    isLocal: false,
    hintIcon: '⛴️',
    line: '海を渡って来たんです、古民家すてきですね〜♪',
    wrongPriceLine: 'わっ、お安い！…あ、私、観光なので800円払いますね♪',
  },
  {
    id: 106,
    isLocal: false,
    hintIcon: '🗺️',
    line: 'しまなみ観光のランチにぴったりでした！ごちそうさま♪',
    wrongPriceLine: 'えへへ、観光で遊びに来たので800円お支払いしますね♪',
  },
];

export const REGISTER_BROWSE_LINES: string[] = [
  '島レモンジャムおいしそうにゃ♪',
  'おみやげクッキー気になる〜✨',
  'ジャムの瓶かわいいにゃ〜♪',
  'みかんクッキー買っていこうかな♪',
];

const LOCAL_LINES = REGISTER_DIALOGUES.filter((d) => d.isLocal);
const TOURIST_LINES = REGISTER_DIALOGUES.filter((d) => !d.isLocal);

/** 猫ごとの微妙な地元率（全体平均〜42%、毎回セリフを見て判断する楽しさを維持） */
const LOCAL_AFFINITY: Record<string, number> = {
  over: 0.55,
  osusowake: 0.55,
  umioyaji: 0.5,
  lemoneko: 0.5,
  kagamimoti: 0.45,
  turi: 0.42,
  yumi: 0.4,
  kaki: 0.38,
  keki: 0.35,
  shop: 0.35,
  tokei: 0.32,
};

export function rollCustomerRegisterProfile(catId: string): RegisterDialogueEntry {
  const localChance = LOCAL_AFFINITY[catId] ?? 0.42;
  const isLocal = Math.random() < localChance;
  const pool = isLocal ? LOCAL_LINES : TOURIST_LINES;
  return pool[Math.floor(Math.random() * pool.length)];
}

export function getRegisterDialogueById(id: number): RegisterDialogueEntry {
  return REGISTER_DIALOGUES.find((d) => d.id === id) ?? REGISTER_DIALOGUES[0];
}
