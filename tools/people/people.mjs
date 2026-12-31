// Who gets built: each body's shape and what it wears. The game then dyes the cloth and hair and picks the skin per
// character (kysgo/skins.js, story.js: look.person). Every item named here is one the packs' own files mark CC0 with no
// other licence line, and none is another owner's character (assets inventory, Dec 30 2026; build.mjs refuses
// anything on excluded.json).
const shape = (sex, race = 'caucasian', age = 'young', muscle = 'average', weight = 'average') => [[`macrodetails/universal-${sex}-${age}-${muscle}muscle-${weight}weight`, 1], [`macrodetails/${race}-${sex}-${age}`, 1]];
const face = (eye = 'brown', brow = 'eyebrow001', lash = 'eyelashes01') => [{ item: 'low-poly', material: 'materials/' + eye, kind: 'eye', as: 'eyes', keepBody: true }, { item: brow, alpha: true, kind: 'hair', as: 'brows', keepBody: true, neutral: true }, { item: lash, alpha: true, kind: 'hair', as: 'lashes', keepBody: true }];
const hair = (item) => ({ item, alpha: true, kind: 'hair', as: 'hair', neutral: true });
const top = (item, puff = 0.5) => ({ item, as: 'top', neutral: true, puff }), legs = (item) => ({ item, as: 'legs', neutral: true }), shoes = (item = 'toigo_ankle_boots_male') => ({ item, as: 'shoes', neutral: true }), gloves = () => ({ item: 'toigo_gloves_short', as: 'gloves', neutral: true });
// a plain tee and jeans: the two pieces of one MakeHuman outfit, each dyed by itself (its chest logo is painted out of the texture). They replace
// the frayed 'crude' tee (ragged hem by design, cut-outs) and the 392-triangle cargo trousers, which opened at a bent knee
const OUTFIT = { item: 'male_casualsuit04', split: true, neutral: true, patch: [[0.49, 0.09, 0.635, 0.245]] }, TEE = { ...OUTFIT, only: 'top' }, JEANS = { ...OUTFIT, only: 'legs' };
// a plain long-sleeved top (the same maker's outfit 02, logo painted out). It replaces the polo shirt, whose mesh is a low-count sculpt of creases that read as torn flaps
const LONG = { item: 'male_casualsuit02', split: true, only: 'top', neutral: true, patch: [[0.49, 0.09, 0.635, 0.245]] };
export const SKINS = ['young_caucasian_male', 'young_caucasian_male2', 'middleage_caucasian_male', 'old_caucasian_male', 'young_african_male', 'middleage_african_male', 'old_african_male', 'young_asian_male', 'middleage_asian_male', 'young_caucasian_female', 'middleage_caucasian_female', 'old_caucasian_female', 'young_african_female', 'young_asian_female'];
export const PEOPLE = [
  { name: 'man_tee', shape: shape('male'), skin: 'young_caucasian_male', wear: [...face('brownlight'), hair('short02'), OUTFIT, shoes()] },
  { name: 'man_gloves', shape: shape('male'), skin: 'young_caucasian_male', wear: [...face('brownlight'), hair('short04'), OUTFIT, shoes(), gloves()] },
  { name: 'man_polo', shape: shape('male', 'caucasian', 'young', 'max'), skin: 'middleage_caucasian_male', wear: [...face('blue', 'eyebrow002'), hair('short01'), LONG, legs('toigo_wool_pants'), shoes()] },
  { name: 'man_sweater', shape: shape('male', 'caucasian', 'old'), skin: 'old_caucasian_male', wear: [...face('grey', 'eyebrow006'), hair('short01'), top('toigo_fisherman_sweater'), legs('toigo_wool_pants'), shoes()] },
  { name: 'man_work', shape: shape('male', 'african', 'young', 'max'), skin: 'middleage_african_male', wear: [...face('brown', 'eyebrow003'), hair('short04'), { item: 'male_worksuit01', as: 'suit' }, shoes()] },
  { name: 'man_suit', shape: shape('male'), skin: 'middleage_caucasian_male', wear: [...face('blue', 'eyebrow002'), hair('short02'), { item: 'male_elegantsuit01', as: 'suit' }, { item: 'shoes02', as: 'shoes' }] },
  { name: 'man_trunks', shape: shape('male'), skin: 'young_caucasian_male', wear: [...face('brownlight'), hair('short02'), { make: 'briefs', as: 'legs' }] },
  { name: 'man_trunks_big', shape: shape('male', 'caucasian', 'young', 'average', 'max'), skin: 'middleage_caucasian_male', wear: [...face('brown'), hair('short04'), { make: 'briefs', as: 'legs', leg: 12 }] },
  { name: 'man_shorts', shape: shape('male', 'caucasian', 'young', 'max'), skin: 'young_caucasian_male2', wear: [...face('green', 'eyebrow004'), hair('long01'), TEE, legs('cortu_jeans_shorts'), shoes()] },
  { name: 'woman_tee', shape: shape('female'), skin: 'young_caucasian_female', wear: [...face('green', 'eyebrow009', 'eyelashes02'), hair('ponytail01'), { ...top('toigo_basic_tucked_t-shirt', 0.3), tucked: true }, JEANS, shoes('toigo_ankle_boots_female')] },
  { name: 'woman_office', shape: shape('female', 'caucasian', 'young', 'average', 'max'), skin: 'middleage_caucasian_female', wear: [...face('blue', 'eyebrow010', 'eyelashes02'), hair('bob01'), LONG, legs('toigo_wool_pants'), shoes('toigo_ankle_boots_female')] },
  { name: 'woman_old_dress', shape: shape('female', 'caucasian', 'old'), skin: 'old_caucasian_female', wear: [...face('grey', 'eyebrow011', 'eyelashes02'), hair('bob02'), { item: 'toigo_dress_with_tiered_skirt', as: 'dress' }, shoes('toigo_ankle_boots_female')] },
];
