import type { SeasonalEventMenu } from '../types/game';

interface SeasonalEventRule {
  startMonth: number;
  startDay: number;
  endMonth: number;
  endDay: number;
  menu: SeasonalEventMenu;
}

/**
 * 現実のカレンダー（月日）と連動する大崎下島・まめな食堂の季節限定イベントメニュー（全12種）
 * デバッグ用URLクエリ（例: ?date=12-31, ?date=01-01, ?date=12-25）での上書き確認にも対応。
 */
export const SEASONAL_EVENT_RULES: SeasonalEventRule[] = [
  {
    startMonth: 12,
    startDay: 30,
    endMonth: 12,
    endDay: 31,
    menu: {
      id: 'toshikoshi_soba',
      name: '年越しそば',
      shortName: '年越しそば',
      icon: '🍜',
      seasonTag: '大晦日限定',
      color: '#7a5230',
      priceYen: 800,
    },
  },
  {
    startMonth: 1,
    startDay: 1,
    endMonth: 1,
    endDay: 7,
    menu: {
      id: 'ozoni',
      name: 'お雑煮',
      shortName: 'お雑煮',
      icon: '🍲',
      seasonTag: 'お正月限定',
      color: '#e8d7b0',
      priceYen: 800,
    },
  },
  {
    startMonth: 2,
    startDay: 1,
    endMonth: 2,
    endDay: 4,
    menu: {
      id: 'ehomaki',
      name: '恵方巻き',
      shortName: '恵方巻き',
      icon: '🍣',
      seasonTag: '節分限定',
      color: '#2e3336',
      priceYen: 800,
    },
  },
  {
    startMonth: 2,
    startDay: 10,
    endMonth: 2,
    endDay: 14,
    menu: {
      id: 'choco_sweets',
      name: '島チョコスイーツ',
      shortName: '島チョコ',
      icon: '🍫',
      seasonTag: 'バレンタイン限定',
      color: '#5c3322',
      priceYen: 800,
    },
  },
  {
    startMonth: 3,
    startDay: 1,
    endMonth: 3,
    endDay: 3,
    menu: {
      id: 'chirashi',
      name: 'ちらし寿司',
      shortName: 'ちらし寿司',
      icon: '🎎',
      seasonTag: 'ひな祭り限定',
      color: '#f2a2a8',
      priceYen: 800,
    },
  },
  {
    startMonth: 3,
    startDay: 25,
    endMonth: 4,
    endDay: 10,
    menu: {
      id: 'hanami_dango',
      name: '三色だんごセット',
      shortName: '三色だんご',
      icon: '🍡',
      seasonTag: '春のお花見限定',
      color: '#f2a5ba',
      priceYen: 800,
    },
  },
  {
    startMonth: 5,
    startDay: 1,
    endMonth: 5,
    endDay: 5,
    menu: {
      id: 'kashiwamochi',
      name: 'かしわもち',
      shortName: 'かしわもち',
      icon: '🍃',
      seasonTag: 'こどもの日限定',
      color: '#5f9148',
      priceYen: 800,
    },
  },
  {
    startMonth: 7,
    startDay: 1,
    endMonth: 7,
    endDay: 7,
    menu: {
      id: 'tanabata_somen',
      name: '七夕そうめん',
      shortName: '七夕そうめん',
      icon: '🎋',
      seasonTag: '七夕限定',
      color: '#e8eff2',
      priceYen: 800,
    },
  },
  {
    startMonth: 8,
    startDay: 10,
    endMonth: 8,
    endDay: 20,
    menu: {
      id: 'lemon_kakigori',
      name: '大崎下島レモンかき氷',
      shortName: '島レモン氷',
      icon: '🍧',
      seasonTag: '真夏・お盆限定',
      color: '#f7e672',
      priceYen: 800,
    },
  },
  {
    startMonth: 9,
    startDay: 15,
    endMonth: 9,
    endDay: 30,
    menu: {
      id: 'tsukimi_dango',
      name: 'お月見だんご',
      shortName: 'お月見だんご',
      icon: '🌕',
      seasonTag: 'お月見限定',
      color: '#f5e8c4',
      priceYen: 800,
    },
  },
  {
    startMonth: 10,
    startDay: 25,
    endMonth: 10,
    endDay: 31,
    menu: {
      id: 'pumpkin_pudding',
      name: 'かぼちゃプリン',
      shortName: 'かぼちゃプリン',
      icon: '🎃',
      seasonTag: 'ハロウィン限定',
      color: '#eb9028',
      priceYen: 800,
    },
  },
  {
    startMonth: 12,
    startDay: 20,
    endMonth: 12,
    endDay: 25,
    menu: {
      id: 'xmas_cake',
      name: 'クリスマスミニケーキ',
      shortName: 'Xmasケーキ',
      icon: '🎂',
      seasonTag: 'クリスマス限定',
      color: '#f55d6e',
      priceYen: 800,
    },
  },
];

/**
 * URLクエリ（?date=MM-DD または ?date=YYYY-MM-DD）があれば優先して月日を取得し、
 * 無ければ端末の現在日時から月日を取得する。
 */
export function resolveActiveMonthDay(now: Date = new Date()): { month: number; day: number; overridden: boolean } {
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('date');
    if (raw) {
      const m1 = raw.trim().match(/^(\d{1,2})[-/](\d{1,2})$/);
      const m2 = raw.trim().match(/^\d{4}[-/](\d{1,2})[-/](\d{1,2})$/);
      const match = m1 ?? m2;
      if (match) {
        const month = Number(match[1]);
        const day = Number(match[2]);
        if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
          return { month, day, overridden: true };
        }
      }
    }
  } catch {
    // Ignore non-browser environments
  }
  return { month: now.getMonth() + 1, day: now.getDate(), overridden: false };
}

export function getSeasonalEventForMonthDay(month: number, day: number): SeasonalEventMenu | null {
  const md = month * 100 + day;
  for (const r of SEASONAL_EVENT_RULES) {
    const s = r.startMonth * 100 + r.startDay;
    const e = r.endMonth * 100 + r.endDay;
    if (md >= s && md <= e) {
      return { ...r.menu };
    }
  }
  return null;
}

export function getActiveSeasonalEvent(now: Date = new Date()): SeasonalEventMenu | null {
  const { month, day } = resolveActiveMonthDay(now);
  return getSeasonalEventForMonthDay(month, day);
}
