import type { DailyMenu, SideType } from '../types/game';

/** 実在するまめな食堂のランチ営業時間表記（必要に応じてここ1箇所で調整可能） */
export const BUSINESS_HOURS_LABEL = '11:30 〜 14:00 ランチ営業';

interface MainCandidate {
  name: string;
  short: string;
  color: string;
}

interface SideCandidate {
  name: string;
  short: string;
  sideType: SideType;
  requiresDressing: boolean;
}

interface SoupCandidate {
  name: string;
  short: string;
  color: string;
}

const MAIN_POOL: MainCandidate[] = [
  { name: '瀬戸内鯛の南蛮漬け', short: '鯛の南蛮漬け', color: '#E69A52' },
  { name: '島レモン香る鶏の唐揚げ', short: '島レモン唐揚げ', color: '#D48A3B' },
  { name: '大崎下島野菜の特製ハンバーグ', short: '島野菜ハンバーグ', color: '#8F4D32' },
  { name: '白身魚のレモンバターソテー', short: '白身魚ソテー', color: '#E8C563' },
  { name: '季節野菜のほくほくコロッケ', short: '野菜コロッケ', color: '#D89643' },
  { name: '瀬戸内・地魚の煮付け', short: '地魚の煮付け', color: '#9E5A38' },
  { name: '島みかん風味の豚の生姜焼き', short: '豚の生姜焼き', color: '#B9643B' },
  { name: 'ちりめんじゃこと野菜のかき揚げ', short: 'じゃこかき揚げ', color: '#DFAD52' },
];

const SALAD_POOL: SideCandidate[] = [
  { name: '島みかんと季節野菜のサラダ', short: '島みかんサラダ', sideType: 'salad', requiresDressing: true },
  { name: '大崎下島レモンのグリーンサラダ', short: '島レモンサラダ', sideType: 'salad', requiresDressing: true },
  { name: 'ちりめんじゃこと大根のサラダ', short: 'じゃこ大根サラダ', sideType: 'salad', requiresDressing: true },
];

const KOBACHI_POOL: SideCandidate[] = [
  { name: 'ひじきの煮物小鉢', short: 'ひじき小鉢', sideType: 'kobachi', requiresDressing: false },
  { name: '切り干し大根の小鉢', short: '切り干し大根小鉢', sideType: 'kobachi', requiresDressing: false },
  { name: 'ほくほくポテトサラダ小鉢', short: 'ポテサラ小鉢', sideType: 'kobachi', requiresDressing: false },
  { name: '小松菜と油揚げのおひたし小鉢', short: 'おひたし小鉢', sideType: 'kobachi', requiresDressing: false },
];

const SOUP_POOL: SoupCandidate[] = [
  { name: '玉ねぎと人参のコンソメスープ', short: 'コンソメスープ', color: '#E8B85F' },
  { name: '季節野菜のお味噌汁', short: '野菜のお味噌汁', color: '#C88D48' },
  { name: 'かぼちゃのほっこりポタージュ', short: 'かぼちゃポタージュ', color: '#F0BA45' },
  { name: '瀬戸内わかめと豆腐のお吸い物', short: 'わかめお吸い物', color: '#D7C78C' },
];

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function generateDailyMenu(): DailyMenu {
  const shuffledMains = [...MAIN_POOL].sort(() => Math.random() - 0.5);
  const mainA = shuffledMains[0];
  const mainB = shuffledMains[1];

  // Ensure every day features BOTH a salad (dressing) and a kobachi so all kitchen stations shine,
  // while randomly deciding whether A or B gets the salad!
  const salad = pickRandom(SALAD_POOL);
  const kobachi = pickRandom(KOBACHI_POOL);
  const aGetsSalad = Math.random() < 0.5;
  const sideA = aGetsSalad ? salad : kobachi;
  const sideB = aGetsSalad ? kobachi : salad;

  const soup = pickRandom(SOUP_POOL);

  return {
    lunchA: {
      choice: 'A',
      mainName: mainA.name,
      mainShort: mainA.short,
      mainColor: mainA.color,
      sideName: sideA.name,
      sideShort: sideA.short,
      sideType: sideA.sideType,
      requiresDressing: sideA.requiresDressing,
    },
    lunchB: {
      choice: 'B',
      mainName: mainB.name,
      mainShort: mainB.short,
      mainColor: mainB.color,
      sideName: sideB.name,
      sideShort: sideB.short,
      sideType: sideB.sideType,
      requiresDressing: sideB.requiresDressing,
    },
    soupName: soup.name,
    soupShort: soup.short,
    soupColor: soup.color,
  };
}
