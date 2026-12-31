export type WeatherKind = 'sunny' | 'cloudy' | 'rainy' | 'snowy';
export type SeasonKind = 'spring' | 'summer' | 'autumn' | 'winter';
export type HangoutAmbientTrack = 'wave' | 'rain';
export type HangoutAmbientMode = 'auto' | 'wave' | 'rain';

/**
 * くつろぐモードの環境音トラック決定：
 * - 自動（auto）：晴れ・くもり・天気未取得 → wave.mp3 ／ 雨・雪・雷などの悪天候 → rain.mp3
 * - 手動（wave / rain）：選択した環境音を優先再生
 */
export function resolveHangoutAmbientTrack(
  mode: HangoutAmbientMode,
  weather: WeatherKind | null | undefined
): HangoutAmbientTrack {
  if (mode === 'wave') return 'wave';
  if (mode === 'rain') return 'rain';
  if (weather === 'rainy' || weather === 'snowy') return 'rain';
  return 'wave';
}

export interface IslandEnvironment {
  weather: WeatherKind;
  season: SeasonKind;
  weatherCode: number | null;
  temperatureC: number | null;
  isLiveApi: boolean;
}

const WEATHER_LABELS: Record<WeatherKind, { icon: string; label: string }> = {
  sunny: { icon: '☀', label: '晴れ' },
  cloudy: { icon: '☁', label: '曇り' },
  rainy: { icon: '☔', label: '雨' },
  snowy: { icon: '❄', label: '雪' },
};

const SEASON_LABELS: Record<SeasonKind, string> = {
  spring: '春',
  summer: '夏',
  autumn: '秋',
  winter: '冬',
};

export function getCurrentSeason(date: Date = new Date()): SeasonKind {
  const month = date.getMonth() + 1; // 1..12
  if (month >= 3 && month <= 5) return 'spring';
  if (month >= 6 && month <= 8) return 'summer';
  if (month >= 9 && month <= 11) return 'autumn';
  return 'winter';
}

export function mapWmoCodeToWeather(code: number): WeatherKind {
  if (code === 0 || code === 1) return 'sunny';
  if (code === 2 || code === 3 || code === 45 || code === 48) return 'cloudy';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snowy';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || (code >= 95 && code <= 99)) {
    return 'rainy';
  }
  return 'sunny';
}

export function createDefaultEnvironment(): IslandEnvironment {
  return {
    weather: 'sunny',
    season: getCurrentSeason(),
    weatherCode: null,
    temperatureC: null,
    isLiveApi: false,
  };
}

/**
 * Open-Meteo API（無料・APIキー不要）で広島県呉市豊町久比・大崎下島付近の現在天気＆気温を取得する。
 * オフラインや通信失敗時はエラーを出さずデフォルトの「晴れ」（気温非表示）にフォールバックする。
 */
export async function fetchOsakishimojimaWeather(): Promise<IslandEnvironment> {
  const season = getCurrentSeason();
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 4500);

  try {
    const res = await fetch(
      'https://api.open-meteo.com/v1/forecast?latitude=34.18&longitude=132.85&current=weather_code,temperature_2m',
      { signal: controller.signal }
    );
    if (!res.ok) {
      return { weather: 'sunny', season, weatherCode: null, temperatureC: null, isLiveApi: false };
    }
    const data = (await res.json()) as {
      current?: { weather_code?: number; temperature_2m?: number };
    };
    const code = data?.current?.weather_code;
    const rawTemp = data?.current?.temperature_2m;
    const temperatureC =
      typeof rawTemp === 'number' && Number.isFinite(rawTemp) ? Math.round(rawTemp) : null;

    if (typeof code !== 'number' || !Number.isFinite(code)) {
      return { weather: 'sunny', season, weatherCode: null, temperatureC, isLiveApi: false };
    }
    return {
      weather: mapWmoCodeToWeather(code),
      season,
      weatherCode: code,
      temperatureC,
      isLiveApi: true,
    };
  } catch {
    // Offline or network timeout -> quietly fall back to sunny Setouchi daytime without temperature
    return { weather: 'sunny', season, weatherCode: null, temperatureC: null, isLiveApi: false };
  } finally {
    window.clearTimeout(timer);
  }
}

export function formatEnvironmentBadge(env: IslandEnvironment, compact = false): string {
  const w = WEATHER_LABELS[env.weather] ?? WEATHER_LABELS.sunny;
  const s = SEASON_LABELS[env.season] ?? '冬';
  const tempSuffix =
    typeof env.temperatureC === 'number' && Number.isFinite(env.temperatureC)
      ? ` ${Math.round(env.temperatureC)}℃`
      : '';
  return compact
    ? `${w.icon} ${w.label}（${s}）${tempSuffix}`
    : `${w.icon} 大崎下島・${w.label}（${s}）${tempSuffix}`;
}
