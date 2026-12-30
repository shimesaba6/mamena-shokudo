import type { CatProfile } from '../types/game';

export const PLAYER_CAT: CatProfile = {
  id: 'player',
  fileName: 'assets/characters/player.png',
  name: 'しろねこ',
  role: 'player',
  playLines: [],
  happyLines: [],
  sleepTendency: 0,
};

export const CHEF_CAT: CatProfile = {
  id: 'chef',
  fileName: 'assets/characters/chef.jpg',
  name: 'まめな料理長',
  role: 'chef',
  playLines: [],
  happyLines: [],
  sleepTendency: 0,
};

export const CUSTOMER_CATS: CatProfile[] = [
  {
    id: 'yumi',
    fileName: 'assets/characters/customers/yumi.png',
    name: 'ゆみねこ',
    role: 'customer',
    playLines: ['みかん落とさないように…♪', '弓の調子バッチリにゃ！', 'すーはー…精神統一♪'],
    happyLines: ['みかんみたいにほっこり〜', 'おいしくて的ど真ん中！'],
    sleepTendency: 0.4,
  },
  {
    id: 'umioyaji',
    fileName: 'assets/characters/customers/umioyaji.png',
    name: 'うみおやじ',
    role: 'customer',
    playLines: ['瀬戸内の海風が最高じゃ♪', 'クーラーボックス満タンだぜ', 'アロハ日和じゃのう〜'],
    happyLines: ['うまいっ！大漁級じゃ！', '島の味はやっぱり別格だぜ'],
    sleepTendency: 0.55,
  },
  {
    id: 'over',
    fileName: 'assets/characters/customers/over.png',
    name: 'オーバーねこ',
    role: 'customer',
    playLines: ['畑しごとのあとのお楽しみ♪', '古民家って落ち着くにゃ〜', 'ぽかぽかいいお天気♪'],
    happyLines: ['もりもり食べちゃうにゃ！', '午後もがんばれるおいしさ！'],
    sleepTendency: 0.5,
  },
  {
    id: 'turi',
    fileName: 'assets/characters/customers/turi.png',
    name: 'つりねこ',
    role: 'customer',
    playLines: ['おっ、浮きがピクピク…！', '今日は鯛つれるかな〜♪', '仕掛けチェック中♪'],
    happyLines: ['釣果よりおいしいランチにゃ！', '海のめぐみに感謝〜♪'],
    sleepTendency: 0.35,
  },
  {
    id: 'keki',
    fileName: 'assets/characters/customers/keki.png',
    name: 'ケーキ屋ねこ',
    role: 'customer',
    playLines: ['食後のデザート考え中♪', 'いい香りがしてきたにゃ〜', 'レシピのひらめき✨'],
    happyLines: ['やさしい味付けで幸せ♪', '盛り付けもすてきにゃ〜'],
    sleepTendency: 0.45,
  },
  {
    id: 'kagamimoti',
    fileName: 'assets/characters/customers/kagamimoti.png',
    name: 'かがみもち',
    role: 'customer',
    playLines: ['もちもち〜♪', '頭のみかんゆらゆら〜', 'ぽってりくつろぎ中♪'],
    happyLines: ['ほっぺが落ちそうにゃ〜', 'おなかも心もまんぷく♪'],
    sleepTendency: 0.65,
  },
  {
    id: 'lemoneko',
    fileName: 'assets/characters/customers/lemoneko.png',
    name: 'れもんねこ',
    role: 'customer',
    playLines: ['大崎下島レモン最高にゃ♪', 'さわやか〜✨', '葉っぱぴょこぴょこ♪'],
    happyLines: ['島のめぐみを感じるにゃ！', 'さっぱりおいし〜い♪'],
    sleepTendency: 0.4,
  },
  {
    id: 'osusowake',
    fileName: 'assets/characters/customers/osusowake.png',
    name: 'おすそわけ',
    role: 'customer',
    playLines: ['立派なネギもらったよ♪', 'あとでおすそわけしよ〜', 'ご近所さんありがとう♪'],
    happyLines: ['心まであたたまる味にゃ〜', 'ごちそうさま、幸せ♪'],
    sleepTendency: 0.5,
  },
  {
    id: 'kaki',
    fileName: 'assets/characters/customers/kaki.png',
    name: 'かきねこ',
    role: 'customer',
    playLines: ['殻の中あったかい〜♪', 'ぷりっぷり気分にゃ✨', '広島の海は最高だにゃ〜'],
    happyLines: ['殻ごととろけるうまさ！', 'また来たくなる味にゃ〜'],
    sleepTendency: 0.65,
  },
  {
    id: 'shop',
    fileName: 'assets/characters/customers/shop.png',
    name: 'ショップねこ',
    role: 'customer',
    playLines: ['島ジャムおいしそうにゃ♪', 'お店の雰囲気バッチリ✨', 'おみやげチェック中〜'],
    happyLines: ['看板ランチ間違いなしにゃ！', 'みんなにおすすめしなきゃ♪'],
    sleepTendency: 0.4,
  },
  {
    id: 'tokei',
    fileName: 'assets/characters/customers/tokei.png',
    name: 'とけいねこ',
    role: 'customer',
    playLines: ['チクタク…いい時間だ♪', '懐中時計のお手入れ中〜', '島時間はゆっくり進むにゃ'],
    happyLines: ['ちょうどいい温かさだにゃ', '至福のランチタイム✨'],
    sleepTendency: 0.5,
  },
];

export const ALL_CATS: CatProfile[] = [PLAYER_CAT, CHEF_CAT, ...CUSTOMER_CATS];

/** プレイヤー操作キャラとして選べる全12種（料理長は厨房にいるため除外。新キャラ追加時は CUSTOMER_CATS に1行足すだけ！） */
export const PLAYABLE_CATS: CatProfile[] = [PLAYER_CAT, ...CUSTOMER_CATS];

export const DEFAULT_PLAYER_CAT_ID = PLAYER_CAT.id;
const SAVED_CAT_STORAGE_KEY = 'mamena_shokudo_player_cat_v1';

export function isPlayableCatId(id: string): boolean {
  return PLAYABLE_CATS.some((c) => c.id === id);
}

export function loadSavedPlayerCatId(): string {
  try {
    const saved = window.localStorage.getItem(SAVED_CAT_STORAGE_KEY);
    if (saved && isPlayableCatId(saved)) return saved;
  } catch {
    // Ignore storage restriction
  }
  return DEFAULT_PLAYER_CAT_ID;
}

export function savePlayerCatId(catId: string): void {
  if (!isPlayableCatId(catId)) return;
  try {
    window.localStorage.setItem(SAVED_CAT_STORAGE_KEY, catId);
  } catch {
    // Ignore storage restriction
  }
}

export function getCatById(id: string): CatProfile {
  return ALL_CATS.find((c) => c.id === id) ?? CUSTOMER_CATS[0];
}
