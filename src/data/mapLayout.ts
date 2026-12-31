import type { GridPoint, PlayerSlot, StationDef, TableDef, TraySlotDef } from '../types/game';

/**
 * 『まめな食堂』2Dマップ定義（reference/見取り図.jpg 準拠）
 * グリッドサイズ: 22列 × 30行 (1タイル = 32px -> 704 × 960)
 *
 * 左側 (x=1..9)   : 客席ホール（テーブル①〜⑦・お茶置き場2箇所・本棚・窓）
 * 中央 (x=11..12) : 縦の廊下（南の出入り口〜北のトイレ・厨房入口まで直結）
 * 右側 (x=13..20) : 厨房（北に冷蔵庫3台、西に食器戸棚・洗い場2・スリッパ棚、中央にステンレス調理台2台、
 *                   東に炊飯ジャー3つ・洗い場1・調理台・コンロ5口・オーブン、南にレジ窓・ジャム棚・
 *                   古い椅子・パンフレット棚・スタッフルーム）
 */

export const MAP_COLS = 22;
export const MAP_ROWS = 30;
export const TILE_SIZE = 32;

export type TileKind =
  | 'hall_wood'
  | 'corridor_wood'
  | 'kitchen_floor'
  | 'entrance_mat'
  | 'slipper_mat'
  | 'wall'
  | 'window'
  | 'register_window'
  | 'toilet_floor'
  | 'staff_floor'
  | 'back_door';

export interface DecorRect {
  x: number;
  y: number;
  w: number;
  h: number;
  kind:
    | 'bookshelf'
    | 'jam_shelf'
    | 'medium_shelf'
    | 'pamphlet_shelf'
    | 'old_chairs'
    | 'stainless_cabinet'
    | 'coffee_gear'
    | 'rice_cookers'
    | 'stove_heater'
    | 'toilet_room'
    | 'staff_room'
    | 'mikan_stand';
  label?: string;
  solid: boolean;
}

export const ENTRANCE_SPAWN: GridPoint = { x: 11, y: 28 };
export const ENTRANCE_EXIT: GridPoint = { x: 12, y: 28 };
export const PLAYER_SPAWN: GridPoint = { x: 11, y: 23 };
export const PLAYER_SPAWNS: Record<PlayerSlot, GridPoint> = {
  1: { x: 11, y: 23 },
  2: { x: 12, y: 23 },
  3: { x: 11, y: 24 },
  4: { x: 12, y: 24 },
};
export const CHEF_HOME: GridPoint = { x: 18, y: 15 };
export const CHEF_STOVE_POS: GridPoint = { x: 19, y: 15 };
export const CHEF_REGISTER_POS: GridPoint = { x: 15, y: 19 };

// Customer checkout queue right in front of the low jam shelf & white-framed register window
export const REGISTER_QUEUE_POSITIONS: GridPoint[] = [
  { x: 15, y: 22 },
  { x: 16, y: 22 },
  { x: 14, y: 22 },
  { x: 13, y: 22 },
];

// All 7 tables faithfully placed according to reference/見取り図.jpg
export const TABLES: TableDef[] = [
  {
    id: 1,
    badge: '①',
    label: '窓際カウンター席①',
    shape: 'counter',
    x: 5,
    y: 28,
    w: 4,
    h: 1,
    seats: [
      { x: 5.5, y: 27.15, facing: 'down' },
      { x: 6.8, y: 27.15, facing: 'down' },
      { x: 8.1, y: 27.15, facing: 'down' },
    ],
    primarySeatIndex: 1,
    interactTiles: [
      { x: 5, y: 27 },
      { x: 6, y: 27 },
      { x: 7, y: 27 },
      { x: 8, y: 27 },
      { x: 6, y: 26 },
      { x: 7, y: 26 },
    ],
  },
  {
    id: 2,
    badge: '②',
    label: '丸テーブル②',
    shape: 'round',
    x: 2,
    y: 25,
    w: 2,
    h: 2,
    seats: [
      { x: 2.2, y: 24.15, facing: 'down' },
      { x: 3.7, y: 24.15, facing: 'down' },
      { x: 1.2, y: 25.8, facing: 'right' },
      { x: 4.5, y: 25.8, facing: 'left' },
      { x: 2.9, y: 27.4, facing: 'up' },
    ],
    primarySeatIndex: 0,
    interactTiles: [
      { x: 2, y: 24 },
      { x: 3, y: 24 },
      { x: 4, y: 25 },
      { x: 4, y: 26 },
      { x: 1, y: 25 },
      { x: 1, y: 26 },
      { x: 2, y: 27 },
      { x: 3, y: 27 },
    ],
  },
  {
    id: 3,
    badge: '③',
    label: 'ソファ付き横長テーブル③',
    shape: 'rect',
    x: 2,
    y: 18,
    w: 4,
    h: 2,
    hasSofa: { x: 2, y: 20, w: 4, h: 1 },
    seats: [
      { x: 2.5, y: 17.15, facing: 'down' },
      { x: 3.8, y: 17.15, facing: 'down' },
      { x: 5.1, y: 17.15, facing: 'down' },
      { x: 3.0, y: 20.3, facing: 'up' },
      { x: 4.5, y: 20.3, facing: 'up' },
    ],
    primarySeatIndex: 1,
    interactTiles: [
      { x: 2, y: 17 },
      { x: 3, y: 17 },
      { x: 4, y: 17 },
      { x: 5, y: 17 },
      { x: 6, y: 18 },
      { x: 6, y: 19 },
      { x: 1, y: 18 },
      { x: 1, y: 19 },
    ],
  },
  {
    id: 4,
    badge: '④',
    label: '窓際テーブル④',
    shape: 'rect',
    x: 1,
    y: 13,
    w: 2,
    h: 2,
    seats: [
      { x: 1.9, y: 12.15, facing: 'down' },
      { x: 1.9, y: 15.35, facing: 'up' },
    ],
    primarySeatIndex: 0,
    interactTiles: [
      { x: 1, y: 12 },
      { x: 2, y: 12 },
      { x: 3, y: 13 },
      { x: 3, y: 14 },
      { x: 1, y: 15 },
      { x: 2, y: 15 },
    ],
  },
  {
    id: 5,
    badge: '⑤',
    label: '中央テーブル⑤',
    shape: 'rect',
    x: 5,
    y: 13,
    w: 3,
    h: 2,
    seats: [
      { x: 5.6, y: 12.15, facing: 'down' },
      { x: 7.2, y: 12.15, facing: 'down' },
      { x: 5.6, y: 15.35, facing: 'up' },
      { x: 7.2, y: 15.35, facing: 'up' },
    ],
    primarySeatIndex: 0,
    interactTiles: [
      { x: 5, y: 12 },
      { x: 6, y: 12 },
      { x: 7, y: 12 },
      { x: 4, y: 13 },
      { x: 4, y: 14 },
      { x: 8, y: 13 },
      { x: 8, y: 14 },
      { x: 5, y: 15 },
      { x: 6, y: 15 },
      { x: 7, y: 15 },
    ],
  },
  {
    id: 6,
    badge: '⑥',
    label: '北西テーブル⑥',
    shape: 'rect',
    x: 1,
    y: 3,
    w: 3,
    h: 2,
    seats: [
      { x: 1.7, y: 2.15, facing: 'down' },
      { x: 3.1, y: 2.15, facing: 'down' },
      { x: 1.7, y: 5.35, facing: 'up' },
      { x: 3.1, y: 5.35, facing: 'up' },
    ],
    primarySeatIndex: 1,
    interactTiles: [
      { x: 1, y: 2 },
      { x: 2, y: 2 },
      { x: 3, y: 2 },
      { x: 4, y: 3 },
      { x: 4, y: 4 },
      { x: 1, y: 5 },
      { x: 2, y: 5 },
      { x: 3, y: 5 },
    ],
  },
  {
    id: 7,
    badge: '⑦',
    label: '北テーブル⑦',
    shape: 'rect',
    x: 6,
    y: 3,
    w: 3,
    h: 2,
    seats: [
      { x: 7.4, y: 2.15, facing: 'down' },
      { x: 7.4, y: 5.35, facing: 'up' },
    ],
    primarySeatIndex: 0,
    interactTiles: [
      { x: 6, y: 2 },
      { x: 7, y: 2 },
      { x: 8, y: 2 },
      { x: 5, y: 3 },
      { x: 5, y: 4 },
      { x: 6, y: 5 },
      { x: 7, y: 5 },
      { x: 8, y: 5 },
    ],
  },
];

// 7 tray slots across the two center stainless prep counters (5 upper on y=9..13 + 2 lower on y=16..18)
// Note: North end of upper counter (x=16..17, y=8) is dedicated to the 3D Soup Pot!
export const TRAY_SLOTS: TraySlotDef[] = [
  { slotId: 0, x: 16, y: 9, interactTiles: [{ x: 15, y: 9 }, { x: 18, y: 9 }, { x: 15, y: 10 }] },
  { slotId: 1, x: 16, y: 11, interactTiles: [{ x: 15, y: 11 }, { x: 18, y: 11 }, { x: 15, y: 10 }] },
  { slotId: 2, x: 16, y: 13, interactTiles: [{ x: 15, y: 13 }, { x: 18, y: 13 }, { x: 16, y: 14 }] },
  { slotId: 3, x: 17, y: 10, interactTiles: [{ x: 18, y: 10 }, { x: 15, y: 10 }, { x: 18, y: 9 }] },
  { slotId: 4, x: 17, y: 12, interactTiles: [{ x: 18, y: 12 }, { x: 15, y: 12 }, { x: 18, y: 13 }] },
  { slotId: 5, x: 16, y: 16, interactTiles: [{ x: 15, y: 16 }, { x: 18, y: 16 }, { x: 16, y: 15 }] },
  { slotId: 6, x: 16, y: 18, interactTiles: [{ x: 15, y: 18 }, { x: 18, y: 18 }, { x: 16, y: 19 }] },
];

export const STATIONS: StationDef[] = [
  // Tea stations (2 locations in Hall)
  {
    id: 'tea_north',
    type: 'tea_station',
    label: 'お茶置き場（北）',
    subLabel: '湯呑み15個・魔法瓶',
    x: 6,
    y: 8,
    w: 3,
    h: 1,
    teaCupCount: 15,
    interactTiles: [
      { x: 6, y: 7 },
      { x: 7, y: 7 },
      { x: 8, y: 7 },
      { x: 5, y: 8 },
    ],
  },
  {
    id: 'tea_south',
    type: 'tea_station',
    label: 'お茶置き場（南）',
    subLabel: '湯呑み10個・魔法瓶',
    x: 9,
    y: 18,
    w: 1,
    h: 3,
    teaCupCount: 10,
    interactTiles: [
      { x: 8, y: 18 },
      { x: 8, y: 19 },
      { x: 8, y: 20 },
    ],
  },

  // 3 Commercial Refrigerators (North end of Kitchen)
  {
    id: 'fridge_salad',
    type: 'fridge',
    label: '業務用冷蔵庫①（サラダ）',
    subLabel: 'サラダ',
    x: 15,
    y: 5,
    w: 2,
    h: 1,
    fridgeKind: 'salad',
    interactTiles: [
      { x: 15, y: 6 },
      { x: 16, y: 6 },
    ],
  },
  {
    id: 'fridge_kobachi',
    type: 'fridge',
    label: '業務用冷蔵庫②（小鉢）',
    subLabel: '小鉢',
    x: 17,
    y: 5,
    w: 2,
    h: 1,
    fridgeKind: 'kobachi',
    interactTiles: [
      { x: 17, y: 6 },
      { x: 18, y: 6 },
    ],
  },
  {
    id: 'fridge_event_cake',
    type: 'fridge',
    label: '業務用冷蔵庫③（イベント・ケーキ）',
    subLabel: 'イベント・ケーキ',
    x: 19,
    y: 5,
    w: 2,
    h: 1,
    fridgeKind: 'event_cake',
    interactTiles: [
      { x: 19, y: 6 },
      { x: 20, y: 6 },
    ],
  },

  // Soup Pot Station placed on the north end of the upper center stainless prep counter!
  {
    id: 'soup_station',
    type: 'soup_station',
    label: 'スープ鍋（上側調理台）',
    subLabel: 'スープをよそう',
    x: 16,
    y: 8,
    w: 2,
    h: 1,
    interactTiles: [
      { x: 16, y: 7 },
      { x: 17, y: 7 },
      { x: 15, y: 8 },
      { x: 18, y: 8 },
    ],
  },

  // Center Stainless Prep Counters (2 islands — upper trays occupy y=9..13 below the soup pot)
  {
    id: 'prep_upper',
    type: 'prep_counter',
    label: 'ステンレス調理台（北）',
    subLabel: 'おぼん・盛付け',
    x: 16,
    y: 9,
    w: 2,
    h: 5,
    traySlotIds: [0, 1, 2, 3, 4],
    interactTiles: [
      { x: 15, y: 9 },
      { x: 15, y: 10 },
      { x: 15, y: 11 },
      { x: 15, y: 12 },
      { x: 15, y: 13 },
      { x: 18, y: 9 },
      { x: 18, y: 10 },
      { x: 18, y: 11 },
      { x: 18, y: 12 },
      { x: 18, y: 13 },
      { x: 16, y: 14 },
      { x: 17, y: 14 },
    ],
  },
  {
    id: 'prep_lower',
    type: 'prep_counter',
    label: 'ステンレス調理台（南）',
    subLabel: 'おぼん・盛付け',
    x: 16,
    y: 16,
    w: 2,
    h: 3,
    traySlotIds: [5, 6],
    interactTiles: [
      { x: 15, y: 16 },
      { x: 15, y: 17 },
      { x: 15, y: 18 },
      { x: 18, y: 16 },
      { x: 18, y: 17 },
      { x: 18, y: 18 },
      { x: 16, y: 15 },
      { x: 17, y: 15 },
    ],
  },

  // 3 Sinks (2 West, 1 East)
  {
    id: 'sink_west_1',
    type: 'sink',
    label: '洗い場（西・北）',
    subLabel: '食器を洗う',
    x: 13,
    y: 11,
    w: 1,
    h: 2,
    interactTiles: [
      { x: 14, y: 11 },
      { x: 14, y: 12 },
    ],
  },
  {
    id: 'sink_west_2',
    type: 'sink',
    label: '洗い場（西・南）',
    subLabel: '食器を洗う',
    x: 13,
    y: 13,
    w: 1,
    h: 2,
    interactTiles: [
      { x: 14, y: 13 },
      { x: 14, y: 14 },
    ],
  },
  {
    id: 'sink_east',
    type: 'sink',
    label: '洗い場（東）',
    subLabel: '食器を洗う',
    x: 20,
    y: 11,
    w: 1,
    h: 2,
    interactTiles: [
      { x: 19, y: 11 },
      { x: 19, y: 12 },
    ],
  },

  // Stainless Dish Cupboard (West kitchen)
  {
    id: 'dish_cupboard',
    type: 'dish_cupboard',
    label: 'ステンレス食器戸棚',
    subLabel: '洗った食器を戻す',
    x: 13,
    y: 8,
    w: 1,
    h: 3,
    interactTiles: [
      { x: 14, y: 8 },
      { x: 14, y: 9 },
      { x: 14, y: 10 },
    ],
  },

  // East Stove & Oven (Chef cooking stations)
  {
    id: 'stove_5',
    type: 'stove',
    label: 'コンロ5口（フライパン掛け）',
    subLabel: '料理長の調理場',
    x: 20,
    y: 14,
    w: 1,
    h: 4,
    interactTiles: [
      { x: 19, y: 14 },
      { x: 19, y: 15 },
      { x: 19, y: 16 },
      { x: 19, y: 17 },
    ],
  },
  {
    id: 'oven',
    type: 'oven',
    label: 'オーブン',
    x: 20,
    y: 18,
    w: 1,
    h: 1,
    interactTiles: [{ x: 19, y: 18 }],
  },
  {
    id: 'prep_east_small',
    type: 'bookshelf_decor',
    label: '東ステンレス調理台',
    x: 20,
    y: 13,
    w: 1,
    h: 1,
    interactTiles: [{ x: 19, y: 13 }],
  },

  // Southwest kitchen Coffee Pour-Over Station (right next to Register, per 見取り図!)
  {
    id: 'coffee_station',
    type: 'coffee_station',
    label: 'コーヒー用具置き場',
    subLabel: 'コーヒーを淹れる',
    x: 13,
    y: 18,
    w: 1,
    h: 2,
    interactTiles: [
      { x: 14, y: 18 },
      { x: 14, y: 19 },
    ],
  },

  // Register Counter (South end of kitchen)
  {
    id: 'register',
    type: 'register',
    label: '会計窓口（レジ）',
    subLabel: 'レジ会計',
    x: 14,
    y: 20,
    w: 4,
    h: 1,
    interactTiles: [
      { x: 14, y: 19 },
      { x: 15, y: 19 },
      { x: 16, y: 19 },
      { x: 17, y: 19 },
    ],
  },
];

export const DECOR_RECTS: DecorRect[] = [
  // Hall bookshelves (matching floor plan)
  { x: 6, y: 10, w: 3, h: 1, kind: 'bookshelf', label: '本棚', solid: true },
  { x: 9, y: 11, w: 1, h: 4, kind: 'bookshelf', label: '本棚', solid: true },

  // Kominka nostalgic props (from interior photos!)
  { x: 1, y: 7, w: 1, h: 1, kind: 'stove_heater', label: 'ストーブ', solid: true },
  { x: 1, y: 23, w: 1, h: 1, kind: 'mikan_stand', label: '島みかん', solid: true },

  // East kitchen decorative commercial rice cookers (3 units, pure background decoration!)
  { x: 20, y: 8, w: 1, h: 3, kind: 'rice_cookers', label: '炊飯ジャー3台', solid: true },

  // West kitchen lower cabinet (coffee_gear at y=18..19 is now interactive coffee_station in STATIONS!)
  { x: 13, y: 16, w: 1, h: 2, kind: 'stainless_cabinet', label: 'ステンレス戸棚', solid: true },

  // Outside register window: low bookshelf (Osakishimojima jam & cookies) + medium bookshelf
  { x: 14, y: 21, w: 4, h: 1, kind: 'jam_shelf', label: '島ジャム・クッキー棚', solid: true },
  { x: 18, y: 21, w: 3, h: 1, kind: 'medium_shelf', label: '本棚', solid: true },

  // South-east foyer decorations
  { x: 20, y: 23, w: 1, h: 3, kind: 'old_chairs', label: '古い椅子', solid: true },
  { x: 14, y: 28, w: 4, h: 1, kind: 'pamphlet_shelf', label: 'パンフレット棚', solid: true },

  // Back-of-house enclosed rooms
  { x: 17, y: 1, w: 4, h: 3, kind: 'toilet_room', label: 'トイレ', solid: true },
  { x: 18, y: 26, w: 3, h: 3, kind: 'staff_room', label: 'スタッフルーム（入室禁止）', solid: true },
];

export interface MapData {
  cols: number;
  rows: number;
  tiles: TileKind[][];
  solid: boolean[][];
}

export function buildMapData(): MapData {
  const tiles: TileKind[][] = [];
  const solid: boolean[][] = [];

  for (let y = 0; y < MAP_ROWS; y++) {
    const rowT: TileKind[] = [];
    const rowS: boolean[] = [];
    for (let x = 0; x < MAP_COLS; x++) {
      let t: TileKind = 'hall_wood';
      let isSolid = false;

      // Floor zones
      if (x >= 11 && x <= 12) {
        t = 'corridor_wood';
      } else if (x >= 13 && x <= 20 && y >= 5 && y <= 19) {
        t = 'kitchen_floor';
      } else if (x >= 13 && x <= 20 && y >= 1 && y <= 4) {
        t = 'corridor_wood';
      } else if (x >= 13 && x <= 20 && y >= 21 && y <= 28) {
        t = 'corridor_wood';
      }

      // Outer perimeter walls & windows
      if (x === 0 || x === MAP_COLS - 1 || y === 0 || y === MAP_ROWS - 1) {
        t = 'wall';
        isSolid = true;
      }

      // West windows (4 segments matching floor plan)
      if (x === 0 && ((y >= 1 && y <= 6) || (y >= 12 && y <= 16) || (y >= 18 && y <= 21) || (y >= 23 && y <= 27))) {
        t = 'window';
        isSolid = true;
      }
      // South window (under ② and ①)
      if (y === MAP_ROWS - 1 && x >= 1 && x <= 9) {
        t = 'window';
        isSolid = true;
      }
      // East kitchen window (behind 5-burner stove)
      if (x === MAP_COLS - 1 && y >= 14 && y <= 18) {
        t = 'window';
        isSolid = true;
      }
      // East back door (勝手口)
      if (x === MAP_COLS - 1 && (y === 5 || y === 6)) {
        t = 'back_door';
        isSolid = true;
      }
      // Main Entrance (出入り口)
      if (y === MAP_ROWS - 1 && x >= 10 && x <= 13) {
        t = 'entrance_mat';
        isSolid = true; // outer edge stops player leaving screen, inner y=28 is walkable mat
      }
      if (y === MAP_ROWS - 2 && (x === 11 || x === 12)) {
        t = 'entrance_mat';
      }

      // Interior dividing walls (matching 見取り図.jpg!)
      // 1. Upper hall/corridor wall (east of ⑦)
      if (x === 10 && y >= 1 && y <= 5) {
        t = 'wall';
        isSolid = true;
      }
      // 2. Thin divider wall between North Tea Shelf (y=8) and Bookshelf (y=10)
      if (y === 9 && x >= 6 && x <= 9) {
        t = 'wall';
        isSolid = true;
      }
      // 3. Mid vertical dividing wall (east of ⑤ & ③, down to y=20)
      if (x === 10 && y >= 9 && y <= 20) {
        t = 'wall';
        isSolid = true;
      }
      // 4. Horizontal wall separating ③'s sofa from ②/① (opening at x=9..10)
      if (y === 22 && x >= 1 && x <= 8) {
        t = 'wall';
        isSolid = true;
      }
      // 5. Short wall separating counter ① from main entrance
      if (x === 9 && (y === 27 || y === 28)) {
        t = 'wall';
        isSolid = true;
      }
      // 6. Register window wall at south end of kitchen (x=13..20, y=20)
      if (y === 20 && x >= 13 && x <= 20) {
        t = x >= 14 && x <= 18 ? 'register_window' : 'wall';
        isSolid = true;
      }
      // 7. Kitchen north-west corner divider pillar (y=5, x=13..14) - leave y=6..7 open for north kitchen entrance!
      if (y === 5 && (x === 13 || x === 14)) {
        t = 'wall';
        isSolid = true;
      }
      // 8. Slipper mat pass-through into kitchen (x=13, y=15)
      if (x === 13 && y === 15) {
        t = 'slipper_mat';
        isSolid = false;
      }

      rowT.push(t);
      rowS.push(isSolid);
    }
    tiles.push(rowT);
    solid.push(rowS);
  }

  // Mark tables (and ③'s sofa) solid
  for (const tbl of TABLES) {
    for (let dy = 0; dy < tbl.h; dy++) {
      for (let dx = 0; dx < tbl.w; dx++) {
        solid[tbl.y + dy][tbl.x + dx] = true;
      }
    }
    if (tbl.hasSofa) {
      for (let dy = 0; dy < tbl.hasSofa.h; dy++) {
        for (let dx = 0; dx < tbl.hasSofa.w; dx++) {
          solid[tbl.hasSofa.y + dy][tbl.hasSofa.x + dx] = true;
        }
      }
    }
  }

  // Mark stations solid
  for (const st of STATIONS) {
    for (let dy = 0; dy < st.h; dy++) {
      for (let dx = 0; dx < st.w; dx++) {
        solid[st.y + dy][st.x + dx] = true;
      }
    }
  }

  // Mark decor rects solid
  for (const d of DECOR_RECTS) {
    if (!d.solid) continue;
    for (let dy = 0; dy < d.h; dy++) {
      for (let dx = 0; dx < d.w; dx++) {
        if (d.kind === 'toilet_room') tiles[d.y + dy][d.x + dx] = 'toilet_floor';
        if (d.kind === 'staff_room') tiles[d.y + dy][d.x + dx] = 'staff_floor';
        solid[d.y + dy][d.x + dx] = true;
      }
    }
  }

  return { cols: MAP_COLS, rows: MAP_ROWS, tiles, solid };
}
