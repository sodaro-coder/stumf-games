// Who gets built: each body's shape and what it wears. The game then dyes the cloth and hair and picks the skin per
// character (kysgo/skins.js, story.js: look.person). Every item named here is one the packs' own files mark CC0 with no
// other licence line, and none is another owner's character (assets inventory, Dec 30 2026; build.mjs refuses
// anything on excluded.json).
const shape = (sex, race = 'caucasian', age = 'young', muscle = 'average', weight = 'average') => [[`macrodetails/universal-${sex}-${age}-${muscle}muscle-${weight}weight`, 1], [`macrodetails/${race}-${sex}-${age}`, 1]];
// eyes, brows and lashes (soft: fine hairs drawn blended, not cut out), and the teeth and tongue behind the lips
const face = (eye = 'brown', brow = 'eyebrow001', lash = 'eyelashes01') => [{ item: 'low-poly', material: 'materials/' + eye, kind: 'eye', as: 'eyes', keepBody: true }, { item: brow, alpha: true, soft: true, kind: 'hair', as: 'brows', keepBody: true, neutral: true }, { item: lash, alpha: true, soft: true, kind: 'hair', as: 'lashes', keepBody: true },
  { item: 'teeth_base', kind: 'teeth', as: 'teeth', keepBody: true, size: 512 }, { item: 'tongue01', kind: 'teeth', as: 'tongue', keepBody: true, size: 512 }];
const hair = (item) => ({ item, alpha: true, kind: 'hair', as: 'hair', neutral: true });
const top = (item, puff = 0.5) => ({ item, as: 'top', neutral: true, puff }), legs = (item) => ({ item, as: 'legs', neutral: true }), shoes = (item = 'toigo_ankle_boots_male') => ({ item, as: 'shoes', neutral: true }), gloves = () => ({ item: 'toigo_gloves_short', as: 'gloves', neutral: true });
// a plain tee and jeans: the two pieces of one MakeHuman outfit, each dyed by itself (its chest logo is painted out of the texture). They replace
// the frayed 'crude' tee (ragged hem by design, cut-outs) and the 392-triangle cargo trousers, which opened at a bent knee
const OUTFIT = { item: 'male_casualsuit04', split: true, neutral: true, patch: [[0.49, 0.09, 0.635, 0.245]] }, TEE = { ...OUTFIT, only: 'top' }, JEANS = { ...OUTFIT, only: 'legs' };
// a plain long-sleeved top (the same maker's outfit 02, logo painted out). It replaces the polo shirt, whose mesh is a low-count sculpt of creases that read as torn flaps
const LONG = { item: 'male_casualsuit02', split: true, only: 'top', neutral: true, patch: [[0.49, 0.09, 0.635, 0.245]] };
export const SKINS = ['young_caucasian_male', 'young_caucasian_male2', 'middleage_caucasian_male', 'old_caucasian_male', 'young_african_male', 'middleage_african_male', 'old_african_male', 'young_asian_male', 'middleage_asian_male', 'young_caucasian_female', 'middleage_caucasian_female', 'old_caucasian_female', 'young_african_female', 'young_asian_female'];
export const PEOPLE = [
  { name: 'man_tee', shape: [['macrodetails/universal-male-young-averagemuscle-averageweight', 0.55], ['macrodetails/universal-male-young-maxmuscle-averageweight', 0.45], ['macrodetails/caucasian-male-young', 1]], skin: 'young_caucasian_male', wear: [...face('brownlight'), hair('short01'), OUTFIT, { item: 'shoes02', as: 'shoes' }] },   // (laced leather trainers with their own photo texture: the dyed ankle boots have a blank one and read as grey blobs)
  { name: 'man_gloves', shape: shape('male'), skin: 'young_caucasian_male', wear: [...face('brownlight'), hair('short04'), OUTFIT, shoes(), gloves()] },
  { name: 'man_polo', shape: shape('male', 'caucasian', 'young', 'max'), skin: 'middleage_caucasian_male', wear: [...face('blue', 'eyebrow002'), hair('short01'), LONG, legs('toigo_wool_pants'), shoes()] },
  { name: 'man_sweater', shape: shape('male', 'caucasian', 'old'), skin: 'old_caucasian_male', wear: [...face('grey', 'eyebrow006'), hair('short01'), top('toigo_fisherman_sweater'), legs('toigo_wool_pants'), shoes()] },
  { name: 'man_work', shape: shape('male', 'african', 'young', 'max'), skin: 'middleage_african_male', wear: [...face('brown', 'eyebrow003'), hair('short04'), { item: 'male_worksuit01', as: 'suit' }, shoes()] },
  { name: 'man_suit', shape: shape('male'), skin: 'middleage_caucasian_male', wear: [...face('blue', 'eyebrow002'), hair('short02'), { item: 'male_elegantsuit01', as: 'suit' }, { item: 'shoes04', as: 'shoes' }] },   // (black laced leather shoes: he wore the tee's trainers with his suit)
  { name: 'man_trunks', shape: shape('male'), skin: 'young_caucasian_male', wear: [...face('brownlight'), hair('short02'), { make: 'briefs', as: 'legs' }] },
  { name: 'man_trunks_big', shape: shape('male', 'caucasian', 'young', 'average', 'max'), skin: 'middleage_caucasian_male', wear: [...face('brown'), hair('short04'), { make: 'briefs', as: 'legs', leg: 12 }] },
  { name: 'man_shorts', shape: shape('male', 'caucasian', 'young', 'max'), skin: 'young_caucasian_male2', wear: [...face('green', 'eyebrow004'), hair('long01'), TEE, legs('cortu_jeans_shorts'), shoes()] },
  { name: 'woman_tee', shape: shape('female'), skin: 'young_caucasian_female', wear: [...face('green', 'eyebrow009', 'eyelashes02'), hair('ponytail01'), { ...top('toigo_basic_tucked_t-shirt', 0.3), tucked: true }, JEANS, shoes('toigo_ankle_boots_female')] },
  { name: 'woman_office', shape: shape('female', 'caucasian', 'young', 'average', 'max'), skin: 'middleage_caucasian_female', wear: [...face('blue', 'eyebrow010', 'eyelashes02'), hair('cortu_short_messy_hair'), LONG, legs('toigo_wool_pants'), shoes('toigo_ankle_boots_female')] },
  { name: 'woman_old_dress', shape: shape('female', 'caucasian', 'old'), skin: 'old_caucasian_female', wear: [...face('grey', 'eyebrow011', 'eyelashes02'), hair('culturalibre_hair_05'), { item: 'toigo_dress_with_tiered_skirt', as: 'dress' }, shoes('toigo_ankle_boots_female')], full: { dress: 17400 } },   // (this hair is heavier than the bob it replaced: the dress gives up 8% of its triangles so the body stays under 48,000)
];

// ---- a face of their own for each body: MakeHuman's face shapes (targets/<part>/<name>), mild values so nobody is a
// caricature; '*' stands for both sides (l- and r-). No one here is modelled on a real person.
const F = (o) => Object.entries(o).flatMap(([t, w]) => (t.includes('*') ? [[t.replace('*', 'l'), w], [t.replace('*', 'r'), w]] : [[t, w]]));
export const FACES = {
  // the gamer: young, lean, a narrow nose turned up a little, ears that stand out
  man_tee: F({ 'head/head-oval': 0.5, 'nose/nose-scale-horiz-decr': 0.3, 'nose/nose-point-up': 0.3, 'chin/chin-prominent-incr': 0.2, 'cheek/*-cheek-volume-decr': 0.4, 'mouth/mouth-scale-horiz-decr': 0.2, 'eyes/*-eye-height2-incr': 0.25, 'ears/*-ear-wing-incr': 0.3 }),
  // the mime and the cone: a long face, a long nose with a bump, high cheekbones
  man_gloves: F({ 'head/head-rectangular': 0.5, 'nose/nose-scale-vert-incr': 0.4, 'nose/nose-hump-incr': 0.4, 'chin/chin-height-incr': 0.4, 'cheek/*-cheek-bones-incr': 0.4, 'eyebrows/eyebrows-angle-up': 0.3, 'mouth/mouth-scale-horiz-incr': 0.2 }),
  // the chef: square and heavy, a broad nose, a scowl
  man_polo: F({ 'head/head-square': 0.6, 'head/head-fat-incr': 0.3, 'nose/nose-volume-incr': 0.5, 'nose/nose-scale-horiz-incr': 0.4, 'chin/chin-width-incr': 0.5, 'chin/chin-bones-incr': 0.4, 'neck/neck-double-incr': 0.3, 'cheek/*-cheek-volume-incr': 0.4, 'eyebrows/eyebrows-angle-down': 0.4, 'mouth/mouth-angles-down': 0.4 }),
  // an old man: a longer, drooping nose, larger ears, bags under the eyes, hollow cheeks, thin lips
  man_sweater: F({ 'head/head-age-incr': 0.5, 'head/head-diamond': 0.3, 'nose/nose-scale-vert-incr': 0.4, 'nose/nose-point-down': 0.4, 'ears/*-ear-scale-incr': 0.4, 'ears/*-ear-lobe-incr': 0.4, 'eyes/*-eye-bag-incr': 0.5, 'cheek/*-cheek-volume-decr': 0.4, 'mouth/mouth-upperlip-volume-decr': 0.4, 'chin/chin-jaw-drop-incr': 0.2 }),
  man_work: F({ 'head/head-round': 0.3, 'head/head-scale-depth-incr': 0.2, 'nose/nose-flaring-incr': 0.2, 'chin/chin-prominent-incr': 0.3, 'cheek/*-cheek-bones-incr': 0.3, 'mouth/mouth-lowerlip-volume-incr': 0.2, 'eyes/*-eye-height2-decr': 0.2 }),
  // the suit: a narrow jaw under wide cheekbones, a cleft chin, low brows
  man_suit: F({ 'head/head-invertedtriangular': 0.5, 'nose/nose-greek-incr': 0.3, 'nose/nose-width3-decr': 0.3, 'chin/chin-cleft-incr': 0.5, 'chin/chin-prominent-incr': 0.3, 'cheek/*-cheek-bones-incr': 0.5, 'eyes/*-eye-corner2-up': 0.2, 'mouth/mouth-scale-horiz-incr': 0.3, 'eyebrows/eyebrows-trans-down': 0.3 }),
  man_trunks: F({ 'head/head-triangular': 0.4, 'nose/nose-scale-vert-decr': 0.3, 'nose/nose-point-up': 0.4, 'ears/*-ear-wing-incr': 0.6, 'chin/chin-prognathism-decr': 0.4, 'chin/chin-width-decr': 0.3, 'mouth/mouth-scale-horiz-decr': 0.2, 'cheek/*-cheek-volume-decr': 0.2, 'neck/neck-scale-horiz-decr': 0.3 }),
  man_trunks_big: F({ 'head/head-round': 0.6, 'head/head-fat-incr': 0.6, 'neck/neck-double-incr': 0.6, 'nose/nose-volume-incr': 0.4, 'nose/nose-scale-horiz-incr': 0.3, 'cheek/*-cheek-volume-incr': 0.6, 'chin/chin-width-incr': 0.3, 'mouth/mouth-scale-horiz-incr': 0.2, 'eyes/*-eye-bag-incr': 0.3, 'eyes/*-eye-height2-decr': 0.3 }),
  // Florida Man: a man's face under the mullet. A wide, heavy jaw and chin, a nose with a bump, low straight brows, thin lips, a thick neck
  man_shorts: F({ 'head/head-square': 0.55, 'chin/chin-width-incr': 0.55, 'chin/chin-bones-incr': 0.5, 'chin/chin-prominent-incr': 0.4, 'chin/chin-jaw-drop-incr': 0.3, 'nose/nose-hump-incr': 0.5, 'nose/nose-scale-horiz-incr': 0.3, 'nose/nose-volume-incr': 0.3, 'cheek/*-cheek-bones-incr': 0.4, 'eyebrows/eyebrows-trans-down': 0.5, 'eyebrows/eyebrows-angle-down': 0.3, 'mouth/mouth-upperlip-volume-decr': 0.4, 'mouth/mouth-lowerlip-volume-decr': 0.2, 'mouth/mouth-angles-down': 0.2, 'eyes/*-eye-height2-decr': 0.3, 'neck/neck-scale-horiz-incr': 0.4 }),
  woman_tee: F({ 'head/head-oval': 0.4, 'nose/nose-scale-horiz-decr': 0.3, 'nose/nose-point-up': 0.3, 'nose/nose-scale-vert-decr': 0.2, 'chin/chin-width-decr': 0.3, 'cheek/*-cheek-bones-incr': 0.3, 'eyes/*-eye-height2-incr': 0.3, 'eyes/*-eye-corner2-up': 0.2, 'mouth/mouth-lowerlip-volume-incr': 0.3, 'mouth/mouth-cupidsbow-incr': 0.3 }),
  // the manager: a round face, a tight mouth turned down, brows drawn together
  woman_office: F({ 'head/head-round': 0.3, 'nose/nose-scale-vert-incr': 0.2, 'nose/nose-point-down': 0.2, 'chin/chin-prominent-incr': 0.3, 'mouth/mouth-scale-horiz-incr': 0.3, 'mouth/mouth-angles-down': 0.5, 'mouth/mouth-upperlip-volume-decr': 0.4, 'eyebrows/eyebrows-angle-down': 0.4, 'cheek/*-cheek-volume-incr': 0.3, 'neck/neck-double-incr': 0.3, 'eyes/*-eye-corner2-down': 0.2 }),
  // grandma: age in the nose, ears, eyes and cheeks; a mouth that still smiles
  woman_old_dress: F({ 'head/head-age-incr': 0.5, 'nose/nose-scale-vert-incr': 0.3, 'nose/nose-point-down': 0.3, 'ears/*-ear-lobe-incr': 0.4, 'ears/*-ear-scale-incr': 0.3, 'eyes/*-eye-bag-incr': 0.6, 'cheek/*-cheek-volume-decr': 0.3, 'cheek/*-cheek-trans-down': 0.4, 'mouth/mouth-upperlip-volume-decr': 0.5, 'mouth/mouth-lowerlip-volume-decr': 0.3, 'mouth/mouth-angles-up': 0.3, 'chin/chin-jaw-drop-incr': 0.2, 'neck/neck-double-incr': 0.4 }),
};

// ---- hair: which style each body wears (in place of the one in its spec above). Styles with strands that show.
const H = (item, o = {}) => ({ item, alpha: true, kind: 'hair', as: 'hair', neutral: true, ...o });
export const HAIR = {
  // the gamer: a short crop close to the head (the loose strand cards laid over a fuller cut stood out sideways as spikes and hung over the aiming eye)
  man_tee: [H('short01')],
  man_work: [H('afro01')],
  man_trunks: [H('short01')],
  man_sweater: [H('short04')], man_gloves: [H('short02')],
  // Florida Man's mullet: slicked back and short on top and at the sides, long at the back (long hair kept only behind the ears, shortened to the shoulders)
  man_shorts: [H('short02'), H('long01', { as: 'hair_back', dye: 'hair', cut: 'back', narrow: 9.5, trim: 0.14, squash: 0.6, hug: 0.72, below: 9.5 })],
};
// garments with no real cut-outs: drawn solid
export const OPAQUE = new Set(['namuhekam_male_polo_shirt']);
// what each garment is made of (people.js FAB: roughness, weave, sheen). Anything not listed is cotton.
export const FABRIC = { 'male_casualsuit04:legs': 'denim', 'male_casualsuit02:top': 'knit', toigo_fisherman_sweater: 'wool', toigo_wool_pants: 'wool', male_elegantsuit01: 'wool', cortu_jeans_shorts: 'denim', cortu_cargo_pants: 'canvas', male_worksuit01: 'canvas', toigo_ankle_boots_male: 'leather', toigo_ankle_boots_female: 'leather', shoes02: 'leather', toigo_gloves_short: 'leather', namuhekam_male_polo_shirt: 'knit' };
