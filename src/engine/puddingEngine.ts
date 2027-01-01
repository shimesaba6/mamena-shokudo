/**
 * 『まめな食堂』プリン作りミニゲーム（全9種）純粋ロジック＆図鑑・冷蔵庫ストック管理
 * - 4パラメータ（全卵1〜3・卵黄0〜2・カラメル4段階・温度140/150/160℃・時間48/50/52分）から全9種を確定判定
 * - 画面上へは判定ルール・攻略ヒント・予測を一切出さない設計（試行錯誤の発見体験を重視）
 * - 図鑑＆冷蔵庫③ストックを localStorage へ永続化
 */

export type PuddingRecipeId =
  | 'classic_mamena'
  | 'retro_firm'
  | 'firm_bitter'
  | 'smooth_bitter'
  | 'rich_custard'
  | 'melty_milky'
  | 'gentle_kids'
  | 'roast_adult'
  | 'retro_su';

export type CaramelStage = 'sweet' | 'classic' | 'bitter' | 'roast';
export type PuddingTempC = 140 | 150 | 160;
export type PuddingMinutes = 48 | 50 | 52;
export type PuddingWholeEggs = 1 | 2 | 3;
export type PuddingYolks = 0 | 1 | 2;

export type PuddingStep = 'eggs' | 'mix' | 'caramel' | 'oven' | 'baking' | 'result';

export interface PuddingParams {
  wholeEggs: PuddingWholeEggs;
  yolks: PuddingYolks;
  caramel: CaramelStage;
  tempC: PuddingTempC;
  minutes: PuddingMinutes;
}

export interface PuddingRecipeDef {
  id: PuddingRecipeId;
  dexIndex: number; // 1..9
  name: string;
  shortName: string;
  bodyColor: string;
  bodyShadowColor: string;
  caramelColor: string;
  heightScale: number;
  hasSuDots: boolean;
  hasCreamTop: boolean;
  haruComment: string;
  hangoutEatBubble: string;
  hangoutChefBubble: string;
  customerServeBubble: string;
}

export interface PuddingDexRecord {
  count: number;
  lastMemo: string;
  firstDiscoveredAt: number;
}

export interface PuddingDexData {
  discovered: Partial<Record<PuddingRecipeId, PuddingDexRecord>>;
}

export interface PuddingStockInfo {
  recipeId: PuddingRecipeId;
  name: string;
  makerName: string;
  caramelColor: string;
  bodyColor: string;
}

export interface PuddingCompletionResult {
  recipe: PuddingRecipeDef;
  isNewDiscovery: boolean;
  memoText: string;
  discoveredCount: number;
  stock: PuddingStockInfo;
}

const PUDDING_DEX_STORAGE_KEY = 'mamena_shokudo_pudding_dex_v1';
const PUDDING_STOCK_STORAGE_KEY = 'mamena_shokudo_pudding_stock_v1';

export const PUDDING_RECIPES: readonly PuddingRecipeDef[] = [
  {
    id: 'classic_mamena',
    dexIndex: 1,
    name: 'まめな王道クラシックプリン',
    shortName: '王道クラシック',
    bodyColor: '#f6cf63',
    bodyShadowColor: '#deb043',
    caramelColor: '#8a4012',
    heightScale: 1.0,
    hasSuDots: false,
    hasCreamTop: false,
    haruComment:
      'おっ、きれいな焼き上がりだね。卵のコクとほろ苦カラメルがちょうどよく溶け合って、まめな食堂らしい一皿だよ。',
    hangoutEatBubble: 'ぷるん♪ 王道のおいしさにゃ〜🍮',
    hangoutChefBubble: 'いいバランスに焼けてるね、お茶にも合うよ🍵',
    customerServeBubble: '🍮 まめなの王道プリン最高にゃ〜✨',
  },
  {
    id: 'retro_firm',
    dexIndex: 2,
    name: '硬め昭和レトロプリン',
    shortName: '昭和レトロ',
    bodyColor: '#f2c350',
    bodyShadowColor: '#d4a135',
    caramelColor: '#7d380e',
    heightScale: 1.12,
    hasSuDots: false,
    hasCreamTop: true,
    haruComment:
      'スプーンを入れた時のこの弾力、いいじゃないか。懐かしい喫茶店みたいな、しっかりした食べ応えだね。',
    hangoutEatBubble: 'むっちり硬め！昭和レトロ最高にゃ🍮',
    hangoutChefBubble: 'ピンと立った焼き上がり、見事だよ✨',
    customerServeBubble: '🍮 硬めレトロプリン大好きにゃ〜♪',
  },
  {
    id: 'firm_bitter',
    dexIndex: 3,
    name: 'しっかり硬派なビタープリン',
    shortName: '硬派ビター',
    bodyColor: '#f0be4a',
    bodyShadowColor: '#cfa032',
    caramelColor: '#4c1d07',
    heightScale: 1.1,
    hasSuDots: false,
    hasCreamTop: false,
    haruComment:
      'おぉ、潔いほろ苦さだね。かための生地に深いカラメルがよく締まって、コーヒーにもよく合うよ。',
    hangoutEatBubble: 'キリッとほろ苦！大人味だにゃ🍮',
    hangoutChefBubble: 'この渋み、ハンドドリップとぴったりだね☕',
    customerServeBubble: '🍮 ほろ苦ビターで目が覚めるうまさにゃ！',
  },
  {
    id: 'smooth_bitter',
    dexIndex: 4,
    name: 'なめらかカラメル苦めプリン',
    shortName: 'なめらか苦め',
    bodyColor: '#f7d674',
    bodyShadowColor: '#deb852',
    caramelColor: '#522109',
    heightScale: 0.94,
    hasSuDots: false,
    hasCreamTop: false,
    haruComment:
      '口当たりがすっとほどけて、あとから大人びたカラメルが香るね。丁寧に濾した仕事が出ているよ。',
    hangoutEatBubble: 'つるんとなめらか、ほろ苦で幸せにゃ🍮',
    hangoutChefBubble: '舌触りが上品だね、いい仕事だよ♪',
    customerServeBubble: '🍮 なめらか〜！苦めカラメルが絶妙にゃ✨',
  },
  {
    id: 'rich_custard',
    dexIndex: 5,
    name: '濃厚卵黄のカスタードプリン',
    shortName: '濃厚カスタード',
    bodyColor: '#f4b836',
    bodyShadowColor: '#d9981e',
    caramelColor: '#9c4c16',
    heightScale: 0.98,
    hasSuDots: false,
    hasCreamTop: false,
    haruComment:
      'きれいな黄金色だねぇ。卵のまろやかな甘みがぎゅっと詰まっていて、ひとくちで幸せになる味だよ。',
    hangoutEatBubble: 'わぁ、卵が濃厚でこっくりしてるにゃ🍮',
    hangoutChefBubble: 'この黄金色、見るからにおいしそうだね✨',
    customerServeBubble: '🍮 濃厚カスタードでほっぺ落ちそうにゃ〜！',
  },
  {
    id: 'melty_milky',
    dexIndex: 6,
    name: 'とろける半熟ミルキープリン',
    shortName: '半熟ミルキー',
    bodyColor: '#fff1c2',
    bodyShadowColor: '#ebd798',
    caramelColor: '#bd6a22',
    heightScale: 0.86,
    hasSuDots: false,
    hasCreamTop: false,
    haruComment:
      'ぷるんとやわらかい仕上がりだね。ミルクと卵のやさしい甘さが口いっぱいに広がって、ほっとするよ。',
    hangoutEatBubble: 'とろっとろ〜！口でとけちゃうにゃ🍮',
    hangoutChefBubble: 'やさしく火が入ったね、とろけるおいしさだよ♪',
    customerServeBubble: '🍮 とろとろミルキーで癒やされるにゃ〜💛',
  },
  {
    id: 'gentle_kids',
    dexIndex: 7,
    name: 'やさしく甘いお子様プリン',
    shortName: '甘いお子様',
    bodyColor: '#fce186',
    bodyShadowColor: '#e6c45e',
    caramelColor: '#cc7824',
    heightScale: 0.96,
    hasSuDots: false,
    hasCreamTop: true,
    haruComment:
      'やわらかくて甘いカラメルがやさしいね。島のみんなが思わず笑顔になる、あたたかい味だよ。',
    hangoutEatBubble: 'あまくてやさしい〜笑顔になっちゃうにゃ🍮',
    hangoutChefBubble: 'ほっこりする甘さだね、島のみんなが喜ぶよ♪',
    customerServeBubble: '🍮 あまくてやさしい味にゃ〜おかわりしたい♪',
  },
  {
    id: 'roast_adult',
    dexIndex: 8,
    name: '香ばし攻めすぎ大人プリン',
    shortName: '香ばし大人',
    bodyColor: '#f2c75c',
    bodyShadowColor: '#d4a33b',
    caramelColor: '#291005',
    heightScale: 1.02,
    hasSuDots: false,
    hasCreamTop: false,
    haruComment:
      'おっ、ぐっと攻めた香ばしい大人味だね。エスプレッソみたいな深い余韻があって、好きな人にはたまらないよ。',
    hangoutEatBubble: 'おおっ香ばしい！クセになる大人味にゃ🍮',
    hangoutChefBubble: 'ギリギリまで攻めた香ばしさ、通の味だね☕',
    customerServeBubble: '🍮 この香ばしさ、ツウ好みで最高じゃね〜！',
  },
  {
    id: 'retro_su',
    dexIndex: 9,
    name: '昔ながらの素朴な「す」入りプリン',
    shortName: '素朴なす入り',
    bodyColor: '#ebc25b',
    bodyShadowColor: '#cc9f37',
    caramelColor: '#7a3910',
    heightScale: 1.06,
    hasSuDots: true,
    hasCreamTop: false,
    haruComment:
      'おっ、懐かしい家庭の「す」入りプリンだね。この素朴な食感にカラメルがよく染みて、これがまたうまいんだよ。',
    hangoutEatBubble: 'じゅわっとカラメル染みてて懐かしいにゃ🍮',
    hangoutChefBubble: '昔ながらの素朴な『す』入り、これがまたうまいんだよ♪',
    customerServeBubble: '🍮 懐かしいおうちプリンの味じゃね〜ほっこり♪',
  },
] as const;

export function getPuddingRecipeById(id: PuddingRecipeId): PuddingRecipeDef {
  return PUDDING_RECIPES.find((r) => r.id === id) ?? PUDDING_RECIPES[0];
}

/**
 * カラメルQTEの進行度（0..1）から内部段階を判定する（UIには段階名を出さない）
 */
export function evaluateCaramelStage(progress01: number): CaramelStage {
  const p = Math.max(0, Math.min(1, progress01));
  if (p < 0.28) return 'sweet';
  if (p < 0.54) return 'classic';
  if (p < 0.78) return 'bitter';
  return 'roast';
}

/**
 * 内部パラメータ（全卵・卵黄・カラメル4段階・温度・焼き時間）から全9種のプリンを確定判定。
 * 全9種すべてが自然に到達可能であり、どの組み合わせでも必ず1つに定まる。
 */
export function evaluatePuddingRecipe(params: PuddingParams): PuddingRecipeId {
  const { wholeEggs, yolks, caramel, tempC, minutes } = params;

  const wholeHeavy = (wholeEggs >= 2 && yolks === 0) || (wholeEggs === 3 && yolks <= 1);
  const yolkRich = yolks >= 2 || (yolks >= 1 && wholeEggs === 1);
  const heatIndex =
    (tempC === 140 ? 0 : tempC === 150 ? 1 : 2) + (minutes === 48 ? 0 : minutes === 50 ? 1 : 2);

  // 8. 香ばし攻めすぎ大人プリン（カラメルが焦げ寄り roast）
  if (caramel === 'roast') {
    return 'roast_adult';
  }

  // 9. 昔ながらの素朴な「す」入りプリン（最も強い火入れ：160℃×52分）
  if (tempC === 160 && minutes === 52) {
    return 'retro_su';
  }

  // 3 & 4. 大人ビターカラメル系
  if (caramel === 'bitter') {
    if (wholeHeavy && tempC >= 150 && minutes >= 50) {
      return 'firm_bitter';
    }
    if (heatIndex >= 3 && !yolkRich) {
      return 'firm_bitter';
    }
    return 'smooth_bitter';
  }

  // 6. とろける半熟ミルキープリン（低温短め 140℃・48分、または卵黄多め×低温140℃）
  if ((tempC === 140 && minutes === 48) || (yolkRich && tempC === 140 && minutes <= 50)) {
    return 'melty_milky';
  }

  // 7. やさしく甘いお子様プリン（甘めカラメル × バランス〜全卵寄り × 140〜150℃・48〜50分）
  if (caramel === 'sweet' && !yolkRich && tempC <= 150 && minutes <= 50) {
    return 'gentle_kids';
  }

  // 5. 濃厚卵黄のカスタードプリン（卵黄多め × 甘め〜王道）
  if (yolkRich) {
    return 'rich_custard';
  }

  // 2. 硬め昭和レトロプリン（全卵多め × 150〜160℃・50〜52分、または強火寄り）
  if ((wholeHeavy && tempC >= 150 && minutes >= 50) || heatIndex >= 3) {
    return 'retro_firm';
  }

  // 1. まめな王道クラシックプリン（バランス配合 × 150℃・50分前後 × 王道カラメル）
  return 'classic_mamena';
}

export function formatRecipeMemo(params: PuddingParams): string {
  return `全卵${params.wholeEggs}・卵黄${params.yolks} ／ ${params.tempC}℃・${params.minutes}分`;
}

export function loadPuddingDex(): PuddingDexData {
  try {
    const raw = window.localStorage.getItem(PUDDING_DEX_STORAGE_KEY);
    if (!raw) return { discovered: {} };
    const parsed = JSON.parse(raw) as Partial<PuddingDexData>;
    if (parsed && typeof parsed.discovered === 'object' && parsed.discovered !== null) {
      return { discovered: parsed.discovered };
    }
  } catch {
    // Ignore storage restriction
  }
  return { discovered: {} };
}

export function savePuddingDex(dex: PuddingDexData): void {
  try {
    window.localStorage.setItem(PUDDING_DEX_STORAGE_KEY, JSON.stringify(dex));
  } catch {
    // Ignore storage restriction
  }
}

export function loadPuddingStock(): PuddingStockInfo | null {
  try {
    const raw = window.localStorage.getItem(PUDDING_STOCK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PuddingStockInfo>;
    if (parsed && typeof parsed.recipeId === 'string') {
      const def = getPuddingRecipeById(parsed.recipeId as PuddingRecipeId);
      return {
        recipeId: def.id,
        name: typeof parsed.name === 'string' && parsed.name ? parsed.name : def.name,
        makerName: typeof parsed.makerName === 'string' && parsed.makerName ? parsed.makerName : '島ねこ',
        caramelColor: def.caramelColor,
        bodyColor: def.bodyColor,
      };
    }
  } catch {
    // Ignore storage restriction
  }
  return null;
}

export function savePuddingStock(stock: PuddingStockInfo | null): void {
  try {
    if (!stock) {
      window.localStorage.removeItem(PUDDING_STOCK_STORAGE_KEY);
    } else {
      window.localStorage.setItem(PUDDING_STOCK_STORAGE_KEY, JSON.stringify(stock));
    }
  } catch {
    // Ignore storage restriction
  }
}

/**
 * プリン作りミニゲームの純粋状態管理エンジン（各プレイヤー端末でローカル進行）
 */
export class PuddingEngine {
  public step: PuddingStep = 'eggs';
  public wholeEggs: PuddingWholeEggs = 2;
  public yolks: PuddingYolks = 1;
  public mixProgress = 0; // 0..1
  public strainProgress = 0; // 0..1
  public mixSubPhase: 'whisk' | 'strain' = 'whisk';

  public caramelRunning = false;
  public caramelProgress = 0; // 0..1 over ~9.5s
  public caramelStage: CaramelStage = 'classic';

  public tempC: PuddingTempC = 150;
  public minutes: PuddingMinutes = 50;

  public bakeSubPhase: 'oven' | 'chill' = 'oven';
  public bakeProgress = 0; // 0..1

  public lastCompletion: PuddingCompletionResult | null = null;
  private dex: PuddingDexData;

  constructor() {
    this.dex = loadPuddingDex();
  }

  public getDex(): PuddingDexData {
    return this.dex;
  }

  public getDiscoveredCount(): number {
    return Object.keys(this.dex.discovered).length;
  }

  public startNewSession(): void {
    this.step = 'eggs';
    this.wholeEggs = 2;
    this.yolks = 1;
    this.mixProgress = 0;
    this.strainProgress = 0;
    this.mixSubPhase = 'whisk';
    this.caramelRunning = false;
    this.caramelProgress = 0;
    this.caramelStage = 'classic';
    this.tempC = 150;
    this.minutes = 50;
    this.bakeSubPhase = 'oven';
    this.bakeProgress = 0;
    this.lastCompletion = null;
  }

  public setWholeEggs(n: PuddingWholeEggs): void {
    this.wholeEggs = n;
  }

  public setYolks(n: PuddingYolks): void {
    this.yolks = n;
  }

  public beginMixStep(): void {
    this.step = 'mix';
    this.mixSubPhase = 'whisk';
    this.mixProgress = 0;
    this.strainProgress = 0;
  }

  /** タップまたは長押しで混ぜる／濾すを進める。完了遷移したら種別を返す */
  public advanceMix(delta: number): 'none' | 'whisk_done' | 'strain_done' {
    if (this.step !== 'mix') return 'none';
    if (this.mixSubPhase === 'whisk') {
      this.mixProgress = Math.min(1, this.mixProgress + delta);
      if (this.mixProgress >= 1) {
        this.mixSubPhase = 'strain';
        return 'whisk_done';
      }
      return 'none';
    }
    this.strainProgress = Math.min(1, this.strainProgress + delta);
    if (this.strainProgress >= 1) {
      this.beginCaramelStep();
      return 'strain_done';
    }
    return 'none';
  }

  public beginCaramelStep(): void {
    this.step = 'caramel';
    this.caramelRunning = true;
    this.caramelProgress = 0;
  }

  /** カラメル焼きフレーム更新（約9.5秒で 0 -> 1 へ進行）。終端自動停止時に true を返す */
  public tickCaramel(dt: number): boolean {
    if (this.step !== 'caramel' || !this.caramelRunning) return false;
    this.caramelProgress = Math.min(1, this.caramelProgress + dt / 9.5);
    if (this.caramelProgress >= 1) {
      this.stopCaramelHeat();
      return true;
    }
    return false;
  }

  public stopCaramelHeat(): CaramelStage {
    this.caramelRunning = false;
    this.caramelStage = evaluateCaramelStage(this.caramelProgress);
    this.step = 'oven';
    return this.caramelStage;
  }

  public setTempC(t: PuddingTempC): void {
    this.tempC = t;
  }

  public setMinutes(m: PuddingMinutes): void {
    this.minutes = m;
  }

  public beginBakingStep(): void {
    this.step = 'baking';
    this.bakeSubPhase = 'oven';
    this.bakeProgress = 0;
  }

  /** 湯煎焼き（約2.4秒）→ 冷蔵庫で冷やす（約1.6秒）の早送り更新 */
  public tickBaking(dt: number, makerName: string): 'none' | 'oven_ding' | 'done' {
    if (this.step !== 'baking') return 'none';
    if (this.bakeSubPhase === 'oven') {
      this.bakeProgress = Math.min(1, this.bakeProgress + dt / 2.4);
      if (this.bakeProgress >= 1) {
        this.bakeSubPhase = 'chill';
        this.bakeProgress = 0;
        return 'oven_ding';
      }
      return 'none';
    }
    this.bakeProgress = Math.min(1, this.bakeProgress + dt / 1.6);
    if (this.bakeProgress >= 1) {
      this.completePudding(makerName);
      return 'done';
    }
    return 'none';
  }

  public completePudding(makerName: string): PuddingCompletionResult {
    const params: PuddingParams = {
      wholeEggs: this.wholeEggs,
      yolks: this.yolks,
      caramel: this.caramelStage,
      tempC: this.tempC,
      minutes: this.minutes,
    };
    const recipeId = evaluatePuddingRecipe(params);
    const recipe = getPuddingRecipeById(recipeId);
    const memoText = formatRecipeMemo(params);

    const existing = this.dex.discovered[recipeId];
    const isNewDiscovery = !existing;
    this.dex.discovered[recipeId] = {
      count: (existing?.count ?? 0) + 1,
      lastMemo: memoText,
      firstDiscoveredAt: existing?.firstDiscoveredAt ?? Date.now(),
    };
    savePuddingDex(this.dex);

    const stock: PuddingStockInfo = {
      recipeId: recipe.id,
      name: recipe.name,
      makerName,
      caramelColor: recipe.caramelColor,
      bodyColor: recipe.bodyColor,
    };
    savePuddingStock(stock);

    const result: PuddingCompletionResult = {
      recipe,
      isNewDiscovery,
      memoText,
      discoveredCount: this.getDiscoveredCount(),
      stock,
    };
    this.lastCompletion = result;
    this.step = 'result';
    return result;
  }
}
