import type { DifficultyKey, EvaluationResult } from '../types/game';

export interface SalesRankEntry {
  id: string;
  salesYen: number;
  score: number;
  rank: 'S' | 'A' | 'B' | 'C';
  titleName: string;
  playerCount: number; // 1..4
  dateText: string;
  timestamp: number;
}

export type SalesRankingsByDiff = Record<DifficultyKey, SalesRankEntry[]>;

export interface RecordRankingOutcome {
  entryId: string | null;
  placedRank: number | null; // 1..5 if entered TOP 5
  isNewTop1: boolean;
}

const RANKING_STORAGE_KEY = 'mamena_shokudo_sales_ranking_v1';
const MAX_ENTRIES_PER_DIFF = 5;

function createEmptyRankings(): SalesRankingsByDiff {
  return { easy: [], normal: [], hard: [] };
}

function formatDateCompact(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = d.getMonth() + 1;
  const day = d.getDate();
  return `${y}/${m}/${day}`;
}

function sanitizeList(raw: unknown): SalesRankEntry[] {
  if (!Array.isArray(raw)) return [];
  const valid: SalesRankEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<SalesRankEntry>;
    if (typeof obj.salesYen !== 'number' || !Number.isFinite(obj.salesYen) || obj.salesYen <= 0) {
      continue;
    }
    const rank =
      obj.rank === 'S' || obj.rank === 'A' || obj.rank === 'B' || obj.rank === 'C'
        ? obj.rank
        : 'C';
    valid.push({
      id: typeof obj.id === 'string' && obj.id ? obj.id : `${Date.now()}-${Math.random()}`,
      salesYen: Math.round(obj.salesYen),
      score: typeof obj.score === 'number' && Number.isFinite(obj.score) ? Math.round(obj.score) : 0,
      rank,
      titleName: typeof obj.titleName === 'string' ? obj.titleName : '島ねこ店員',
      playerCount:
        typeof obj.playerCount === 'number' && obj.playerCount >= 1 && obj.playerCount <= 4
          ? Math.round(obj.playerCount)
          : 1,
      dateText: typeof obj.dateText === 'string' && obj.dateText ? obj.dateText : formatDateCompact(Date.now()),
      timestamp: typeof obj.timestamp === 'number' ? obj.timestamp : Date.now(),
    });
  }
  valid.sort((a, b) => {
    if (b.salesYen !== a.salesYen) return b.salesYen - a.salesYen;
    if (b.score !== a.score) return b.score - a.score;
    return b.timestamp - a.timestamp;
  });
  return valid.slice(0, MAX_ENTRIES_PER_DIFF);
}

export function loadAllRankings(): SalesRankingsByDiff {
  try {
    const raw = window.localStorage.getItem(RANKING_STORAGE_KEY);
    if (!raw) return createEmptyRankings();
    const parsed = JSON.parse(raw) as Partial<Record<DifficultyKey, unknown>>;
    return {
      easy: sanitizeList(parsed.easy),
      normal: sanitizeList(parsed.normal),
      hard: sanitizeList(parsed.hard),
    };
  } catch {
    return createEmptyRankings();
  }
}

function saveAllRankings(data: SalesRankingsByDiff): void {
  try {
    window.localStorage.setItem(RANKING_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota or private mode restrictions
  }
}

/**
 * 営業終了時の売上を難易度別 TOP 5 ランキングへ登録する（ソロ・ホスト・ゲスト共通）
 */
export function recordShiftSales(
  difficultyKey: DifficultyKey,
  result: EvaluationResult
): RecordRankingOutcome {
  const salesYen = Math.max(0, Math.round(result.metrics.totalSalesYen || 0));
  if (salesYen <= 0) {
    return { entryId: null, placedRank: null, isNewTop1: false };
  }

  const all = loadAllRankings();
  const list = all[difficultyKey] ?? [];
  const prevTopSales = list[0]?.salesYen ?? 0;

  const now = Date.now();
  const entry: SalesRankEntry = {
    id: `${now}-${Math.floor(Math.random() * 100000)}`,
    salesYen,
    score: result.totalScore,
    rank: result.rank,
    titleName: result.titleName,
    playerCount: Math.max(1, Math.min(4, result.playerCount || 1)),
    dateText: formatDateCompact(now),
    timestamp: now,
  };

  const merged = [...list, entry].sort((a, b) => {
    if (b.salesYen !== a.salesYen) return b.salesYen - a.salesYen;
    if (b.score !== a.score) return b.score - a.score;
    return b.timestamp - a.timestamp;
  });
  const top5 = merged.slice(0, MAX_ENTRIES_PER_DIFF);
  const idx = top5.findIndex((e) => e.id === entry.id);

  all[difficultyKey] = top5;
  saveAllRankings(all);

  if (idx === -1) {
    return { entryId: null, placedRank: null, isNewTop1: false };
  }
  return {
    entryId: entry.id,
    placedRank: idx + 1,
    isNewTop1: idx === 0 && (list.length === 0 || salesYen >= prevTopSales),
  };
}

export function clearRankings(difficultyKey?: DifficultyKey): SalesRankingsByDiff {
  const all = loadAllRankings();
  if (difficultyKey) {
    all[difficultyKey] = [];
  } else {
    all.easy = [];
    all.normal = [];
    all.hard = [];
  }
  saveAllRankings(all);
  return all;
}
