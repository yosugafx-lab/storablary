// ストブラリ — 組み込みタグ taxonomy + 表示ラベル(refined-1 の defaults.ja.js を昇格)
//
// 設計方針:
// - 内部 `name` は ASCII slug のまま維持(DB key 安定性、A11)
// - 画面表示用に `label_ja` を併記(必須)
// - 種別 (kind) も内部値は英数字、表示は KIND_LABELS_JA で日本語化

export const BUILTIN_TAGS = [
  // theme(主題)
  { name: 'father-son',       kind: 'theme', parent: null,   label_ja: '父と子' },
  { name: 'mother-daughter',  kind: 'theme', parent: null,   label_ja: '母と娘' },
  { name: 'generation-gap',   kind: 'theme', parent: null,   label_ja: '世代の断絶' },
  { name: 'forbidden-love',   kind: 'theme', parent: 'love', label_ja: '禁じられた恋' },
  { name: 'unrequited-love',  kind: 'theme', parent: 'love', label_ja: '片想い' },
  { name: 'love',             kind: 'theme', parent: null,   label_ja: '愛' },
  { name: 'loss',             kind: 'theme', parent: null,   label_ja: '喪失' },
  { name: 'identity',         kind: 'theme', parent: null,   label_ja: '自己同一性' },
  { name: 'redemption',       kind: 'theme', parent: null,   label_ja: '贖罪' },
  { name: 'sacrifice',        kind: 'theme', parent: null,   label_ja: '犠牲' },

  // motif(モチーフ)
  { name: 'door',             kind: 'motif', parent: null,   label_ja: '扉' },
  { name: 'mirror',           kind: 'motif', parent: null,   label_ja: '鏡' },
  { name: 'rain',             kind: 'motif', parent: null,   label_ja: '雨' },
  { name: 'staircase',        kind: 'motif', parent: null,   label_ja: '階段' },
  { name: 'letter',           kind: 'motif', parent: null,   label_ja: '手紙' },

  // archetype(アーキタイプ)
  { name: 'mentor',           kind: 'archetype', parent: null, label_ja: '師' },
  { name: 'trickster',        kind: 'archetype', parent: null, label_ja: 'トリックスター' },
  { name: 'shadow',           kind: 'archetype', parent: null, label_ja: '影' },
  { name: 'herald',           kind: 'archetype', parent: null, label_ja: '使者' },
  { name: 'guardian',         kind: 'archetype', parent: null, label_ja: '守護者' },

  // setting(舞台)
  { name: 'station',          kind: 'setting', parent: null, label_ja: '駅' },
  { name: 'rooftop',          kind: 'setting', parent: null, label_ja: '屋上' },
  { name: 'kitchen',          kind: 'setting', parent: null, label_ja: '台所' },
  { name: 'hospital',         kind: 'setting', parent: null, label_ja: '病院' },

  // emotion(感情)
  { name: 'longing',          kind: 'emotion', parent: null, label_ja: '憧憬' },
  { name: 'shame',            kind: 'emotion', parent: null, label_ja: '羞恥' },
  { name: 'awe',              kind: 'emotion', parent: null, label_ja: '畏れ' },
  { name: 'envy',             kind: 'emotion', parent: null, label_ja: '嫉妬' },

  // technique(技法、創作術)
  { name: 'show-dont-tell',     kind: 'technique', parent: null, label_ja: '描写優先(語らず見せる)' },
  { name: 'iceberg',            kind: 'technique', parent: null, label_ja: '氷山理論' },
  { name: 'in-medias-res',      kind: 'technique', parent: null, label_ja: '物語中盤からの開始' },
  { name: 'unreliable-narrator',kind: 'technique', parent: null, label_ja: '信頼できない語り手' },

  // genre(ジャンル)
  { name: 'mystery',          kind: 'genre', parent: null, label_ja: 'ミステリー' },
  { name: 'sf',               kind: 'genre', parent: null, label_ja: 'SF' },
  { name: 'fantasy',          kind: 'genre', parent: null, label_ja: 'ファンタジー' },
  { name: 'romance',          kind: 'genre', parent: null, label_ja: '恋愛' },
  { name: 'literary',         kind: 'genre', parent: null, label_ja: '純文学' },
];

// kind の日本語表示用ラベル
export const KIND_LABELS_JA = {
  theme:     '主題',
  motif:     'モチーフ',
  archetype: 'アーキタイプ',
  setting:   '舞台',
  emotion:   '感情',
  technique: '技法',
  genre:     'ジャンル',
  custom:    '自由タグ',
};

// 種別の表示順
export const KIND_ORDER = [
  'theme', 'motif', 'archetype', 'setting',
  'emotion', 'technique', 'genre', 'custom',
];

// 抜き書きの種別(画面選択肢)
export const SNIPPET_TYPES = [
  { value: 'quote',     label: '引用' },
  { value: 'insight',   label: '気づき' },
  { value: 'dialogue',  label: '台詞' },
  { value: 'scene',     label: '場面描写' },
  { value: 'craft-tip', label: '創作術メモ' },
  { value: 'idea',      label: 'アイデア' },
];

// タグの label_ja を取得するヘルパー
export function getTagLabelJa(tagOrName, builtinTags = BUILTIN_TAGS) {
  if (!tagOrName) return '';
  if (typeof tagOrName === 'object') {
    if (tagOrName.label_ja) return tagOrName.label_ja;
    const hit = builtinTags.find((t) => t.name === tagOrName.name);
    return hit?.label_ja || tagOrName.name || '';
  }
  const hit = builtinTags.find((t) => t.name === tagOrName);
  return hit?.label_ja || tagOrName;
}
