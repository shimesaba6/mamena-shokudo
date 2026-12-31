import type { GridPoint } from '../types/game';

export type OsusowakeGiftKind = 'mikan_box' | 'veggie_basket';

export interface OsusowakeSpotDef {
  id: number;
  walkTarget: GridPoint; // Walkable foyer tile where neighbor stops
  giftPos: { x: number; y: number }; // Out-of-the-way display spot (non-blocking)
}

/**
 * 玄関・待合エリアの邪魔にならないおすそ分け置き場（最大2箇所）
 * - Spot 0: パンフレット棚の左横（出入り口マットの東脇）
 * - Spot 1: 玄関東側の古い椅子・本棚手前の隅
 */
export const OSUSOWAKE_SPOTS: OsusowakeSpotDef[] = [
  {
    id: 0,
    walkTarget: { x: 13, y: 27 },
    giftPos: { x: 13.55, y: 28.15 },
  },
  {
    id: 1,
    walkTarget: { x: 18, y: 23 },
    giftPos: { x: 19.25, y: 22.35 },
  },
];

export const OSUSOWAKE_LINES: Record<OsusowakeGiftKind, string[]> = {
  mikan_box: [
    'みかん採れたけぇ置いてくね〜🍊',
    '甘〜い島みかんじゃよ、みんなで食べんさい🍊',
    'いつもご苦労さんじゃね〜、みかんおすそ分けよ♪',
  ],
  veggie_basket: [
    '畑のじゃがいも、みんなで食べんさい🥔',
    '採れたて野菜じゃけぇまかないに使いんさい🥬',
    '朝採れ野菜もってきたよ〜、がんばってね🥕',
  ],
};

export const NEIGHBOR_CAT_CANDIDATES: string[] = [
  'osusowake',
  'over',
  'umioyaji',
  'kagamimoti',
  'lemoneko',
];

export const ISLAND_BROADCAST_LINES: string[] = [
  '♪ こちらは久比地区からのお知らせです。今日も瀬戸内の海は穏やかです。',
  '♪ 島内放送：午後のフェリーは定刻どおり運航しています。',
  '♪ 島内放送：公民館でみかんのおすそわけ会があります。お時間のある方はどうぞ。',
  '♪ 島内放送：まめな食堂は今日も元気にランチ営業中です。',
];

export function pickOsusowakeLine(kind: OsusowakeGiftKind): string {
  const pool = OSUSOWAKE_LINES[kind];
  return pool[Math.floor(Math.random() * pool.length)];
}

export function pickIslandBroadcastLine(): string {
  return ISLAND_BROADCAST_LINES[Math.floor(Math.random() * ISLAND_BROADCAST_LINES.length)];
}
