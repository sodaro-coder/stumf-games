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
const OUTFIT = { item: 'male_casualsuit04', split: true, neutral: true, pit: {}, patch: [[0.49, 0.09, 0.635, 0.245]] }, TEE = { ...OUTFIT, only: 'top' }, JEANS = { ...OUTFIT, only: 'legs' };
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
  { name: 'woman_tee', shape: shape('female'), skin: 'young_caucasian_female', wear: [...face('green', 'eyebrow009', 'eyelashes02'), hair('ponytail01'), { ...top('toigo_basic_tucked_t-shirt', 0.3), tucked: true, openAll: true }, JEANS, shoes('toigo_ankle_boots_female')], levels: { 1: { skin: [0.42, 7300] } } },   // (openAll: the neck stays under its folded collar; its mid level's skin kept where it was)
  { name: 'woman_office', shape: shape('female', 'caucasian', 'young', 'average', 'max'), skin: 'middleage_caucasian_female', wear: [...face('blue', 'eyebrow010', 'eyelashes02'), hair('toigo_inverted_bob'), LONG, legs('toigo_wool_pants'), shoes('toigo_ankle_boots_female')] },
  { name: 'woman_old_dress', shape: shape('female', 'caucasian', 'old'), skin: 'old_caucasian_female', wear: [...face('grey', 'eyebrow011', 'eyelashes02'), hair('culturalibre_hair_05'), { item: 'toigo_dress_with_tiered_skirt', as: 'dress', drape: { mid: 1 }, openTop: 25 }, shoes('toigo_ankle_boots_female')], full: { dress: 17400, body: 17900 } },   // (this hair is heavier than the bob it replaced: the dress gives up 8% of its triangles so the body stays under 48,000)
];

// ---- the story's squad and its boss: each his own body, face, skin, hair and clothes (the game keeps their hats, chains and colours: kysgo/story.js) ----
// several body shapes mixed (the shares of each kind add up to one): nobody is exactly 'young, average'
const blend = (uni, race, sex = 'male') => [...Object.entries(uni).map(([k, w]) => [`macrodetails/universal-${sex}-${k}`, w]), ...Object.entries(race).map(([k, w]) => [`macrodetails/${k.replace('-', `-${sex}-`)}`, w])];
const Y = 'young-averagemuscle-averageweight', O = 'old-averagemuscle-averageweight';
// made from the body's own surface by build.mjs: a beard (zone: full | goatee | mustache; len: how far it stands off the skin, cm), a mascot suit's hood, boxer shorts
const beard = (zone, len, o = {}) => ({ make: 'beard', zone, len, ...o }), HOOD = { make: 'hood' }, BOXERS = { make: 'briefs', as: 'legs', leg: 15, rise: 13 };
// the field jacket and the shirt are whole outfits too (a top and jeans in one file): each piece worn and dyed by itself
const JACKET = { item: 'male_casualsuit05', split: true, only: 'top', neutral: true }, SHIRT = { item: 'male_casualsuit01', as: 'top', neutral: true, tucked: true };   // (the shirt is one piece with its jeans, tucked in: worn cut off at the belt, over other trousers)
const TRAINERS = { item: 'shoes02', as: 'shoes', neutral: true };   // (in grey, for the game to dye: Ricky's are white, the boss's gold)
const noSleeves = ({ gp, J }) => (vi) => Math.abs(gp[vi * 3]) < Math.abs(J.LeftArm.head[0]) + 1.5, toKnee = ({ gp, J }) => { const zc = J.LeftLeg.head[2] - 4; for (let i = 2; i < gp.length; i += 3) if (gp[i] < zc && gp[i] > zc - 3.5) gp[i] = zc; return (vi) => gp[vi * 3 + 2] >= zc; }, /* (points just under the cut are brought onto it: a straight hem) */ shirtToElbow = ({ gp, J }) => (vi) => Math.abs(gp[vi * 3]) < Math.abs(J.LeftForeArm.head[0]) - 4 && gp[vi * 3 + 2] > J.Hips.head[2] + 2, shortArms = ({ gp, J }) => (vi) => Math.abs(gp[vi * 3]) < Math.abs(J.LeftHand.head[0]) - 5;
PEOPLE.push(
  // Sergeant Wiener: a thick-set man in his forties in the hot dog suit (fleece top and hood in one colour, bun-coloured legs), a drill instructor's mustache
  { name: 'wiener', shape: blend({ 'young-maxmuscle-averageweight': 0.35, 'young-averagemuscle-maxweight': 0.3, [O]: 0.35 }, { 'caucasian-young': 0.65, 'caucasian-old': 0.35 }), skin: 'middleage_caucasian_male', wear: [...face('blue', 'eyebrow002'), beard('mustache', 1.0, { shells: 3, ends: 0.05, bands: [0, 1, 2] }), HOOD, LONG, legs('toigo_wool_pants'), shoes(), gloves()] },
  // ... and a year on, out of the suit: the same man in a short-sleeved shirt
  { name: 'wiener_off', shape: blend({ 'young-maxmuscle-averageweight': 0.35, 'young-averagemuscle-maxweight': 0.3, [O]: 0.35 }, { 'caucasian-young': 0.65, 'caucasian-old': 0.35 }), skin: 'middleage_caucasian_male', wear: [...face('blue', 'eyebrow002'), hair('short04'), beard('mustache', 1.0, { shells: 3, ends: 0.05, bands: [0, 1, 2] }), { ...SHIRT, crop: shirtToElbow }, legs('toigo_wool_pants'), TRAINERS] },
  // Dale (Captain Cancer): fifty-eight, thin and ill, bald, a few days' grey growth; a hospital gown to the knee, boxer shorts under it, hospital socks
  // Dale wears Ricky's skin photo (the script gives him Ricky's tone, everywhere); his age is in his shape, his grey stubble and his face. The growth is drawn on the skin
  // (kysgo/story.js: stubble with a grey stubbleColor, and a shaved scalp's shadow): two shells of centimetre-long strand cards read as ginger scribbles over his jaw
  { name: 'dale', bald: true, shape: blend({ 'old-minmuscle-minweight': 0.4, 'young-minmuscle-minweight': 0.3, [Y]: 0.3 }, { 'african-old': 0.45, 'african-young': 0.55 }), skin: 'young_african_male', wear: [...face('brown', 'eyebrow006'), { ...TEE, hemTo: { knee: 3, flare: 0.26, boxy: 0.98, cross: 40, legs: 0.8 } }, BOXERS, { item: 'joepal_crude_low_socks', as: 'shoes' }] },
  // ... and a year on: his hair is back, he has put on a little weight, and he wears Ricky's purple jacket (short in the arms on him)
  { name: 'dale_later', shape: blend({ 'old-minmuscle-minweight': 0.25, 'young-minmuscle-minweight': 0.2, [Y]: 0.55 }, { 'african-old': 0.45, 'african-young': 0.55 }), skin: 'young_african_male', wear: [...face('brown', 'eyebrow006'), hair('short04'), { ...JACKET, crop: shortArms }, JEANS, TRAINERS] },
  // Ricky: twenty-eight and skinny, a short kept goatee drawn on the skin (kysgo/story.js look.goatee: strand shells read as one solid black mass); the purple jacket, black jeans, white trainers (his cap and chains are the game's)
  { name: 'ricky', shape: blend({ 'young-averagemuscle-minweight': 0.6, 'young-minmuscle-minweight': 0.25, [Y]: 0.15 }, { 'african-young': 1 }), skin: 'young_african_male', wear: [...face('brown', 'eyebrow003'), hair('short04'), JACKET, JEANS, TRAINERS] },
  // Igor: a big man with a full beard, a thick sweater, wool trousers, boots and gloves (the fur hat is the game's)
  { name: 'igor', shape: blend({ 'young-maxmuscle-maxweight': 0.4, 'young-averagemuscle-maxweight': 0.2, [O]: 0.2, [Y]: 0.2 }, { 'caucasian-young': 0.75, 'caucasian-old': 0.25 }), skin: 'middleage_caucasian_male', wear: [...face('grey', 'eyebrow004'), hair('short02'), beard('full', 2.0, { shells: 4, chin: 0.5 }), top('toigo_fisherman_sweater'), legs('toigo_wool_pants'), shoes(), gloves()] },
  // Private Pudding: nineteen, slight, fair; fatigues on base, and the same cut in his own colours at home
  { name: 'pudding', shape: blend({ [Y]: 0.6, 'young-minmuscle-averageweight': 0.25, 'young-averagemuscle-minweight': 0.15 }, { 'caucasian-young': 1 }), skin: 'young_caucasian_male2', wear: [...face('blue', 'eyebrow001'), hair('short04'), SHIRT, JEANS, TRAINERS] },   // (a collared, buttoned field shirt in the uniform's olive, tucked in: it was a plain knit top)
  // the boss: a big man in a basketball jersey and long shorts, gold trainers, a heavy beard. A generic face: MakeHuman's own average of its three head shapes, nobody's likeness
  { name: 'boss', shape: blend({ 'young-maxmuscle-averageweight': 0.5, 'young-maxmuscle-maxweight': 0.3, [O]: 0.2 }, { 'caucasian-young': 0.34, 'asian-young': 0.33, 'african-young': 0.33 }), skin: 'middleage_caucasian_male', wear: [...face('brown', 'eyebrow002'), hair('short04'), beard('full', 2.2, { shells: 4, side: 0.4, chin: 0.9, droop: 0.9 }), { ...TEE, crop: noSleeves }, { ...JEANS, crop: toKnee }, TRAINERS] },
);

// ---- the remaining costumes (skins.js AGENTS): each on a realistic body. Nothing new from the packs: the same CC0 items, worn and dyed differently
// the operator under every masked costume (the shemagh, the SWAT team, the four glowing Mythics): a fit man in a long-sleeved combat shirt, canvas trousers, gloves and
// boots, a knit balaclava over the whole head, open only across the eyes (the game adds the helmet, the visor, the plate carrier and the glow)
const BALA = { make: 'hood', bala: true, dye: 'hood', fab: 'knit', puff: 0.45, brow: 0.6, neck: 0.75 };
// the mascot costumes (the hot dog, the banana, the pigeon, the poop): a padded plush suit, its hood up with the face showing, the game's mascot pieces on the hood.
// The suit stands off the body on foam (build.mjs padCloth: cm over the chest and back, the limbs, a rounder belly) and is smoothed so no muscle shows through it; a zip down
// the front (people.js pattern 'zip'); the cloth is a short-pile fleece (fab 'plush': matte, a strong soft sheen at grazing angles, a fine pile). It was a knit top and trousers
const PAD = { torso: 3.4, arm: 2.1, leg: 2.3, belly: 1.6, smooth: 24 }, SUITHOOD = { ...HOOD, puff: 1.7, fab: 'plush', round: true, cowl: 2.6, jaw: 0.5, neck: 0.7, smooth: 12 };   // (round: no ear shows through it; the opening shows the face to the chin, the hood under it; a cowl over the collar)
const ONESIE = [SUITHOOD, { ...LONG, fab: 'plush', pad: PAD, pat: 'zip' }, { ...legs('toigo_wool_pants'), fab: 'plush', pad: PAD }, gloves()];
PEOPLE.push(
  { name: 'man_op', shape: blend({ 'young-maxmuscle-averageweight': 0.45, [Y]: 0.4, 'young-averagemuscle-maxweight': 0.15 }, { 'caucasian-young': 0.5, 'african-young': 0.25, 'asian-young': 0.25 }), skin: 'young_caucasian_male', bald: true, wear: [...face('brown', 'eyebrow003'), BALA, { ...LONG, fab: 'canvas' }, { ...JEANS, fab: 'canvas' }, shoes(), gloves()] },
  { name: 'man_mascot', shape: blend({ [Y]: 0.6, 'young-averagemuscle-maxweight': 0.25, 'young-minmuscle-averageweight': 0.15 }, { 'caucasian-young': 0.6, 'asian-young': 0.2, 'african-young': 0.2 }), skin: 'young_caucasian_male2', wear: [...face('green', 'eyebrow001'), ...ONESIE, TRAINERS] },
  // the log (Tung Tung Tung Sahur, a_t_log): a young man in a log costume: a bark tube from his hips to above his head, his arms out of holes at the shoulders, his face in an
  // opening at the front, brown sleeves and trousers, boots (build.mjs make: 'log'; the game keeps the old cartoon log behind skins.js LOG_COSTUME)
  { name: 'man_log', shape: blend({ [Y]: 0.7, 'young-averagemuscle-maxweight': 0.15, 'young-minmuscle-averageweight': 0.15 }, { 'caucasian-young': 0.5, 'asian-young': 0.25, 'african-young': 0.25 }), skin: 'young_caucasian_male', wear: [...face('brown', 'eyebrow003'), hair('short02'), LONG, legs('toigo_wool_pants'), shoes(), gloves(), { make: 'log' }] },
  { name: 'woman_mascot', shape: blend({ [Y]: 0.75, 'young-averagemuscle-maxweight': 0.25 }, { 'caucasian-young': 0.5, 'african-young': 0.25, 'asian-young': 0.25 }, 'female'), skin: 'young_caucasian_female', wear: [...face('brown', 'eyebrow009', 'eyelashes02'), { ...SUITHOOD, wide: 0.56 }, ...ONESIE.slice(1), TRAINERS] }   // (the hood's opening narrower: her ears came through its edge),
);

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

// the squad. Wiener: square and heavy, a broad nose, low brows, a thick neck
Object.assign(FACES, { wiener: F({ 'head/head-square': 0.55, 'head/head-fat-incr': 0.2, 'nose/nose-volume-incr': 0.35, 'nose/nose-scale-horiz-incr': 0.3, 'chin/chin-width-incr': 0.5, 'chin/chin-bones-incr': 0.4, 'chin/chin-prominent-incr': 0.2, 'eyebrows/eyebrows-trans-down': 0.4, 'eyebrows/eyebrows-angle-down': 0.3, 'mouth/mouth-angles-down': 0.3, 'mouth/mouth-upperlip-volume-decr': 0.3, 'neck/neck-scale-horiz-incr': 0.5, 'eyes/*-eye-height2-decr': 0.2 }) });
FACES.wiener_off = FACES.wiener;
// Dale: gaunt. Hollow cheeks, bags under the eyes, a longer nose, large ears, a mouth that still turns up
FACES.dale = F({ 'head/head-age-incr': 0.4, 'head/head-oval': 0.3, 'cheek/*-cheek-volume-decr': 0.6, 'cheek/*-cheek-bones-incr': 0.4, 'eyes/*-eye-bag-incr': 0.6, 'nose/nose-scale-vert-incr': 0.3, 'nose/nose-flaring-incr': 0.2, 'ears/*-ear-scale-incr': 0.3, 'ears/*-ear-lobe-incr': 0.3, 'mouth/mouth-angles-up': 0.25, 'chin/chin-jaw-drop-incr': 0.2, 'neck/neck-scale-horiz-decr': 0.4 });
FACES.dale_later = F({ 'head/head-age-incr': 0.4, 'head/head-oval': 0.3, 'cheek/*-cheek-volume-decr': 0.35, 'cheek/*-cheek-bones-incr': 0.4, 'eyes/*-eye-bag-incr': 0.4, 'nose/nose-scale-vert-incr': 0.3, 'nose/nose-flaring-incr': 0.2, 'ears/*-ear-scale-incr': 0.3, 'ears/*-ear-lobe-incr': 0.3, 'mouth/mouth-angles-up': 0.35, 'chin/chin-jaw-drop-incr': 0.2, 'neck/neck-scale-horiz-decr': 0.2 });
// Ricky: his father's long face and ears, young: high cheekbones, a wide mouth, a narrow chin
FACES.ricky = F({ 'head/head-oval': 0.5, 'cheek/*-cheek-bones-incr': 0.5, 'cheek/*-cheek-volume-decr': 0.3, 'mouth/mouth-scale-horiz-incr': 0.4, 'mouth/mouth-angles-up': 0.3, 'chin/chin-width-decr': 0.3, 'nose/nose-scale-vert-incr': 0.2, 'ears/*-ear-scale-incr': 0.2, 'ears/*-ear-wing-incr': 0.3, 'eyes/*-eye-height2-incr': 0.2, 'neck/neck-scale-horiz-decr': 0.3 });
// Igor: a long, heavy head, a big nose with a bump, a low brow
FACES.igor = F({ 'head/head-rectangular': 0.6, 'head/head-fat-incr': 0.2, 'nose/nose-hump-incr': 0.5, 'nose/nose-volume-incr': 0.4, 'nose/nose-scale-vert-incr': 0.3, 'eyebrows/eyebrows-trans-down': 0.5, 'chin/chin-width-incr': 0.4, 'cheek/*-cheek-bones-incr': 0.3, 'eyes/*-eye-height2-decr': 0.3, 'neck/neck-scale-horiz-incr': 0.4 });
// Pudding: a boy's round face, a small turned-up nose, wide eyes, ears that stand out
FACES.pudding = F({ 'head/head-round': 0.5, 'cheek/*-cheek-volume-incr': 0.3, 'nose/nose-scale-vert-decr': 0.3, 'nose/nose-point-up': 0.4, 'nose/nose-scale-horiz-decr': 0.2, 'chin/chin-prominent-decr': 0.3, 'chin/chin-width-decr': 0.2, 'eyes/*-eye-height2-incr': 0.35, 'eyes/*-eye-scale-incr': 0.2, 'ears/*-ear-wing-incr': 0.5, 'mouth/mouth-scale-horiz-decr': 0.2, 'neck/neck-scale-horiz-decr': 0.3 });
// the boss: no shapes at all. The average head as MakeHuman ships it, on purpose: a generic face, nobody's likeness
FACES.boss = [];

// the costumes' own faces: the operator's eyes show in the balaclava's slot (a level brow, deep-set eyes); the mascots are two ordinary young people
FACES.man_op = F({ 'head/head-rectangular': 0.4, 'eyebrows/eyebrows-trans-down': 0.4, 'eyes/*-eye-height2-decr': 0.25, 'nose/nose-hump-incr': 0.3, 'chin/chin-width-incr': 0.4, 'neck/neck-scale-horiz-incr': 0.4 });
FACES.man_mascot = F({ 'head/head-round': 0.35, 'cheek/*-cheek-volume-incr': 0.2, 'nose/nose-point-up': 0.25, 'nose/nose-scale-horiz-incr': 0.2, 'mouth/mouth-angles-up': 0.35, 'mouth/mouth-scale-horiz-incr': 0.2, 'eyes/*-eye-height2-incr': 0.2, 'ears/*-ear-wing-incr': 0.2 });
// the log's wearer: a wide grin, round cheeks, eyebrows up (he is having fun in there)
FACES.man_log = F({ 'head/head-round': 0.3, 'cheek/*-cheek-volume-incr': 0.25, 'mouth/mouth-angles-up': 0.45, 'mouth/mouth-scale-horiz-incr': 0.25, 'eyebrows/eyebrows-angle-up': 0.35, 'nose/nose-scale-horiz-incr': 0.2, 'eyes/*-eye-height2-incr': 0.2 });
FACES.woman_mascot = F({ 'head/head-oval': 0.35, 'nose/nose-scale-horiz-decr': 0.2, 'nose/nose-point-up': 0.2, 'mouth/mouth-angles-up': 0.35, 'mouth/mouth-lowerlip-volume-incr': 0.2, 'cheek/*-cheek-bones-incr': 0.3, 'eyes/*-eye-height2-incr': 0.25, 'chin/chin-width-decr': 0.2 });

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

// ---- the story's other roles (kysgo/story.js STORY_LOOKS): Frank's father, Death, the three zombies. Packs' own CC0 items only ----
// the robe: a monk's robe with its hood up, to the floor (suits02, CC0 by its own files); dyed black by the game. The zombies' frayed tees and cargo
// trousers are the ragged 'crude' pieces the ordinary people gave up: torn cloth is right here. No pack zombie skin is used (both paint open wounds
// and organs on the body): a zombie is a person's own skin made pale and grey by the game (look.person.skinTint), nothing more
const ROBE = [{ item: 'donitz_monk_robe', as: 'dress', neutral: true }, { item: 'donitz_monk_robe_hood', as: 'cowl', dye: 'dress', neutral: true }], RAG = top('elvs_crude_t-shirt_male', 0.35), CARGO = legs('cortu_cargo_pants');
PEOPLE.push(
  // Dad (w4): Wiener's own face a generation on, heavier and slack; a plain long-sleeved top over wool trousers, boots (the tucked shirt's own jeans showed through the trousers as red patches; the fisherman sweater left a dark broken ring inside its collar on his heavy neck)
  { name: 'father', shape: blend({ 'old-averagemuscle-maxweight': 0.4, 'young-maxmuscle-maxweight': 0.25, [O]: 0.35 }, { 'caucasian-old': 0.6, 'caucasian-young': 0.4 }), skin: 'old_caucasian_male', wear: [...face('blue', 'eyebrow002'), hair('short02'), LONG, legs('toigo_wool_pants'), shoes()] },
  // Death (o1): very tall and narrow, the robe's hood up over a bald head, gloved hands; the game darkens the face in the hood
  { name: 'reaper', bald: true, shape: blend({ 'young-minmuscle-minweight': 0.45, [Y]: 0.35, [O]: 0.2 }, { 'caucasian-young': 0.4, 'african-young': 0.3, 'asian-young': 0.3 }), skin: 'middleage_caucasian_male', wear: [...face('grey', 'eyebrow006'), ...ROBE, gloves(), shoes()] },
  // Zombies mode: a thin man, a woman and a heavy man, in torn tees and trousers
  { name: 'zombie_a', shape: blend({ 'young-minmuscle-minweight': 0.5, [O]: 0.5 }, { 'caucasian-young': 0.5, 'caucasian-old': 0.5 }), skin: 'young_caucasian_male', wear: [...face('grey', 'eyebrow004'), hair('short02'), RAG, CARGO, shoes()] },
  { name: 'zombie_b', shape: blend({ 'young-minmuscle-averageweight': 0.6, [Y]: 0.4 }, { 'caucasian-young': 0.6, 'african-young': 0.4 }, 'female'), skin: 'young_caucasian_female', wear: [...face('grey', 'eyebrow009', 'eyelashes02'), hair('ponytail01'), RAG, JEANS, shoes('toigo_ankle_boots_female')] },
  { name: 'zombie_c', shape: blend({ 'young-minmuscle-maxweight': 0.5, 'old-averagemuscle-maxweight': 0.5 }, { 'caucasian-young': 0.5, 'caucasian-old': 0.5 }), skin: 'middleage_caucasian_male', wear: [...face('grey', 'eyebrow003'), hair('short04'), RAG, legs('toigo_wool_pants'), shoes()] },
);
// their faces: Dad is Wiener's shapes with age (bags, slack cheeks, a heavier neck); Death a long, hollow face (seldom seen); the zombies hollow-cheeked and slack-mouthed
FACES.father = [...FACES.wiener, ...F({ 'head/head-age-incr': 0.45, 'eyes/*-eye-bag-incr': 0.6, 'cheek/*-cheek-trans-down': 0.4, 'neck/neck-double-incr': 0.5, 'nose/nose-scale-vert-incr': 0.2, 'ears/*-ear-scale-incr': 0.25 })];
FACES.reaper = F({ 'head/head-rectangular': 0.5, 'head/head-scale-vert-incr': 0.3, 'cheek/*-cheek-volume-decr': 0.6, 'cheek/*-cheek-bones-incr': 0.5, 'chin/chin-height-incr': 0.4, 'nose/nose-scale-vert-incr': 0.3, 'eyes/*-eye-bag-incr': 0.4 });
FACES.zombie_a = F({ 'head/head-oval': 0.3, 'cheek/*-cheek-volume-decr': 0.6, 'eyes/*-eye-bag-incr': 0.6, 'mouth/mouth-angles-down': 0.5, 'chin/chin-jaw-drop-incr': 0.5, 'neck/neck-scale-horiz-decr': 0.4 });
FACES.zombie_b = F({ 'head/head-oval': 0.4, 'cheek/*-cheek-volume-decr': 0.5, 'eyes/*-eye-bag-incr': 0.6, 'mouth/mouth-angles-down': 0.4, 'chin/chin-jaw-drop-incr': 0.4 });
FACES.zombie_c = F({ 'head/head-round': 0.4, 'head/head-fat-incr': 0.3, 'eyes/*-eye-bag-incr': 0.6, 'cheek/*-cheek-trans-down': 0.5, 'mouth/mouth-angles-down': 0.5, 'chin/chin-jaw-drop-incr': 0.4, 'neck/neck-double-incr': 0.4 });
