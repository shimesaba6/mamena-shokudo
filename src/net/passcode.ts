export interface IngredientItem {
  id: string;
  emoji: string;
  label: string;
}

export const PASSCODE_INGREDIENTS: IngredientItem[] = [
  { id: 'mikan', emoji: '🍊', label: 'みかん' },
  { id: 'lemon', emoji: '🍋', label: 'レモン' },
  { id: 'tai', emoji: '🐟', label: 'たい' },
  { id: 'tamanegi', emoji: '🧅', label: 'たまねぎ' },
  { id: 'ninjin', emoji: '🥕', label: 'にんじん' },
  { id: 'jagaimo', emoji: '🥔', label: 'じゃがいも' },
  { id: 'toriniku', emoji: '🍗', label: 'とりにく' },
  { id: 'tomato', emoji: '🍅', label: 'トマト' },
  { id: 'kyabetsu', emoji: '🥬', label: 'きゃべつ' },
  { id: 'okome', emoji: '🍚', label: 'おこめ' },
  { id: 'miso', emoji: '🍲', label: 'みそ' },
  { id: 'purin', emoji: '🍮', label: 'プリン' },
];

export function buildRoomPeerId(code: string[]): string {
  return `mamena-shokudo-v1-${code.join('-')}`;
}

export function getIngredientById(id: string): IngredientItem {
  return PASSCODE_INGREDIENTS.find((i) => i.id === id) ?? PASSCODE_INGREDIENTS[0];
}

export function pickRandomPasscode(): string[] {
  const out: string[] = [];
  for (let i = 0; i < 3; i++) {
    const item = PASSCODE_INGREDIENTS[Math.floor(Math.random() * PASSCODE_INGREDIENTS.length)];
    out.push(item.id);
  }
  return out;
}
