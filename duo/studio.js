function startLamp(ROOT, THREE) {// starting lamps and the random idea maker
const LAMPS = {
  Table: {
    'Moon Jar': { height: 290, width: 272, prof: [.52, .85, .98, 1, 1, .98, .94], capT: .55, crownT: 2.05, capB: 0, openD: 90, openT: true, lip: 15, lipD: 112, footH: 11, join: 1.3, joinH: .5, wob: .15, wobS: 1.1, swell: .05, swellDir: 70, swellH: .62, sway: .05, seed: 5 },
    'Mist Mountains': { height: 320, width: 210, prof: [.86, .94, .99, 1, .98, .94, .88], capT: .2, crownT: 2.4, pic: 'mist', picGap: 4.5, picMm: 3, picSize: .92, picH: .46 },
    'Lotus Bud': { height: 310, width: 230, prof: [.5, .82, .98, 1, .86, .62, .36], capT: .3, crownT: 1.5, t1: 'petals', gap1: 74, mm1: 9, ch1: .7 },
    'Gourd': { height: 340, width: 220, prof: [.82, 1, .96, .6, .52, .66, .56], capT: .22, crownT: 2, lobes: 8, lobeD: .035, lobeS: .6 },
    'Folded Cloth': { height: 330, width: 240, prof: [1, .93, .84, .74, .66, .6, .54], capT: .16, crownT: 2.6, folds: 9, foldD: .16, foldW: .1, openD: 110 },
    'River Stone': { height: 190, width: 290, depth: .82, prof: [.76, .95, 1, 1, 1, 1, 1], capT: .68, crownT: 2.1, wob: .22, wobS: 1.6, seed: 12 },
    'Pine Cone': { height: 300, width: 220, prof: [.72, .95, 1, .95, .82, .62, .4], capT: .25, crownT: 1.7, t1: 'scales', gap1: 40, mm1: 8, ch1: .3 },
    'Stepped Tower': { height: 380, width: 190, prof: [1, .92, .84, .76, .68, .6, .52], capT: .06, crownT: 4, secA: 'square', secB: 'square', tiers: 6, tierD: .16, tierS: .12 },
    'Six-Sided Twist': { height: 360, width: 190, prof: [.86, .92, .96, .98, .95, .9, .82], capT: .1, crownT: 4, secA: 'hexa', secB: 'hexa', twist: 75 },
    'Three Moons': { height: 390, width: 190, prof: [1, 1, .98, .95, .9, .84, .78], capT: .16, crownT: 2.1, capB: .1, rings: 3, ringD: .2, seed: 2 },
    'Labyrinth Egg': { height: 290, width: 220, prof: [.7, .92, 1, 1, .98, .94, .9], capT: .55, crownT: 1.9, t1: 'labyrinth', gap1: 15, mm1: 2.6, ch1: .6 },
    'Clover Tower': { height: 380, width: 200, prof: [1, .94, .9, .88, .88, .9, .94], capT: .1, crownT: 3, lobes: 4, lobeD: .14, lobeS: .7, twist: 90 },
    'Paper Pleats': { height: 280, width: 250, prof: [.7, .86, .97, 1, .95, .84, .66], capT: .2, crownT: 2.6, t1: 'pleats', gap1: 24, mm1: 6, ch1: .2 },
  },
};
for (const [g, k] of [['Table','table']]) for (const n in LAMPS[g]) Object.assign(LAMPS[g][n], { kind: k, line: 1 });

const NAMES = { a: ['Quiet', 'Drifting', 'Folded', 'Northern', 'Hollow', 'Slow', 'Winter', 'Tidal', 'Leaning', 'Pale', 'Hidden', 'Morning', 'Floating', 'Deep', 'River', 'Paper', 'Distant', 'Sleeping', 'Rising', 'Salt'], b: ['Moon', 'Husk', 'Lantern', 'Cloud', 'Pod', 'Ridge', 'Ember', 'Cocoon', 'Shell', 'Tide', 'Snow', 'Bell', 'Petal', 'Stone', 'Veil', 'Hill', 'Dune', 'Seed', 'Wing', 'Cairn'] };
function idea(seed, kind, L) {
  const R = L.rng(seed), u = (a, b) => a + (b - a) * R(), pick = a => a[Math.floor(R() * a.length)], wall = kind === 'wall', hang = kind === 'hang', open = hang && R() < .7;
  const P = { ...L.DEF, kind, seed: 1 + Math.floor(R() * 99), name: pick(NAMES.a) + ' ' + pick(NAMES.b), height: Math.round(wall ? u(290, 400) : hang ? u(180, 380) : u(200, 400)), depth: wall ? +u(.72, .95).toFixed(2) : R() < .25 ? +u(.7, .95).toFixed(2) : 1, capT: +u(.08, .5).toFixed(2), crownT: +u(1.6, 4).toFixed(1), capB: +(wall ? u(.08, .45) : .08).toFixed(2), crownB: +u(1.6, 3).toFixed(1), openFull: open, openD: 90 };
  P.width = Math.round(Math.min(wall ? 330 : 360, Math.max(wall ? 230 : 180, P.height * u(.55, wall ? .95 : 1.1))));
  const c = pick(open ? ['bell', 'bell', 'dome', 'tube'] : ['belly', 'belly', 'bud', 'column', 'hour', 'top', 'free']), t = i => i / 6, S = { bell: x => 1 - u(.42, .5) * Math.pow(x, 1.1), dome: x => 1 - .4 * x * x, tube: x => .97 + .03 * Math.sin(x * 5), belly: x => .62 + .38 * Math.sin(Math.PI * (.12 + x * .76)), bud: x => .5 + .5 * Math.sin(Math.PI * Math.pow(x * .92 + .05, .7)), column: x => .93 + .06 * Math.sin(x * 4 + P.seed), hour: x => .72 + .27 * Math.cos(x * Math.PI * 2 * .95), top: x => .66 + .34 * Math.sin(Math.PI * (.05 + x * .62)), free: () => u(.62, 1) }[c];
  P.prof = Array.from({ length: 7 }, (_, i) => +L.cl(S(t(i)) + u(-.03, .03), .36, 1).toFixed(3));
  const body = pick(['plain', 'section', 'section', 'folds', 'tiers', 'rings', 'wobble', 'lobes', 'sway']);
  if (body === 'section') { P.secA = pick(['square', 'triangle', 'penta', 'hexa', 'octa', 'clover', 'blossom', 'leaf', 'egg', 'bean', 'cushion']); P.secB = R() < .5 ? P.secA : pick(['round', 'cushion', 'clover', 'egg']); P.twist = R() < .5 ? Math.round(u(-90, 90)) : 0; }
  if (body === 'folds') { P.folds = Math.floor(u(5, 15)); P.foldD = +u(.08, .18).toFixed(3); P.foldW = pick([.05, .2, .5, .9]); }
  if (body === 'tiers') { P.tiers = Math.floor(u(3, 8)); P.tierD = +(u(.1, .24) * (R() < .3 ? -1 : 1)).toFixed(3); P.tierS = +u(.1, .5).toFixed(2); }
  if (body === 'rings') { P.rings = Math.floor(u(3, 12)); P.ringD = +u(.03, .08).toFixed(3); }
  if (body === 'wobble' || R() < .18) { P.wob = +u(.1, .32).toFixed(2); P.wobS = +u(1.2, 3).toFixed(1); }
  if (body === 'lobes') { P.lobes = Math.floor(u(3, 16)); P.lobeD = +u(.03, .11).toFixed(3); P.lobeS = +u(.5, 2).toFixed(1); P.twist = R() < .5 ? Math.round(u(-70, 70)) : 0; }
  if (body === 'sway' || R() < .12) P.sway = +u(.1, .35).toFixed(2); if (R() < .15) { P.swell = +u(.1, .3).toFixed(2); P.swellDir = Math.round(u(-60, 60)); P.swellH = +u(.3, .7).toFixed(2); }
  if (R() < (body === 'folds' || body === 'tiers' ? .25 : .68)) { const k = pick(Object.keys(L.SKINS).filter(x => x !== 'smooth')), big = ['petals', 'scales', 'koi'].includes(k), fine = ['rings', 'reeds'].includes(k); P.t1 = k; P.gap1 = +(big ? u(32, 70) : fine ? u(7, 20) : u(14, 38)).toFixed(1); P.mm1 = +(P.gap1 * u(.09, .19)).toFixed(1); P.ch1 = +R().toFixed(2); if (R() < .25) { P.lo1 = +u(.15, .5).toFixed(2); P.fade1 = .35; } if (R() < .2) P.tw1 = Math.round(u(-60, 60)); }
  else if (R() < .4 && body !== 'tiers' && body !== 'folds') { P.pic = pick(['mist', 'waves', 'bamboo', 'clouds', 'moon']); P.picGap = 4.5; P.picMm = 2.4; P.picSize = .85; }
  P.line = 1; if (kind === 'table' && P.openT && R() < .5) Object.assign(P, { lip: 14, lipD: 104 });
  return P;
}

// table lamps that stand on a porcelain body, and the body styles (LUC.BASES) used by the chips and the random ideas.
// Either the shade's line runs on through the joint, or the contrast is decided: much heavier or much slimmer than the shade.
{ const R0 = P => LUC.macro({ ...LUC.DEF, ...P }).R0(0), over = (P, k) => Math.max(0, Math.round(k * P.width / 2 - R0({ ...P, base: true, bSec: 'round', bJoint: 'twist' }))), rd = Math.round;
const line = { bSec: 'same', bOver: 0, bTwist: 0, bLine: 0, bJoint: 'twist', bT: 'smooth' }, own = { bSec: 'round', bOver: 0, bTwist: 0, bBelly: 0, bFoot: 1, bLine: 4, bJoint: 'twist', bT: 'smooth' };
LUC.BASES = {
  one: ['One line', 'line', P => ({ ...line, bH: rd(P.height * .45), bFoot: 1.4, bBelly: .1 })],
  relief: ['One line, same relief', 'line', P => ({ ...line, bT: 'same', bH: rd(P.height * .42), bFoot: 1.35, bBelly: .06 })],
  stem: ['Stem', 'line', P => ({ ...line, bH: rd(P.height * .7), bFoot: 1.6, bBelly: -.14 })],
  fluted: ['One line, fluted', 'line', P => ({ ...line, bT: 'flutes', bGapS: 14, bMm: 2.6, bH: rd(P.height * .4), bFoot: 1.1, bBelly: 0 })],
  slab: ['Heavy slab', 'far', P => ({ ...own, bLine: 0, bH: Math.max(36, rd(P.height * .2)), bOver: over(P, 1.22) })],
  boulder: ['Boulder', 'far', P => ({ ...own, bSec: 'bean', bH: Math.max(60, rd(P.height * .38)), bLine: 0, bOver: over(P, 1.02), bBelly: .2, bFoot: .92 })],
  block: ['Heavy block', 'far', P => ({ ...own, bSec: 'square', bLine: 0, bH: rd(P.height * .5), bOver: over(P, 1.02) })],
  column: ['Slim column', 'far', P => ({ ...own, bH: rd(Math.min(250, P.height * 1.05)), bFoot: 1.3 })],
  reeds: ['Slim, reeded', 'far', P => ({ ...own, bT: 'reeds', bGapS: 11, bMm: 2.4, bH: rd(Math.min(250, P.height * .95)), bFoot: 1.2 })],
  six: ['Slim, six sides', 'far', P => ({ ...own, bSec: 'hexa', bH: rd(Math.min(250, P.height * .95)), bFoot: 1.12 })],
}; }
LUC.setStyle = (P, k) => Object.assign(P, LUC.BASES[k][2](P), { base: true, bStyle: k });
LUC.standIdea = (R, o) => { const k = Object.keys(LUC.BASES), q = LUC.setStyle({ ...o }, k[Math.floor(R() * k.length)]); q.bH = Math.max(34, Math.round(q.bH * (.85 + R() * .35))); q.bFoot = +(q.bFoot * (.94 + R() * .16)).toFixed(2); return q; };
{ const on = (k, h, o) => { const P = LUC.setStyle({ ...LUC.DEF, kind: 'table', line: 1, openD: 74, ...o }, k), q = { ...o, kind: 'table', line: 1, openD: P.openD, base: true, bStyle: k }; for (const n of ['bH', 'bOver', 'bFoot', 'bBelly', 'bSec', 'bT', 'bTwist', 'bLine', 'bJoint', 'bGapS', 'bMm']) if (P[n] !== undefined) q[n] = o[n] !== undefined ? o[n] : P[n]; if (h) q.bH = h; return q; };
LAMPS['On a porcelain body'] = {
  'One Long Gourd': on('one', 150, { height: 230, width: 210, prof: [.6, .8, .97, 1, .93, .8, .66], capT: .34, crownT: 2, bFoot: 1.5, bBelly: .25 }),
  'Lotus Stem': on('stem', 170, { height: 230, width: 210, openD: 66, prof: [.42, .8, .98, 1, .88, .66, .4], capT: .3, crownT: 1.5, t1: 'petals', gap1: 66, mm1: 8, ch1: .7, bFoot: 1.75 }),
  'Pleats to the Ground': on('relief', 130, { height: 240, width: 260, prof: [.5, .76, .94, 1, .97, .87, .72], capT: .24, crownT: 2.4, t1: 'pleats', gap1: 24, mm1: 6, ch1: .2, bFoot: 1.7 }),
  'Turning Tower': on('one', 130, { height: 260, width: 180, prof: [.8, .88, .94, .97, .95, .9, .82], capT: .1, crownT: 4, secA: 'square', secB: 'square', twist: -60, bFoot: 1.25, bBelly: 0 }),
  'Mountain Column': on('fluted', 110, { height: 270, width: 180, prof: [.94, .98, 1, 1, .99, .97, .93], capT: .16, crownT: 2.6, pic: 'mist', picGap: 4.5, picMm: 3, picSize: .9, picH: .46, bFoot: 1.04 }),
  'Dunes, One Skin': on('relief', 110, { height: 270, width: 200, prof: [.8, .92, .99, 1, .96, .88, .76], capT: .28, crownT: 2.2, t1: 'dunes', gap1: 20, mm1: 2.6, bFoot: 1.2 }),
  'Moon on a Slab': on('slab', 44, { height: 190, width: 200, prof: [.6, .88, .99, 1, 1, 1, 1], capT: .52, crownT: 2.05, capB: .1 }),
  'Snow over Stone': on('boulder', 95, { height: 190, width: 220, prof: [.66, .9, 1, 1, .98, .95, .92], capT: .55, crownT: 2.1, capB: .1, wob: .26, wobS: 1.8, seed: 7 }),
  'Cap on a Column': on('column', 210, { height: 165, width: 300, openD: 70, prof: [.4, .82, .97, 1, .98, .92, .84], capT: .6, crownT: 2.1, capB: .1 }),
}; }
// the largest usual bulb that fits, checked on a coarse version of the shade
const bestBulb = (L, P) => { let last = null; for (const b of P.kind === 'wall' ? ['a60', 'g45', 'c35', 'mod'] : ['a60', 'g45', 'c35', 'mod']) { const f = L.build({ ...P, bulb: b, t1: 'smooth', t2: 'smooth', pic: 'none', op: 'none' }, { cell: 6 }), q = L.fit(f); last = b; if (q.passes && q.clear >= 9 && q.over < 25) return b; } return last; };

// starting lamps that begin as sculptures. Written by tests/mk.js
LAMPS['From sculptures'] = {"Shell Lamp":{"body":{"from":"Spiral Shell","dir":0,"p":{"kind":"free","height":330,"width":200,"depthRatio":0.92,"fam":"shell","fN":5,"fThick":0.5,"fSpread":0.55,"fBlend":0.35,"fVar":0.2,"wander":0.15,"fTwist":0,"lean":0,"leanDir":0,"seed":4}},
  "height":330,"seed":4,"t1":"f:combed","gap1":7,"mm1":1.1,"ch1":0.3,"var1":0.3,"str1":1,"side1":0,"sdir1":0,"fade1":0.24,"capB":0.02},
  "Knot Lamp":{"body":{"from":"Soft Knot","dir":0,"p":{"kind":"free","height":300,"width":240,"depthRatio":0.92,"fam":"knot","fN":3,"fThick":0.62,"fSpread":0.5,"fBlend":0.4,"fVar":0.35,"wander":0.15,"fTwist":0,"lean":0,"leanDir":0,"seed":3}},
  "width":240,"seed":3,"capB":0.02},
  "Draped Rings":{"body":{"from":"Twin Rings","dir":0,"p":{"kind":"free","height":340,"width":220,"depthRatio":0.92,"fam":"ring","fN":2,"fThick":0.42,"fSpread":0.35,"fBlend":0.5,"fVar":0.45,"wander":0.1,"fTwist":0,"lean":0,"leanDir":0,"seed":4}},
  "height":340,"width":220,"seed":4,"capB":0.02},
  "Veiled Cage":{"body":{"from":"Bone Cage","dir":0,"p":{"kind":"free","height":340,"width":220,"depthRatio":0.92,"fam":"cage","fN":4,"fThick":0.4,"fSpread":0.65,"fBlend":0.5,"fVar":0.5,"wander":0.15,"fTwist":60,"lean":0,"leanDir":0,"seed":12}},
  "height":340,"width":220,"seed":12,"capB":0.02},
  "Flame Lamp":{"body":{"from":"Flame","dir":0,"p":{"kind":"free","height":360,"width":210,"depthRatio":0.92,"fam":"flame","fN":5,"fThick":0.55,"fSpread":0.5,"fBlend":0.4,"fVar":0.5,"wander":0.15,"fTwist":0,"lean":0,"leanDir":0,"seed":3}},
  "height":360,"width":210,"seed":3,"capB":0.02},
  "Cut Stone Lamp":{"body":{"from":"Cut Stone","dir":0,"p":{"kind":"free","height":260,"width":220,"depthRatio":0.92,"fam":"cut","fN":12,"fThick":0.55,"fSpread":0.6,"fBlend":0.18,"fVar":0.5,"wander":0.15,"fTwist":0,"lean":0,"leanDir":0,"seed":5}},
  "height":260,"width":220,"seed":5,"capB":0.02},
  "Cairn Lamp":{"body":{"from":"River Cairn","dir":0,"p":{"kind":"free","height":330,"width":200,"depthRatio":0.92,"fam":"cairn","fN":5,"fThick":0.25,"fSpread":0.5,"fBlend":0.15,"fVar":0.7,"wander":0.06,"fTwist":0,"lean":0,"leanDir":0,"seed":14}},
  "height":330,"seed":14,"capB":0.02}};
// ---------- print weight & cost (shared module, see /mnt/project-files/costcalc) ----------
// Cost of the 3D-printed positive pieces, at print size (scaled up for shrinkage).
// Hollow print: each piece is counted as min(solid volume, surface area x shell), so thin pieces count solid.
const PCOST = (() => {
  const KEY = 'print-cost-v1', S = { price: 0.12, density: 1.15, shell: 2 };
  try { const o = JSON.parse(localStorage.getItem(KEY) || '{}'); for (const k in S) if (typeof o[k] === 'number' && isFinite(o[k])) S[k] = o[k]; } catch (e) { }
  const TX = {
    en: { h: 'Print weight &amp; cost', hs: 'hollow print', price: 'Price', perG: ' / g', dens: 'Material density', shell: 'Hollow shell', solid: 'solid', print: 'Print', forAll: n => `for all ${n} pieces`, forOne: 'for the piece', hollow: s => `printed hollow with a ${s} mm shell`, solidP: 'printed solid', sep: [' ', ', ', '.'], note: 'Printed positives at print size (scaled up for shrinkage), including the pour spares. Thin pieces are counted solid where they are thinner than two shells. Price, density and shell are kept in this browser.' },
    zh: { h: '打印重量与费用', hs: '空心打印', price: '单价', perG: ' / 克', dens: '材料密度', shell: '空心壁厚', solid: '实心', print: '打印', forAll: n => `共 ${n} 件`, forOne: '单件', hollow: s => `空心打印，壁厚 ${s} mm`, solidP: '实心打印', sep: ['，', '，', '。'], note: '按打印尺寸（已放大收缩量）计算打印原型，含浇口。比两层壁更薄的部位按实心计。单价、密度和壁厚保存在本浏览器中。' },
  };
  let src = () => [], lang = () => 'en', timer = 0;
  const tx = k => (TX[lang()] || TX.en)[k];
  function meas(m) {
    let p, I;
    if (m.attributes) { p = m.attributes.position.array; I = m.index ? m.index.array : null; } else { p = m.positions; I = m.indices || null; }
    const n = I ? I.length : p.length / 3; let v = 0, A = 0;
    for (let t = 0; t < n; t += 3) {
      const a = (I ? I[t] : t) * 3, b = (I ? I[t + 1] : t + 1) * 3, c = (I ? I[t + 2] : t + 2) * 3;
      v += (p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c])) / 6;
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], wx = p[c] - p[a], wy = p[c + 1] - p[a + 1], wz = p[c + 2] - p[a + 2];
      A += Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx) / 2;
    }
    return [Math.abs(v), A];
  }
  const fmtW = g => g >= 1000 ? (g / 1000).toFixed(2) + ' kg' : Math.round(g) + ' g';
  function sliders() {
    const host = ROOT.getElementById('sl-print'), h = ROOT.getElementById('pc-h'); if (!host) return;
    if (h) h.innerHTML = `${tx('h')} <small>${tx('hs')}</small>`;
    const L = [['price', tx('price'), .01, 1, .01, v => '¥' + v.toFixed(2) + tx('perG')], ['density', tx('dens'), .9, 1.6, .01, v => v.toFixed(2) + ' g/cm³'], ['shell', tx('shell'), 0, 5, .5, v => v ? v + ' mm' : tx('solid')]];
    host.innerHTML = L.map(([k, lab, mn, mx, st]) => `<div class="row"><label for="pc-${k}">${lab}</label><input type="range" id="pc-${k}" min="${mn}" max="${mx}" step="${st}"><output id="pco-${k}"></output></div>`).join('');
    L.forEach(([k, , , , , f]) => {
      const el = ROOT.getElementById('pc-' + k), o = ROOT.getElementById('pco-' + k);
      el.value = S[k]; o.textContent = f(S[k]);
      el.addEventListener('input', () => { S[k] = +el.value; o.textContent = f(S[k]); try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { } update(); });
    });
  }
  // src() returns a list of sets: [{ title?, parts: [{ name, mesh, k? }] }]; the first set is the one shown under the size readout.
  // mesh: THREE.BufferGeometry or { positions, indices }; k: linear factor from mesh units to print mm (default 1).
  function run() {
    let sets; try { sets = (src() || []).map(s => ({ ...s, parts: (s.parts || []).filter(p => p && p.mesh) })).filter(s => s.parts.length); } catch (e) { console.warn('cost', e); return; }
    const d = ROOT.getElementById('dims');
    if (d && !ROOT.getElementById('costLine')) d.insertAdjacentHTML('beforeend', '<br><span id="costLine"></span>');
    if (!sets.length) { const el = ROOT.getElementById('costLine'); if (el) el.textContent = ''; const m = ROOT.getElementById('costMsg'); if (m) m.innerHTML = ''; return; }
    const sh = S.shell, pr = S.price, den = S.density;
    const R = sets.map(s => {
      const g = s.parts.map(p => { const [v0, a0] = meas(p.mesh), k = p.k || 1, v = v0 * k ** 3, a = a0 * k * k; return [p.name, (sh > 0 ? Math.min(v, a * sh) : v) / 1000 * den]; });
      const tot = g.reduce((t, x) => t + x[1], 0);
      return { title: s.title, g, tot, line: `${tx('print')} ≈ ${fmtW(tot)} · ¥${Math.round(tot * pr)}` };
    });
    const el = ROOT.getElementById('costLine'); if (el) el.textContent = R[0].line;
    const m = ROOT.getElementById('costMsg'); if (!m) return;
    m.innerHTML = R.map(r => (r.title ? `<div class="grp" style="margin-top:8px;font-weight:600">${r.title}</div>` : '') +
      `<div class="ok">${r.line}${tx('sep')[0]}${r.g.length > 1 ? tx('forAll')(r.g.length) : tx('forOne')}${tx('sep')[1]}${sh > 0 ? tx('hollow')(sh) : tx('solidP')}${tx('sep')[2]}</div>` +
      (r.g.length > 1 ? '<div class="kv">' + r.g.map(([n, w]) => `<span>${n}</span><span>${Math.round(w)} g · ¥${Math.round(w * pr)}</span>`).join('') + '</div>' : '')).join('') +
      `<p class="note">${tx('note')}</p>`;
  }
  function update() { clearTimeout(timer); timer = setTimeout(run, 30); }
  function mount(source, opts = {}) {
    src = source; if (opts.lang) lang = opts.lang;
    sliders();
    const d = ROOT.getElementById('dims');
    if (d && window.MutationObserver) new MutationObserver(() => { if (!ROOT.getElementById('costLine')) update(); }).observe(d, { childList: true });
    update();
  }
  return { mount, update, relabel: () => { sliders(); update(); }, settings: S };
})();

{
const $ = s => ROOT.querySelector(s), $$ = s => [...ROOT.querySelectorAll(s)], L = LUC, D = L.DEF, cl = L.cl, clone = o => JSON.parse(JSON.stringify(o));
const pct = v => Math.round(v * 100) + '%', mmv = v => v + ' mm', deg = v => v + '°', off0 = (f, w = 'none') => v => v ? f(v) : w;
const KIND = { table: 'Table' }, esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const CLAY = [['Jade porcelain', 18], ['White porcelain', 14], ['Custom', null]], WARM = { candle: ['Candle, 2200 K', '#ff9a45'], warm: ['Warm, 2700 K', '#ffb46b'], soft: ['Soft white, 3000 K', '#ffc78c'], neutral: ['Neutral, 4000 K', '#ffe2c4'] };
const BR = typeof BRIDGE === 'undefined' ? null : BRIDGE, FAMS = BR ? FS.FAMS : {};
const full = (n, p) => ({ ...clone(D), ...L.STAND, keepBase: false, kind: 'table', autoBulb: true, res: 'fine', warm: 'warm', stem: 900, ...clone(p), name: n });
let P = full('Lotus Stem', LAMPS['On a porcelain body']['Lotus Stem']), view = 'day', room = .2, lamp = 1, F = null, B = null, B0 = null, S = null, M = null, FIT = null, tool = null, sel = -1, picked = 'Lotus Stem';

// ---------- controls ----------
const SL = {
  size: [['height', 'Height', 80, 400, 1, mmv], ['width', 'Width', 80, 400, 1, mmv], ['depth', 'Depth', .4, 1.2, .01, pct]],
  ends: [['capT', 'Top rounding', .02, .8, .01, pct], ['crownT', 'Top shape', 1.3, 6, .05, v => v < 1.8 ? 'pointed' : v < 3 ? 'round' : 'flat'], ['line', 'Line', 0, 1.6, .05, v => v < .1 ? 'as drawn' : v < .7 ? 'soft' : v < 1.2 ? 'flowing' : 'very soft'], ['capB', 'Foot rounding', 0, .6, .01, pct], ['crownB', 'Foot shape', 1.3, 6, .05, v => v < 1.8 ? 'pointed' : v < 3 ? 'round' : 'flat']],
  jar: [['lip', 'Neck', 0, 50, 1, off0(mmv)], ['lipD', 'Mouth', 60, 220, 1, v => 'Ø ' + v + ' mm'], ['footH', 'Foot ring', 0, 40, 1, off0(mmv)], ['join', 'Join of two bowls', 0, 4, .1, off0(v => v.toFixed(1) + ' mm')], ['joinH', 'Join height', .2, .8, .01, pct]],
  sec: [['secAmt', 'How strongly', 0, 1.6, .01, pct], ['twist', 'Twist', -240, 240, 1, off0(deg, 'none')]],
  body: [['lobes', 'Ribs', 0, 24, 1, off0(v => v)], ['lobeD', 'Rib depth', 0, .3, .005, pct], ['lobeS', 'Rib shape', .4, 4, .1, v => v < .8 ? 'cushioned' : v < 1.6 ? 'soft' : 'narrow'], ['folds', 'Cloth folds', 0, 20, 1, off0(v => v)], ['foldD', 'Fold depth', 0, .3, .005, pct], ['foldW', 'Folds open to', 0, 1, .01, v => v < .4 ? 'the foot' : v > .6 ? 'the top' : 'both ends'],
    ['tiers', 'Steps', 0, 10, 1, off0(v => v)], ['tierD', 'Step depth', -.35, .35, .01, v => pct(Math.abs(v)) + (v < 0 ? ' upwards' : '')], ['tierS', 'Step edge', 0, 1, .01, v => v < .2 ? 'crisp' : v < .6 ? 'soft' : 'gentle'], ['rings', 'Broad rings', 0, 16, 1, off0(v => v)], ['ringD', 'Ring depth', 0, .25, .005, pct]],
  free: [['wob', 'Uneven', 0, .6, .01, off0(pct)], ['wobS', 'Uneven scale', .8, 5, .1, v => v < 2 ? 'broad' : v < 3.4 ? 'medium' : 'busy'], ['sway', 'Lean and sway', 0, .7, .01, off0(pct)], ['swayN', 'Sway curves', .5, 2.5, .1, v => v.toFixed(1)], ['swell', 'Bulge', -.3, .5, .01, off0(pct)], ['swellDir', 'Bulge side', -180, 180, 1, deg], ['swellH', 'Bulge height', 0, 1, .01, pct], ['seed', 'Variation', 1, 99, 1, v => '#' + v]],
  t1: lay(1), t2: lay(2), fam: [], dir: [],
  pic: [['picGap', 'Line spacing', 3, 12, .1, v => v.toFixed(1) + ' mm'], ['picMm', 'Line depth', .4, 3.5, .1, v => v.toFixed(1) + ' mm'], ['picSize', 'Picture size', .3, 1, .01, pct], ['picH', 'Picture height', .2, .8, .01, pct], ['picDir', 'Picture side', -180, 180, 1, deg]],
  op: [['opGap', 'Spacing', 12, 70, .5, mmv], ['opSize', 'Hole size', .2, 1, .01, pct], ['opLo', 'From', 0, .9, .01, pct], ['opHi', 'To', .1, 1, .01, pct], ['opFade', 'Fade out', 0, 1, .01, off0(pct)], ['opSide', 'One side only', 0, 1, .01, off0(pct, 'all around')], ['opDir', 'Which side', -180, 180, 1, deg]],
  wallt: [['wall', 'Fired wall', 3, 7, .1, v => v.toFixed(1) + ' mm']],
  open: [['openD', 'Opening, fired', 45, 200, 1, v => 'Ø ' + v + ' mm']], flange: [['flange', 'Flat rim width', 14, 50, 1, mmv]], stem: [['stem', 'Stand height', 200, 1500, 10, mmv]],
  base: [['bH', 'Base height', 30, 250, 1, mmv], ['bOver', 'Extra radius', 0, 130, 1, off0(mmv, 'flush')], ['bFoot', 'Foot width', .6, 1.8, .01, pct], ['bBelly', 'Belly', -.35, .8, .01, v => v ? pct(Math.abs(v)) + (v < 0 ? ' in' : '') : 'straight'], ['bTwist', 'Twist', -180, 180, 1, off0(deg)], ['bLine', 'Shadow line', 0, 8, .5, off0(mmv)]], baseT: [['bGapS', 'Size', 6, 70, .5, mmv], ['bMm', 'Relief', -6, 8, .1, v => v.toFixed(1) + ' mm']],
  curve: ['Shoulder','Waist','Heel'].map(label => ['b'+label, label, -30, 38, 1, v => (v>0?'+':'') + v + ' mm']),
  joint: [['bGap', 'Radial play', .5, 2.5, .1, v => v.toFixed(1) + ' mm'], ['bWall', 'Base wall, fired', 3, 9, .1, v => v.toFixed(1) + ' mm']],
  clay: [['shrink', 'Shrinkage', 5, 25, .5, v => v + '%']],
  mold: [['partsMax', 'Most parts', 2, 7, 1, v => v], ['draft', 'Release angle', 0, 6, .5, deg], ['plaster', 'Plaster wall', 20, 80, 1, mmv], ['spareH', 'Pour spare', 15, 60, 1, mmv]],
};
function lay(q) { return [['gap' + q, 'Size', 4, 90, .5, mmv], ['mm' + q, 'Relief', -10, 14, .1, v => v ? v.toFixed(1) + ' mm' + (v < 0 ? ' in' : '') : 'flat'], ['ch' + q, 'Character', 0, 1, .01, pct], ['tw' + q, 'Slant', -180, 180, 1, off0(deg, 'straight')], ['lo' + q, 'From', 0, .95, .01, v => v ? pct(v) : 'the foot'], ['hi' + q, 'To', .05, 1, .01, v => v < 1 ? pct(v) : 'the top'], ['fade' + q, 'Edge', .02, .6, .01, v => v < .1 ? 'sharp' : v < .3 ? 'soft' : 'gradual']]; }
const inp = {};
for (const g in SL) { const host = $('#s-' + g); host.innerHTML = SL[g].map(([k, lab, a, b, st]) => `<div class="row" id="r-${k}"><label for="i-${k}">${lab}</label><input type="range" id="i-${k}" min="${a}" max="${b}" step="${st}"><output id="o-${k}"></output></div>`).join('');
  for (const [k, , , , , fmt] of SL[g]) { const el = $('#i-' + k); inp[k] = { el, fmt }; el.addEventListener('input', () => { P[k] = +el.value; $('#o-' + k).textContent = fmt(P[k]); touch(); draft(); }); el.addEventListener('change', () => { commit(); }); } }
const FAM = [['fN', 'Parts', 0, 60, 1, v => v], ['fThick', 'Thickness', 0, 1, .01, pct], ['fSpread', 'Spread', 0, 1, .01, pct], ['fBlend', 'Softness', 0, 1, .01, pct], ['fVar', 'Unevenness', 0, 1, .01, off0(pct, 'regular')], ['wander', 'Wandering', 0, 1, .01, off0(pct)], ['fTwist', 'Twist of the body', -360, 360, 1, off0(deg)], ['dir', 'Side in front', -180, 180, 5, deg]];
const bget = k => k === 'dir' ? P.body.dir || 0 : P.body.p[k] || 0;
$('#s-fam').innerHTML = FAM.map(([k, lab, a, b, st]) => `<div class="row" id="b-${k}"><label for="bi-${k}">${lab}</label><input type="range" id="bi-${k}" min="${a}" max="${b}" step="${st}"><output></output></div>`).join('');
for (const [k, , , , , fmt] of FAM) { const el = $('#bi-' + k); el.addEventListener('input', () => { el.nextElementSibling.textContent = fmt(+el.value); }); el.addEventListener('change', () => { P.body = clone(P.body); if (k === 'dir') P.body.dir = +el.value; else P.body.p[k] = +el.value; touch(); commit(); }); }
const famBody = (k, R) => { const q = BR.start(k, R); return { fam: k, dir: 0, p: q }; };
if (BR) { $('#bodies').innerHTML = [['round', 'Turned'], ...Object.entries(FAMS).filter(([k]) => BR.GOOD.includes(k)).map(([k, f]) => [k, f.label])].map(([v, t]) => `<button class="chip" data-v="${v}">${t}</button>`).join(''); $('#bodies').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const k = b.dataset.v; if (k === 'round') { if (!P.body) return; P.body = null; P.name = 'Untitled'; } else { P.body = famBody(k, Math.random); Object.assign(P, { sway: 0, spots: [], capB: P.kind === 'wall' ? .22 : .02, height: Math.max(P.height, 300), width: Math.max(P.width, 230) }); if (P.kind === 'wall') P.width = Math.round(cl(P.height / BR.table(P).ratio, 80, 400)); P.name = FAMS[k].label + ' ' + P.body.p.seed; } touch(); sel = -1; camReset = true; sync(); commit(); }); } else $('#bodies').previousElementSibling.hidden = true;
const syncBody = () => { const b = P.body, A = b && b.p.kind === 'free' && FAMS[b.p.fam]; $$('[data-turned]').forEach(e => { e.hidden = !!b; }); $('#bodyOn').hidden = !b; for (const k of ['capT', 'crownT']) $('#r-' + k).hidden = !!b; for (const k of ['capB', 'crownB']) $('#r-' + k).hidden = !!b && P.kind !== 'wall'; press('#bodies', b ? (A ? b.p.fam : '') : 'round'); if (!b) return;
  $('#bodyMsg').textContent = b.from ? `Sculptural shade based on “${b.from}”.` : 'Deep gaps are bridged by the porcelain, so the bulb stays inside.'; const lab = A ? { fN: A.n[0], fThick: A.thick, fSpread: A.spread, fBlend: A.blend } : {}; for (const [k, , , , , fmt] of FAM) { const r = $('#b-' + k); r.hidden = !A && k !== 'dir'; if (lab[k]) r.firstChild.textContent = lab[k]; if (k === 'fN' && A) { $('#bi-fN').min = A.n[1]; $('#bi-fN').max = A.n[2]; } $('#bi-' + k).value = bget(k); r.lastChild.textContent = fmt(+bget(k)); } };
const chips = (id, items, on) => { const h = $(id); h.innerHTML = items.map(([v, t]) => `<button class="chip" data-v="${v}">${t}</button>`).join(''); h.addEventListener('click', e => { const b = e.target.closest('button'); if (b) { on(b.dataset.v); sync(); commit(); } }); };
const press = (id, v) => $$(id + ' button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === String(v)));
const touch = () => { picked = null; press('#presets', ''); };
const opts = (id, o, k) => { const h = $(id); h.innerHTML = Object.entries(o).map(([v, t]) => `<option value="${v}">${t[0]}</option>`).join(''); h.addEventListener('change', () => { P[k] = h.value; touch(); sync(); commit(); }); };
opts('#secA', L.SECT, 'secA'); opts('#secB', L.SECT, 'secB'); opts('#t2', L.SKINS, 't2'); if (BR) $('#t2').innerHTML = [['Lucerna', 0], ['Formcast', 1]].map(([g, f]) => `<optgroup label="${g}">${Object.entries(L.SKINS).filter(([k]) => k.startsWith('f:') === !!f).map(([v, t]) => `<option value="${v}">${t[0]}</option>`).join('')}</optgroup>`).join('');
$('#t2').addEventListener('input', () => { P.calm2 = 0; }); const setT1 = v => { P.t1 = v; const F0 = L.SKINS[v][2]; if (F0) { const k = cl(Math.sqrt(P.width * P.height) / 215, .5, 1.6); P.gap1 = +cl(F0[2] * k, 4, 90).toFixed(1); P.mm1 = +cl(F0[3] * k, -10, 14).toFixed(1); P.ch1 = F0[4]; P.var1 = .5; P.str1 = 1; P.side1 = 0; P.calm1 = 0; P.sdir1 = 0; } else if (P.mm1 <= 0) P.mm1 = 2; touch(); };
const t1of = f => Object.entries(L.SKINS).filter(([k]) => k.startsWith('f:') === f).map(([k, v]) => [k, v[0]]); chips('#t1', t1of(false), setT1); if (BR) chips('#t1f', t1of(true), setT1); else $('#t1f').parentElement.hidden = true;
chips('#pics', Object.entries(L.PICS).filter(([k]) => k !== 'mountains').map(([k, v]) => [k, v[0]]), v => { if (v === 'image' && !P.img) { $('#file').click(); return; } P.pic = v; touch(); });
chips('#ops', Object.entries(L.OPEN).map(([k, v]) => [k, v[0]]), v => { P.op = v; touch(); });
chips('#bulbs', [['auto', 'Choose for me'], ...Object.entries(L.BULBS).map(([k, v]) => [k, v[0]])], v => { P.autoBulb = v === 'auto'; if (v !== 'auto') P.bulb = v; });
// The small elevation drawings distinguish related profiles before a mesh is built.
let assembledView='day';
const drawings = {
  one:['Flare','M19 4H41Q40 16 50 38H10Q20 16 19 4Z'],
  relief:['Pleated','M16 8H44Q45 24 50 38H10Q15 24 16 8Z M22 8L19 38 M30 8V38 M38 8L41 38'],
  stem:['Stem','M20 3H40Q35 23 47 38H13Q25 23 20 3Z'],
  fluted:['Fluted','M12 12H48L50 38H10Z M18 12L17 38 M24 12V38 M30 12V38 M36 12V38 M42 12L43 38'],
  slab:['Slab','M5 27H55V38H5Z'],
  boulder:['Pebble','M9 37Q0 29 8 17Q15 10 28 11Q51 10 55 24Q57 33 49 38Z'],
  block:['Block','M10 9H50V38H10Z M41 9V38'],
  column:['Column','M19 3H41L44 38H16Z'],
  reeds:['Reeded','M19 3H41L43 38H17Z M23 3L22 38 M28 3V38 M33 3V38 M38 3L39 38'],
  six:['Faceted','M16 5H44L46 38H14Z M22 5L21 38 M38 5L39 38']
};
const resetCurve = () => { P.bShoulder=P.bWaist=P.bHeel=0; };
$('#resetCurve').onclick=()=>{ resetCurve(); sync(); commit(); };
for (const [id,g] of [['#bases','line'],['#bases2','far']]) {
  const entries=Object.entries(L.BASES).filter(([,v])=>v[1]===g).map(([k])=>{
    const [name,path]=drawings[k];
    return [k,'<svg viewBox="0 0 60 42" aria-hidden="true"><path d="'+path+'"/></svg>'+name];
  });
  chips(id, entries, k=>{
    const joint=P.bJoint;
    L.setStyle(P,k);
    P.bJoint=joint;
    resetCurve();
    camReset=true;
  });
}
$('#retain').onchange=e=>{ P.keepBase=e.target.checked; commit(false); };
$('#baseOn').addEventListener('input',e=>{
  if(e.target.id!=='retain') P.keepBase=$('#retain').checked=true;
},true);
$('#baseOn').addEventListener('click',e=>{
  if(e.target.closest('button.chip')) P.keepBase=$('#retain').checked=true;
},true);
$('#construction').onclick=e=>{
  const b=e.target.closest('button');
  if(!b || P.base===(b.dataset.v==='two'))return;
  P.base=b.dataset.v==='two';
  if(P.base && P.openD<45) P.openD=66;
  camReset=true;
  sync(); commit();
};
$('#together').onclick=()=>setView(assembledView);
$('#download').onclick=()=>$('[data-tab=out]').click();
$('#quickSave').onclick=()=>{
  $('#save').click();
  $('#quickSave').textContent=$('#libMsg').textContent.startsWith('Saved')?'Saved':'Retry';
  setTimeout(()=>$('#quickSave').textContent='Save',1700);
};
function syncDuo(two) {
  press('#construction',two?'two':'one');
  $('#retain').checked=!!P.keepBase;
  $('#arrange').hidden=!two;
  $('[data-tab=base]').hidden=!two;
  $('.tabs').classList.toggle('single',!two);
  if(!two&&!$('#pane-base').hidden) $('[data-tab=form]').click();
  if(!two&&view==='apart') setView(assembledView);
}
chips('#joint', [['twist', 'Twist lock · 45°'], ['seat', 'Resting seat']], v => { P.bJoint = v; touch(); }); chips('#hold', Object.entries(L.HOLDS).map(([k, v]) => [k, v[0]]), v => { P.bHold = v; });
opts('#bSec', { same: ['As the shade'], ...L.SECT }, 'bSec'); opts('#bT', { smooth: ['Perfectly smooth'], same: ['Same as the shade'], ...Object.fromEntries(Object.entries(L.SKINS).filter(([k]) => k !== 'smooth')) }, 'bT');
chips('#warm', Object.entries(WARM).map(([k, v]) => [k, v[0]]), v => { P.warm = v; }); chips('#cable', Object.entries(L.CABLE).map(([k, v]) => [k, v[0]]), v => { P.cable = v; });
chips('#clay', CLAY.map(([n, s]) => [n, n + (s ? ' ' + s + '%' : '')]), v => { const s = CLAY.find(c => c[0] === v)[1]; if (s) P.shrink = s; });
chips('#partsMode', [['auto', 'Choose for me'], ...[1, 2, 3, 4, 5, 6, 7].map(n => [n, n + ''])], v => { P.partsMode = v === 'auto' ? 'auto' : 'fixed'; if (v !== 'auto') P.parts = +v; });
chips('#res', [['std', 'Standard'], ['fine', 'Fine'], ['ultra', 'Finest']], v => { P.res = v; }); chips('#tools', Object.entries(L.SPOTS).map(([k, v]) => [k, v[0]]), v => { tool = tool === v ? null : v; press('#tools', tool); $('#view').style.cursor = tool ? 'crosshair' : ''; });
for (const k of ['openFull', 'openT', 'openB', 'marks']) $('#c-' + k).addEventListener('change', e => { P[k] = e.target.checked; sync(); commit(); });
$('#presets').innerHTML = Object.entries(LAMPS).sort((a, b) => (b[0] === 'On a porcelain body') - (a[0] === 'On a porcelain body')).map(([g, o]) => `<div class="grp">${g === 'On a porcelain body' ? 'Paired designs' : g === 'Table' ? 'Classic shades' : 'Sculptural shades'}</div><div class="chips">${Object.keys(o).map(n => `<button class="chip" data-v="${n}">${n}</button>`).join('')}</div>`).join('');
$('#presets').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const n = b.dataset.v; for (const g in LAMPS) if (LAMPS[g][n]) P = keep(full(n, LAMPS[g][n])); picked = n; sel = -1; camReset = true; sync(); commit(); });
function keep(q) {
  for(const k of ['shrink','warm','res','plaster','marks','wall','keepBase']) q[k]=P[k];
  const standKeys=P.keepBase||!P.base ? Object.keys(L.STAND) : ['bJoint','bGap','bWall','bHold'];
  for(const k of standKeys) q[k]=P[k];
  q.kind='table';
  q.base=P.base;
  q.openFull=false;
  if(q.base) q.openD=Math.max(66,q.openD);
  return q;
}
// a third of the ideas starts from a sculpture's body
const ideaB = kind => { let o = idea(Math.random() * 1e9 | 0, kind, L); if (P.base && kind === 'table') { o.openD = Math.max(o.openD || 74, 66); o = L.standIdea(Math.random, { ...full('', {}), ...o }); } if (!BR || Math.random() > .35) return o; const k = BR.GOOD[Math.floor(Math.random() * BR.GOOD.length)], q = { ...o, body: famBody(k, Math.random), secA: 'round', secB: 'round', twist: 0, lobes: 0, folds: 0, tiers: 0, rings: 0, sway: 0, depth: 1, capB: kind === 'wall' ? .22 : .02, openFull: false, openT: false, op: 'none', pic: 'none' }; if (Math.random() < .55) q.t1 = 'smooth'; q.t2 = 'smooth'; q.height = Math.round(280 + Math.random() * 110); q.width = Math.round(Math.max(200, q.height * (.62 + Math.random() * .3))); if (kind === 'wall') q.width = Math.round(cl(q.height / BR.table(q).ratio, 180, 400)); q.name = FAMS[k].label + ' ' + q.body.p.seed; return { ...q, ...(({ height, width }) => ({ height, width }))(BR.roomy(q)) }; };
$('#rand').addEventListener('click', () => { P = keep({ ...full('', {}), ...ideaB(P.kind) }); touch(); sel = -1; camReset = true; sync(); commit(); });
$('#name').addEventListener('change', e => { P.name = e.target.value.trim() || 'Untitled'; commit(false); });
// silhouette
const pc = $('#prof'); let drag = -1; const pxy = i => { const w = pc.clientWidth, h = pc.clientHeight; return [w / 2 + P.prof[i] * (w / 2 - 18), h - 14 - i / 6 * (h - 28)]; };
function drawProf() { const w = pc.clientWidth, h = pc.clientHeight, d = devicePixelRatio || 1; if (!w) return; pc.width = w * d; pc.height = h * d; const g = pc.getContext('2d'), cs = getComputedStyle(ROOT.host), m = L.macro(P); g.scale(d, d); g.fillStyle = cs.getPropertyValue('--glow'); g.beginPath(); for (const s of [1, -1]) for (let i = 0; i <= 120; i++) { const t = s > 0 ? i / 120 : 1 - i / 120, x = w / 2 + s * Math.max(m.R0(t), m.min(t)) / m.W * (w / 2 - 18), y = h - 14 - t * (h - 28); g[i || s < 0 ? 'lineTo' : 'moveTo'](x, y); } g.closePath(); g.fill(); for (let i = 0; i < 7; i++) { const [x, y] = pxy(i); g.beginPath(); g.arc(x, y, 7, 0, 7); g.fillStyle = cs.getPropertyValue('--panel'); g.fill(); g.lineWidth = 2.5; g.strokeStyle = cs.getPropertyValue('--acc'); g.stroke(); } }
pc.addEventListener('pointerdown', e => { const r = pc.getBoundingClientRect(); let b = 1e9; for (let i = 0; i < 7; i++) { const q = Math.abs(pxy(i)[1] - (e.clientY - r.top)); if (q < b) { b = q; drag = i; } } pc.setPointerCapture(e.pointerId); mv(e); });
const mv = e => { if (drag < 0) return; const r = pc.getBoundingClientRect(), w = r.width; P.prof[drag] = +cl(Math.abs(e.clientX - r.left - w / 2) / (w / 2 - 18), .12, 1).toFixed(3); touch(); drawProf(); draft(); };
pc.addEventListener('pointermove', mv); for (const t of ['pointerup', 'pointercancel']) pc.addEventListener(t, () => { if (drag >= 0) { drag = -1; commit(); } });
new ResizeObserver(drawProf).observe(pc);
// picture upload
$('#file').addEventListener('change', async e => { const f = e.target.files[0]; if (!f) return; try { const b = await createImageBitmap(f), c = document.createElement('canvas'), n = L.PN; c.width = c.height = n; const g = c.getContext('2d'), s = Math.min(b.width, b.height); g.fillStyle = '#fff'; g.fillRect(0, 0, n, n); g.drawImage(b, (b.width - s) / 2, (b.height - s) / 2, s, s, 0, 0, n, n); const d = g.getImageData(0, 0, n, n).data, v = new Float32Array(n * n); let lo = 255, hi = 0; for (let i = 0; i < n * n; i++) { v[i] = .3 * d[i * 4] + .59 * d[i * 4 + 1] + .11 * d[i * 4 + 2]; lo = Math.min(lo, v[i]); hi = Math.max(hi, v[i]); } let t = ''; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) t += String.fromCharCode(Math.round((v[(n - 1 - j) * n + i] - lo) / (hi - lo || 1) * 255)); P.img = btoa(t); P.pic = 'image'; touch(); sync(); commit(); } catch (x) { $('#picMsg').textContent = 'That picture could not be read. Try a JPG or PNG.'; } e.target.value = ''; });
$('#upload').addEventListener('click', () => $('#file').click());
// hand spots
const SP = [['size', 'Size', 10, 200, 1, mmv], ['mm', 'Strength', 1, 30, .5, mmv], ['th', 'Around', -180, 180, 1, deg], ['h', 'Height', .03, .97, .01, pct]];
function drawSpots() { $('#spots').innerHTML = P.spots.length ? P.spots.map((s, i) => `<div class="sp" aria-current="${i === sel}"><button class="lnk" data-i="${i}">${L.SPOTS[s.type][0]}</button><button class="lnk del" data-d="${i}" aria-label="Remove">Remove</button>${i === sel ? SP.filter(q => q[0] !== 'mm' || !['hole', 'smooth'].includes(s.type)).map(([k, lab, a, b, st, f]) => `<div class="row"><label for="p-${k}">${lab}</label><input type="range" id="p-${k}" data-k="${k}" min="${a}" max="${b}" step="${st}" value="${s[k]}"><output>${f(s[k])}</output></div>`).join('') : ''}</div>`).join('') : '<p class="note">Nothing yet. Choose a tool, then click the lamp where you want it.</p>'; }
$('#spots').addEventListener('click', e => { const d = e.target.dataset; if (d.i) { sel = sel === +d.i ? -1 : +d.i; drawSpots(); } if (d.d) { P.spots.splice(+d.d, 1); sel = -1; drawSpots(); commit(); } });
$('#spots').addEventListener('input', e => { const k = e.target.dataset.k; if (!k) return; P.spots[sel][k] = +e.target.value; e.target.nextElementSibling.textContent = SP.find(q => q[0] === k)[5](+e.target.value); draft(); }); $('#spots').addEventListener('change', () => commit());

const onBody = () => P.base && P.kind === 'table', lift = () => P.kind === 'floor' ? P.stem : onBody() && B ? B.deck : 0;
function sync() { for (const k in inp) { inp[k].el.value = P[k]; $('#o-' + k).textContent = inp[k].fmt(P[k]); } for (const k of ['secA', 'secB', 't2']) $('#' + k).value = P[k]; $('#name').value = P.name;
  const bs = onBody(); syncDuo(bs); $('#baseOn').hidden = !P.base; $('#jointFix').hidden = !P.base;  $('#s-baseT').hidden = P.bT === 'smooth' || P.bT === 'same'; $('#bSec').value = P.bSec; $('#bT').value = P.bT; press('#joint', P.bJoint); press('#hold', P.bHold); press('#bases', P.bStyle); press('#bases2', P.bStyle); $('#r-bLine').hidden = P.bJoint === 'seat' || P.bSec === 'same'; $('#s-jar').hidden = !!P.body || P.kind === 'wall' || P.kind === 'hang'; for (const k of ['lip', 'lipD']) $('#r-' + k).hidden = !P.openT; $('#r-lipD').hidden = !P.openT || !P.lip; $('#r-joinH').hidden = !P.join; $('#r-line').hidden = !!P.body; $('[data-mode=apart]').hidden = !bs; if (!bs && view === 'apart') setView(assembledView);
   press('#t1', P.t1); press('#t1f', P.t1); for (const q of [1, 2]) $('#r-tw' + q).hidden = String(P['t' + q]).startsWith('f:'); press('#pics', P.pic); press('#ops', P.op); press('#warm', P.warm); press('#cable', P.cable); press('#res', P.res); press('#partsMode', P.partsMode === 'auto' ? 'auto' : P.parts); press('#clay', (CLAY.find(c => c[1] === P.shrink) || ['Custom'])[0]); press('#presets', picked || '');
  for (const k of ['openFull', 'openT', 'openB', 'marks']) $('#c-' + k).checked = P[k]; const w = P.kind === 'wall', h = P.kind === 'hang'; $$('[data-k]').forEach(e => { if (e.closest('.pane') && !e.matches('input')) e.hidden = !e.dataset.k.split(' ').includes(P.kind); }); $('#r-openD').hidden = w || (h && P.openFull);
  $('#lay1').hidden = P.t1 === 'smooth'; $('#lay2').hidden = P.t2 === 'smooth'; $('#picOn').hidden = P.pic === 'none'; $('#opOn').hidden = P.op === 'none'; $('[data-mode=back]').hidden = !w; if (!w && view === 'back') setView('day'); drawSpots(); drawProf(); syncBody(); }

// ---------- history and library ----------
let hist = [], hi = -1; const HK = 'lucerna-duo-v1', get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } }, put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
function commit(build = true) { const s = JSON.stringify(P); if (hist[hi] !== s) { hist = hist.slice(0, hi + 1); hist.push(s); if (hist.length > 60) hist.shift(); hi = hist.length - 1; } put(HK + '-now', P); $('#undo').disabled = hi < 1; $('#redo').disabled = hi >= hist.length - 1; if (build) solid(); }
const step = d => { if (hi + d < 0 || hi + d >= hist.length) return; hi += d; const k = P.kind; P = JSON.parse(hist[hi]); if (k !== P.kind) camReset = true; picked = null; sync(); commit(); }; $('#undo').onclick = () => step(-1); $('#redo').onclick = () => step(1);
addEventListener('keydown', e => { if (!$('.side').inert && !ROOT.host.hidden && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !/^(text|)$/.test(e.composedPath()[0].type ?? 'x')) { e.preventDefault(); step(e.shiftKey ? 1 : -1); } });
let lib = get(HK + '-lib', []), gone = null; const undoGone = () => { clearTimeout(gone.tm); lib.splice(Math.min(gone.i, lib.length), 0, gone.item); put(HK + '-lib', lib); gone = null; drawLib(); }; function drawLib() { $('#lib').innerHTML = lib.length || gone ? lib.map((p, i) => `<div><span>${esc(p.name)}</span><button data-o="${i}">Open</button><button data-d="${i}">Delete</button></div>`).join('') : '<p class="note">No saved lamps yet.</p>'; if (gone) {
    const h=$('#lib'), row=document.createElement('div'), name=document.createElement('span'), undo=document.createElement('button');
    name.textContent=gone.name+' removed'; undo.textContent='Undo'; undo.onclick=undoGone; row.append(name,undo);
    h.insertBefore(row,h.children[gone.i]||null);
  } }
$('#save').onclick = () => { lib = lib.filter(p => p.name !== P.name); lib.unshift(clone(P)); const ok = put(HK + '-lib', lib); drawLib(); $('#libMsg').textContent = ok ? 'Saved in this browser.' : 'This browser did not let the page save.'; };
$('#lib').onclick = e => { const d = e.target.dataset; if (d.o) { P = fromSettings(lib[d.o]); picked = null; camReset = true; sync(); commit(); } if (d.d) { const i = +d.d, item = lib.splice(i, 1)[0]; if (gone) clearTimeout(gone.tm); gone = { i, item, name: item.name, tm: setTimeout(() => { gone = null; drawLib(); }, 10000) }; put(HK + '-lib', lib); drawLib(); } };
$('#load').addEventListener('change', async e => { try { const o = JSON.parse(await e.target.files[0].text()); P = fromSettings(o.params || o); picked = null; camReset = true; sync(); commit(); } catch (x) { $('#libMsg').textContent = 'Open a Lucerna table lamp settings file.'; } e.target.value = ''; });

// ---------- the room ----------
THREE.ColorManagement.legacyMode = false; const cv = $('#view'), R = new THREE.WebGLRenderer({ canvas: cv, antialias: true, preserveDrawingBuffer: true }); R.outputEncoding = THREE.sRGBEncoding; R.toneMapping = THREE.ACESFilmicToneMapping; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap; R.setPixelRatio(Math.min(2, devicePixelRatio || 1));
const sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(28, 1, 20, 9000), ctl = new THREE.OrbitControls(cam, cv); ctl.enableDamping = true; ctl.dampingFactor = .12; let camReset = true;
const pm = new THREE.PMREMGenerator(R); sc.environment = pm.fromScene(new THREE.RoomEnvironment(), .04).texture; R.physicallyCorrectLights = true; const hemi = new THREE.HemisphereLight('#eef2f6', '#a89a88', 1); sc.add(hemi);
const key = new THREE.DirectionalLight('#dfe8ff', 1); key.position.set(-500, 900, 800); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 6; key.shadow.bias = -.0006; key.shadow.normalBias = 1.5; Object.assign(key.shadow.camera, { left: -500, right: 500, top: 600, bottom: -500, near: 10, far: 2600 }); sc.add(key, key.target);
const bl = new THREE.PointLight('#ffb46b', 1, 0, 2); bl.castShadow = true; bl.shadow.mapSize.set(1024, 1024); bl.shadow.radius = 3; bl.shadow.bias = -.004; bl.shadow.camera.near = 4; const soft = new THREE.PointLight('#ffb46b', 1, 0, 2); sc.add(bl, soft);
const G = new THREE.Group(); sc.add(G); // everything rebuilt with the lamp
const U = { uLamp: { value: 1 }, uCol: { value: new THREE.Color('#ffb46b') }, uMap: { value: 0 } };
const hook = (m, offs, cut = true) => { m.onBeforeCompile = s => { Object.assign(s.uniforms, U, { uOff: offs }); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aHole;attribute float aGlow;attribute float aThick;attribute vec3 aTint;uniform float uOff;varying float vHole,vGlow,vThick;varying vec3 vTint;').replace('#include <begin_vertex>', 'vec3 transformed=position-normal*uOff;vHole=aHole;vGlow=aGlow;vThick=aThick;vTint=aTint;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uLamp,uMap;uniform vec3 uCol;varying float vHole,vGlow,vThick;varying vec3 vTint;').replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + (cut ? 'if(vHole<0.)discard;' : '')).replace('#include <emissivemap_fragment>', 'if(uMap>1.5){diffuseColor.rgb=vTint;}else if(uMap>.5){float q=clamp((vThick-1.)/1.1,0.,1.);diffuseColor.rgb=mix(vec3(1.,.72,.32),vec3(.16,.2,.34),q);}else{float g=vGlow*uLamp;totalEmissiveRadiance+=pow(uCol,vec3(1.+.55*clamp(1.15-vGlow,0.,1.)))*g;}'); }; m.customProgramCacheKey = () => 'lamp' + cut; return m; };
const zero = { value: 0 }, inO = { value: 3 }, body = hook(new THREE.MeshStandardMaterial({ color: '#f3efe6', roughness: .62, envMapIntensity: 1 }), zero), inner = hook(new THREE.MeshStandardMaterial({ color: '#f3efe6', roughness: .7, side: THREE.BackSide }), inO);
const dist = new THREE.MeshDistanceMaterial({ side: THREE.DoubleSide }); dist.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aHole;varying float vHole;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHole=aHole;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vHole;').replace('#include <clipping_planes_fragment>', 'if(vHole<0.)discard;'); };
const wallM = new THREE.MeshStandardMaterial({ color: '#c2c9c1', roughness: .95, envMapIntensity: .8 }), tabM = new THREE.MeshStandardMaterial({ color: '#6d5a49', roughness: .6, envMapIntensity: .8 }), metal = new THREE.MeshStandardMaterial({ color: '#8d9296', metalness: .7, roughness: .4 }), black = new THREE.MeshStandardMaterial({ color: '#26241f', roughness: .5, metalness: .3 }), glass = new THREE.MeshStandardMaterial({ color: '#fff6e6', emissive: '#ffd9a0', emissiveIntensity: 2.4, roughness: .3 }), plasterM = new THREE.MeshStandardMaterial({ color: '#dcd8d0', roughness: .95, flatShading: false }), base = new THREE.MeshStandardMaterial({ color: '#cbb487', roughness: .9 });
const mesh = (g, m, x = 0, y = 0, z = 0, sh = true) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = sh; return o; };
function geo(s, glow, tint) { const g = new THREE.BufferGeometry(), a = (n, v, k) => g.setAttribute(n, new THREE.BufferAttribute(v, k)); a('position', s.positions, 3); a('normal', s.normals, 3); a('aHole', s.hole, 1); a('aGlow', glow, 1); a('aThick', s.thick.map(t => t / P.wall), 1); a('aTint', tint || new Float32Array(s.positions.length), 3); g.setIndex(new THREE.BufferAttribute(s.indices, 1)); return g; }
// light through the wall: how much of the bulb reaches each point of the inside, weakened by the thickness there
function glowOf(s, b) { const p = s.positions, n = s.normals, N = p.length / 3, E = new Float32Array(N), pts = b.mod ? [b.c] : [b.c, [b.c[0], (b.c[1] * 2 + b.top) / 3, b.c[2]]]; let m = 0; for (let i = 0; i < N; i++) { let e = 0; for (const c of pts) { const x = c[0] - p[i * 3], y = c[1] - p[i * 3 + 1], z = c[2] - p[i * 3 + 2], d2 = x * x + y * y + z * z + 900; e += Math.max(0, -(x * n[i * 3] + y * n[i * 3 + 1] + z * n[i * 3 + 2]) / Math.sqrt(d2)) / d2; } E[i] = e; m += e; } m = m / N || 1; for (let i = 0; i < N; i++) { const e = E[i] / m, q = .42 + .58 * e / (1 + .22 * e); E[i] = q * Math.exp(-(s.thick[i] - P.wall) / 1.2 - (P.wall - 3) / 3.2); } return E; }
const HUE = [[.36, .62, .55], [.86, .62, .33], [.44, .53, .74], [.78, .47, .42], [.6, .66, .38], [.6, .47, .68], [.42, .66, .74], [.75, .7, .55]];
function tints(f, s) { const T = new Float32Array(s.positions.length), own = new Int8Array(f.N).fill(0); f.sec.forEach(([a, b], k) => { for (let i = a; i < b; i++) own[i % f.N] = k; }); for (let i = 0; i < T.length / 3; i++) { const c = HUE[own[Math.min(f.N - 1, i % s.nc % f.N)] % 8]; T.set(c, i * 3); } return T; }
function strip(f, s, row, wallT) { const nc = s.nc, o = row * nc, pos = [], nor = [], I = [], up = row ? 1 : -1; for (let i = 0; i < nc; i++) { const q = (o + i) * 3, nx = s.normals[q], nz = s.normals[q + 2], l = Math.hypot(nx, nz) || 1; pos.push(s.positions[q], s.positions[q + 1], s.positions[q + 2], s.positions[q] - nx / l * wallT, s.positions[q + 1] - s.normals[q + 1] * wallT, s.positions[q + 2] - nz / l * wallT); nor.push(0, up, 0, 0, up, 0); if (i) { const a = i * 2 - 2; I.push(a, a + 1, a + 3, a, a + 3, a + 2); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(I); return mesh(g, rimM); }
const rimM = new THREE.MeshStandardMaterial({ color: '#f3efe6', roughness: .65, side: THREE.DoubleSide, emissive: '#ffb46b', emissiveIntensity: .3 });
function backMesh(f) { const B = f.back, C = 90, st = Math.max(1, Math.round(f.nB / 260)), rows = []; for (let j = 0; j < f.nB; j += st) rows.push(j); const n = rows.length, pos = new Float32Array(n * C * 3), hole = new Float32Array(n * C), nor = new Float32Array(n * C * 3), I = [], N = f.N; rows.forEach((j, a) => { const h = f.rows[j].h, y = h * f.H, l = f.cx(h) - f.r[j * N], r = f.cx(h) + f.r[j * N + N - 1]; for (let i = 0; i < C; i++) { const x = L.cl(l + (r - l) * i / (C - 1), l, r), o = a * C + i; pos.set([x, y, 0], o * 3); nor[o * 3 + 2] = -1; hole[o] = Math.min(B.open(x, y), B.key(x, y)); } }); for (let a = 0; a < n - 1; a++) for (let i = 0; i < C - 1; i++) { const q = a * C + i; I.push(q, q + C, q + 1, q + 1, q + C, q + C + 1); } return { positions: pos, normals: nor, hole, thick: new Float32Array(n * C).fill(P.wall), indices: new Uint32Array(I) }; }
const disp = o => { o.traverse(x => { if (x.geometry && !x.userData.keep) x.geometry.dispose(); }); }, clear = () => { disp(G); G.clear(); };
let shown = null;
function plateObj(f) { // the metal plate, in the porcelain's coordinates (wall at -3)
  const g = plateGeo(L, f), B = f.back, p = B.plate, o = new THREE.Group(), sh = new THREE.Shape(); sh.moveTo(-g.w, p.bot); sh.lineTo(g.w, p.bot); sh.lineTo(g.w, p.top); sh.lineTo(-g.w, p.top); sh.closePath(); for (const h of g.holes) if (h.y > p.bot + 1) { const q = new THREE.Path(); if (h.k === 'c') q.absarc(h.x, h.y, h.r, 0, 7, true); else { const e = h.l / 2 - h.r; q.absarc(h.x + e, h.y, h.r, -Math.PI / 2, Math.PI / 2, false); q.absarc(h.x - e, h.y, h.r, Math.PI / 2, Math.PI * 1.5, false); } if (!/stud/.test(h.n || '')) sh.holes.push(q); }
  o.add(mesh(new THREE.ExtrudeGeometry(sh, { depth: 2, bevelEnabled: false, curveSegments: 20 }), metal, B.x, 0, -3)); if (p.tab) o.add(mesh(new THREE.BoxGeometry(44, 2, p.tabL), metal, B.x, p.bot + 1, p.tabL / 2 - 3));
  for (const s of [-1, 1]) { const c = mesh(new THREE.CylinderGeometry(3, 3, 9, 20), black, B.x + s * B.s / 2, B.stud, 3); c.rotation.x = Math.PI / 2; const h = mesh(new THREE.CylinderGeometry(7, 7, 1.6, 28), metal, B.x + s * B.s / 2, B.stud, 8); h.rotation.x = Math.PI / 2; o.add(c, h); } return o; }
function bulbObj(b) { const o = new THREE.Group(), d = b.dir; if (b.mod) { const q = mesh(new THREE.CylinderGeometry(35, 35, b.l, 48), glass); q.position.set(b.c[0], P.kind === 'wall' ? b.c[1] : b.c[1] - 14 - b.l / 2, P.kind === 'wall' ? 8 : b.c[2]); if (P.kind === 'wall') q.rotation.x = Math.PI / 2; if (P.kind === 'hang') q.position.y = b.c[1] + 12 + b.l / 2; o.add(q); }
  else { const r = b.d / 2, len = Math.abs(b.c[1] - b.top), pts = []; for (let i = 0; i <= 24; i++) { const a = Math.PI * .5 - i / 24 * Math.PI * .82; pts.push(new THREE.Vector2(Math.max(.01, r * Math.cos(a)), r * Math.sin(a))); } pts.push(new THREE.Vector2(Math.min(13, r * .9), -len)); const q = mesh(new THREE.LatheGeometry(pts, 40), glass, ...b.c); if (d < 0) q.rotation.x = Math.PI; o.add(q, mesh(new THREE.CylinderGeometry(21, 21, b.hold, 32), black, b.x, b.top - d * b.hold / 2, b.z)); } o.traverse(x => { x.castShadow = false; }); return o; }
function lampGroup(f, s, q, full = true) { const g = new THREE.Group(), gl = glowOf(s, q.bulb), ge = geo(s, gl, tints(f, s)), m = mesh(ge, body), holes = P.op !== 'none' || P.spots.some(x => x.type === 'hole'); m.customDistanceMaterial = dist; m.name = 'skin'; g.add(m); const n = holes ? 5 : 1; for (let i = 1; i <= n; i++) { const o = i === n ? inO : { value: P.wall * i / n }; const mat = i === n ? inner : hook(new THREE.MeshStandardMaterial({ color: '#f3efe6', roughness: .7, side: THREE.DoubleSide }), o); const k = mesh(ge, mat); k.castShadow = false; k.receiveShadow = false; k.frustumCulled = false; g.add(k); }
  inO.value = P.wall; if (onBody()) g.add(footRing(f)); else if (P.kind !== 'wall' ? true : P.openB) g.add(strip(f, s, 0, P.kind === 'wall' || P.openFull ? P.wall : Math.max(P.wall, (f.r[0] - P.openD / 2)))); if (P.openT) g.add(strip(f, s, s.nr - 1, P.wall));
  if (P.kind === 'hang' && !P.openT) { const r = L.CABLE[P.cable][1] / 2; const c = mesh(new THREE.CylinderGeometry(Math.max(8, r + 5), Math.max(8, r + 5), 5, 40), black, f.cx(1), f.H + 2.5, f.cz(1)); g.add(c, mesh(new THREE.CylinderGeometry(2.6, 2.6, 1600, 12), black, f.cx(1), f.H + 802, f.cz(1))); }
  if (P.kind === 'wall') { const b = backMesh(f), w = P.wall; for (const z of [0, w]) { const k = mesh(geo(b, new Float32Array(b.hole.length).fill(.3)), backM); k.position.z = z; k.castShadow = false; g.add(k); } const sh = mesh(geo({ ...b, hole: b.hole.map(() => 9) }, b.hole), shutM); sh.receiveShadow = false; g.add(sh); // stops the bulb from shining out through the gap behind the lamp
    const po = plateObj(f); po.add(bulbObj(q.bulb)); po.position.x = view === 'back' ? -(P.width / 2 + f.back.plate.w / 2 + 50) : 0; g.add(po); } else if (!onBody()) g.add(bulbObj(q.bulb)); return g; }
const standM = new THREE.MeshStandardMaterial({ color: '#f3efe6', roughness: .62 }), standT = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .7, vertexColors: true });
const APART = 145; // how far the shade is lifted in the Apart view
const rawGeo = m => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(m.positions, 3)); g.setIndex(new THREE.BufferAttribute(m.indices, 1)); return g; };
function footRing(f) { // the shade's foot with its opening, and the notches of the twist lock
  const tw = L.twisted(P), nt = tw ? L.notches(f.sec) : [], o = P.openD / 2, V = [], I = [], N = f.N; for (let i = 0; i < N; i++) { const t = f.A[i], q = Math.min(f.r[i] - 1, o + (tw ? L.lugs(t, nt, o, 1.2) : 0)), s = Math.sin(t), c = Math.cos(t), e = Math.max(q + .5, f.r[i] - P.wall * .4); for (const [r, y] of [[f.r[i], 0], [q, 0], [q, 0], [q, P.wall], [q, P.wall], [e, P.wall]]) V.push(f.cx(0) + r * s, y, f.cz(0) + r * c); }
  for (let i = 0; i < N; i++) for (const k of [0, 2, 4]) { const a = i * 6 + k, b = (i + 1) % N * 6 + k; I.push(a, a + 1, b + 1, a, b + 1, b); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(V, 3)); g.setIndex(I); g.computeVertexNormals(); return mesh(g, rimM); }
function standObj(b) { const g = new THREE.Group(), m = L.standMesh(b, 0), ge = rawGeo(m); ge.computeVertexNormals(); if (view === 'parts') { const n = b.N, own = new Int8Array(n), c = new Float32Array(m.positions.length); b.sec.forEach(([a, e], k) => { for (let i = a; i < e; i++) own[i % n] = k; }); for (let i = 0; i < c.length / 3; i++) c.set(HUE[(Math.floor(i / n) >= m.g.cut ? 7 : own[i % n]) % 8], i * 3); ge.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
  g.add(mesh(ge, view === 'parts' ? standT : standM)); const back = Math.round(b.N / 2) % b.N, j = b.rows.findIndex(y => y >= b.cabY), r = b.r[Math.max(0, j) * b.N + back], p = [[0, b.cabY, -r + 6], [0, b.cabY, -r - 6], [0, 5, -r - 26], [30, 3.2, -r - 90], [120, 3.2, -r - 125], [900, 3.2, -r - 130]].map(q => new THREE.Vector3(...q)); g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), 60, 3, 10), black)); g.position.set(b.cx, 0, b.cz); return g; }
const shutM = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }), backM = hook(new THREE.MeshStandardMaterial({ color: '#f3efe6', roughness: .65, side: THREE.DoubleSide }), { value: 0 });
let depthNow = 100;
function draw(f, s, q) { clear(); F = f; S = s; FIT = q; if (onBody()) { if (!B || B0 !== f) { B = L.stand(f); B0 = f; } } else B = B0 = null; let dz = 0, wx = 0; for (let i = 0; i < s.positions.length; i += 3) { dz = Math.max(dz, s.positions[i + 2]); wx = Math.max(wx, Math.abs(s.positions[i])); } depthNow = dz; shown = null;
  if (view === 'mold') drawMold(); else { const g = lampGroup(f, s, q); shown = g; const H = f.H; G.add(g); if (onBody()) { const y = lift(), bo = bulbObj(q.bulb); bo.position.y = y; G.add(standObj(B), bo); g.position.y = y; if (view === 'apart') { const w = L.twisted(P) ? -L.TURN : 0, c = Math.cos(w), s = Math.sin(w), x = f.cx(0), z = f.cz(0); g.rotation.y = w; g.position.set(x - x * c - z * s, y + APART + q.bulb.top, z + x * s - z * c); } } if (P.kind === 'floor') { g.position.y = P.stem; G.add(mesh(new THREE.CylinderGeometry(6, 6, P.stem, 24), black, f.cx(0), P.stem / 2, f.cz(0)), mesh(new THREE.CylinderGeometry(Math.min(P.openD / 2 - 3, 60), Math.min(P.openD / 2 - 3, 60), 4, 40), black, f.cx(0), P.stem + 2, f.cz(0)), mesh(new THREE.CylinderGeometry(150, 150, 12, 64), black, 0, 6, 0)); }
    if (P.kind === 'wall') { if (view !== 'back') G.add(mesh(new THREE.PlaneGeometry(9000, 9000), wallM, 0, 0, -3)); } else { G.add(mesh(new THREE.PlaneGeometry(9000, 9000), wallM, 0, 0, -Math.max(260, wx + 130))); const t = mesh(new THREE.PlaneGeometry(9000, 9000), tabM, 0, P.kind === 'hang' ? -H * .75 - 300 : 0); t.rotation.x = -Math.PI / 2; G.add(t); } }
  look(); frame(f, dz, wx); hud(); }
function drawMold() { if (!M || M.f !== F) M = { f: F }; if (!M.parts) { const ff = M.sf = L.build(P, { cell: exportPitch(P), print: 1 }); M.pos = L.positive(ff); M.parts = L.molds(ff, M.pos); } const k = 1 - P.shrink / 100, grp = new THREE.Group(), mk = (m, mat) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(m.positions, 3)); g.setIndex(new THREE.BufferAttribute(m.indices, 1)); const h = g.toNonIndexed(); h.computeVertexNormals(); return mesh(h, mat); }; const pm = mk(M.pos, base); grp.add(pm); const e = P.width * .75 + P.plaster; for (const p of M.parts) { const o = mk(p, plasterM); o.position.set(p.dir[0] * e, 0, p.dir[2] * e); grp.add(o); } grp.scale.setScalar(k); G.add(grp);
  if (onBody()) { if (!M.stand) { const b = L.stand(M.sf, { print: 1 }); M.stand = L.standMesh(b, 1); M.sp = L.standMolds(b, M.stand); } const g2 = new THREE.Group(); g2.add(mk(M.stand, base)); let X = 0; const sp = M.stand.positions; for (let i = 0; i < sp.length; i += 3) X = Math.max(X, Math.hypot(sp[i], sp[i + 2])); const e2 = X * 1.35 + P.plaster; for (const p of M.sp) { const o = mk(p, plasterM); o.position.set(p.dir[0] * e2, p.dir[1] * (X + P.plaster + 20), p.dir[2] * e2); g2.add(o); } g2.scale.setScalar(k); const w = (e + e2) * k + 90; g2.position.x = w / 2 + 60; grp.position.x = -w / 2 - 60; G.add(g2); } }
function look() { const night = view === 'lit', mold = view === 'mold' || view === 'parts' || view === 'back', col = new THREE.Color(WARM[P.warm][1]), on = night ? lamp : 0; U.uCol.value = col; U.uLamp.value = on * 1.5; U.uMap.value = view === 'thick' ? 1 : view === 'parts' ? 2 : 0; const rm = night ? room : 1; sc.environment && [body, inner, wallM, tabM, base, plasterM, metal, black, rimM, backM, standM, standT].forEach(m => { m.envMapIntensity = night ? rm * .4 : mold ? 1 : .85; }); hemi.intensity = night ? rm * .12 : .3; key.intensity = night ? rm * 1.3 : 1.35; bl.color = soft.color = col.clone(); bl.intensity = on * 60000; soft.intensity = on * (P.kind === 'wall' ? 52000 : 42000); soft.visible = on > 0; bl.visible = on > 0 && (P.kind !== 'wall' || P.openT || P.openB || P.op !== 'none' || P.spots.some(s => s.type === 'hole')); glass.emissiveIntensity = on * 3; glass.emissive = col.clone().lerp(new THREE.Color(1, 1, 1), .35); rimM.emissive = col; rimM.emissiveIntensity = on * .35; standM.emissive = col; standM.emissiveIntensity = on * .035;
  sc.background = new THREE.Color(night ? '#0d0b09' : mold ? '#d9d4ca' : '#c2c9c1').multiplyScalar(1); R.toneMappingExposure = night ? 1 : .82; if (FIT && F) { const y0 = lift(), c = FIT.bulb.c; bl.position.set(c[0], c[1] + y0, c[2]); soft.position.set(c[0], c[1] + y0, P.kind === 'wall' ? depthNow * .85 : c[2]); key.castShadow = view !== 'back'; key.target.position.set(0, onBody() ? (F.H + y0) / 2 : F.H / 2 + y0, 0); key.position.set(-500, 900 + (onBody() ? 100 : y0), view === 'back' ? -900 : 800); } need = 1; }
function frame(f, dz, wx) { const up = onBody(), Y = up ? lift() + (view === 'apart' ? APART + FIT.bulb.top : 0) : 0, y0 = P.kind === 'floor' && view !== 'mold' ? P.stem : 0, k = view === 'mold' ? 2.5 : view === 'back' ? 1.15 : 1.48, sz = (up && view === 'mold' ? 1.35 : 1) * Math.max(f.H + Y, (wx * 2 + (view === 'back' ? f.back.plate.w + 50 : 0)) * (cam.aspect < 1 ? 1 / cam.aspect : 1.05)); if (camReset) { const d = sz * k / 2 / Math.tan(14 * Math.PI / 180), a = view === 'back' ? 2.85 : P.kind === 'wall' ? .42 : .3, e = view === 'mold' ? .5 : P.kind === 'hang' ? -.04 : .13, c = new THREE.Vector3(view === 'back' ? -(f.back.plate.w / 2 + 25) : 0, (up && view !== 'mold' ? (f.H + Y) / 2 : f.H / 2 + y0), P.kind === 'wall' ? dz * .3 : 0); ctl.target.copy(c); cam.position.set(c.x + d * Math.sin(a) * Math.cos(e), c.y + d * Math.sin(e), c.z + d * Math.cos(a) * Math.cos(e)); camReset = false; ctl.update(); } }
let need = 1; function size() { const r = cv.parentElement.getBoundingClientRect(); if (!r.width || !r.height) return; R.setSize(r.width, r.height, false); cam.aspect = r.width / r.height; cam.updateProjectionMatrix(); need = 1; } new ResizeObserver(size).observe(cv.parentElement); ctl.addEventListener('change', () => { need = 1; });
(function loop() { requestAnimationFrame(loop); if (window.__stop) return; ctl.update(); if (need) { need = 0; R.render(sc, cam); } })();

// ---------- building ----------
let tq = 0, busy = false; const fail = e => { console.error(e); $('#msg').textContent = 'This shape could not be built. Undo the last step.'; };
function make(cell, max) { if (P.autoBulb && max) { P.bulb = bestBulb(L, P); } const f = L.build(P, { cell }), s = L.shade(f); draw(f, s, L.fit(f)); }
function draft() { if (busy) return; busy = true; requestAnimationFrame(() => { busy = false; try { M = null; if (view === 'mold') return; make(3.4); } catch (e) { fail(e); } clearTimeout(tq); tq = setTimeout(solid, 350); }); }
const exportPitch = p => ({ std: 1.3, fine: .95, ultra: .7 }[p.res] || .95) * Math.max(1, Math.sqrt(p.width*p.height)/330);
function solid() { clearTimeout(tq); $('#busy').hidden = false; tq = setTimeout(() => { try { M = null; make(exportPitch(P), true); PCOST.update(); $('#msg').textContent = ''; } catch (e) { fail(e); } $('#busy').hidden = true; }, 20); }
function setView(v) { if(v==='apart'&&!onBody())v=assembledView; const was = view; view = v; press('.modes', ''); $$('.modes button').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === v)); $('#dim').hidden = v !== 'lit';
  $('#together').setAttribute('aria-pressed',v !== 'apart');
  $('[data-mode=apart]').setAttribute('aria-pressed',v === 'apart');
  $('.stage').classList.toggle('night', v === 'lit');
  if(v==='day'||v==='lit') assembledView=v;
   if (v === 'mold' || was === 'mold' || v === 'back' || was === 'back' || v === 'apart' || was === 'apart') camReset = true; if (F && F.P.kind === P.kind && !!F.P.base === !!P.base && !!B === !!P.base) draw(F, S, FIT); legend(); } $$('[data-mode]').forEach(b => b.addEventListener('click', () => { $('#busy').hidden = false; setTimeout(() => { setView(b.dataset.mode); $('#busy').hidden = true; }, 20); }));
$('#room').addEventListener('input', e => { room = +e.target.value; look(); }); $('#power').addEventListener('input', e => { lamp = +e.target.value; look(); });
function legend() { const t = { lit: '', day: '', thick: 'Where the light gets through. Amber is the thinnest wall, blue is thicker.', parts: 'Each colour is one mold part.', mold: onBody() ? 'Left, the shade. Right, the body. The prints in the middle, the plaster parts pulled away.' : 'The print in the middle, the plaster parts pulled away.', apart: !onBody() ? '' : L.twisted(P) ? 'The shade goes straight down over the lugs, then turns an eighth of a turn and holds.' : 'The shade goes straight down into its seat.', back: 'The flat back with its opening and two keyholes. Beside it, the metal plate that stays on the wall.' }[view]; $('#legend').textContent = t; $('#legend').hidden = !t; }
const gr = g => g < 1000 ? Math.round(g / 10) * 10 + ' g' : (g / 1000).toFixed(1) + ' kg';
function hud() { const s = F.seams, n = F.sec.length + (P.kind === 'wall' ? 1 : 0), k = F.k; let A = 0; const p = S.positions, I = S.indices; for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2]; A += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2; } if (P.kind === 'wall') { const B = F.back; for (let j = 1; j < F.nB; j++) A += (F.r[j * F.N] + F.r[j * F.N + F.N - 1]) * (F.rows[j].h - F.rows[j - 1].h) * F.H; A -= 3.8 * B.a * B.b; } const g = A * P.wall * .0024; let w = 0; for (let i = 0; i < p.length; i += 3) w = Math.max(w, Math.abs(p[i])); const bs = onBody(); let bw = 0; if (bs) { bw = L.standArea(B) * P.bWall * .0024; weightB = bw; for (let i = 0; i < B.r.length; i++) w = Math.max(w, Math.abs(B.r[i] * Math.sin(B.A[i % B.N]) + B.cx)); } weight = g;
  $('#dims').innerHTML = `<b>${bs ? B.seat ? 'Resting seat' : 'Twist lock · 45°' : 'One piece'}</b><br>${Math.round(bs ? B.total : P.height)} × ${Math.round(w * 2)}${P.kind === 'wall' ? ' × ' + Math.round(depthNow + 3) : ''} mm fired<br>≈ ${gr(g)}${bs ? ' + ' + gr(bw) : ''} porcelain<br>${bs ? n + ' + ' + (B.sec.length + 1) : n} mold parts<span id="costHost"></span>`; const q = FIT, L2 = L.BULBS[P.bulb]; press('#bulbs', P.autoBulb ? 'auto' : P.bulb);
  const bad = !q.passes || q.clear < 3, tight = q.clear < 9; let t = ''; if (bad) t = `<div class="warn">${L2[0]} does not fit. ${!q.passes ? (P.kind === 'wall' ? 'The opening in the flat back is too small for it. Make the lamp taller or wider, or use a smaller bulb.' : 'It cannot pass through the opening.') : 'It would touch the porcelain. Make the lamp larger or deeper, or use a smaller bulb.'}</div>`; else if (tight) t = `<div class="warn">${L2[0]} fits, with only ${Math.floor(q.clear)} mm of air at the closest point. Try for 10 mm.</div>`; else t = `<div class="ok">${L2[0]} fits, with ${Math.floor(q.clear)} mm of air at the closest point.</div>`; if (q.over > 0 && !bad) t += `<p class="note">The bulb hangs ${Math.round(q.over)} mm below the rim, so you will see it.</p>`; $('#fitMsg').innerHTML = t;
  $('#moldMsg').innerHTML = `<div class="ok">${F.sec.length === 1 ? 'One piece in front' : F.sec.length + ' pieces around'}${P.kind === 'wall' ? ', and a flat slab behind with the pouring hole' : ''}. Check the parting lines against a trial cast.</div>` + (F.soft > .8 ? `<p class="note">Softened to release: up to ${F.soft.toFixed(1)} mm, on ${F.softPct.toFixed(1)}% of the surface. More parts would keep more of the shape.</p>` : ''); if (bs) { const j = L.standFit(F, B); let m = 0; for (let i = 0; i < B.N; i++) m += B.r[i] / B.N; let t = !j.ok ? '<div class="warn">Joint check failed. Review opening, clearance and socket size.</div>' : `<div class="ok">${B.seat ? `The shade drops ${B.dep} mm into the body and lifts straight off.` : `Lower the shade over ${j.lugs} lugs, then turn it 45°. The lugs retain ${Math.round(j.held)} mm of rim.`} Assembled height ${Math.round(B.total)} mm.</div>`; if (m / B.total < .15) t += '<div class="warn">The foot is narrow for this height, so the lamp could tip. Widen the foot or lower the body.</div>'; if (B.soft > .8) t += `<p class="note">The body was softened to release: up to ${B.soft.toFixed(1)} mm.</p>`; const valid = j.ok;
    t += '<div class="'+(valid?'note':'warn')+'">Minimum clearance ' + j.min.toFixed(2) + ' mm in the model. ' + (valid?'Gauge the joint after firing.':'Adjust the opening or the base before export.') + '</div>';
    $('#jointMsg').innerHTML = t; $('#moldMsg').innerHTML += `<div class="ok">Porcelain body: ${B.sec.length} pieces around and a cap on top${B.seat ? '' : '. The side pieces shape the collar and its lugs'}.</div>`; }
  const jointBad = bs && !L.standFit(F,B).ok;
  $('#alert').textContent = bad ? 'The bulb does not fit. See Assembly.' : jointBad ? 'Check the joint in Assembly.' : '';
  $('#alert').hidden = !bad && !jointBad; }
let weight = 0, weightB = 0;

// click on the lamp with a tool
let down = null; cv.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; }); cv.addEventListener('pointerup', e => { if (!tool || !down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5 || !shown) return; const r = cv.getBoundingClientRect(), rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), cam); const h = rc.intersectObject(shown.getObjectByName('skin'))[0]; if (!h) return; const p = shown.worldToLocal(h.point.clone()), y = cl(p.y / F.H), T = L.SPOTS[tool]; P.spots.push({ type: tool, th: Math.round(Math.atan2(p.x - F.cx(y), p.z - F.cz(y)) * 180 / Math.PI), h: +y.toFixed(3), size: T[1], mm: T[2] }); sel = P.spots.length - 1; touch(); drawSpots(); commit(); });
// tabs
$$('.tabs button').forEach(b => b.addEventListener('click', () => { $$('.tabs button').forEach(x => x.setAttribute('aria-selected', x === b)); $$('.pane').forEach(p => { p.hidden = p.id !== 'pane-' + b.dataset.tab; }); drawProf(); if (b.dataset.tab !== 'hand' && tool) { tool = null; press('#tools', ''); cv.style.cursor = ''; } $('.scroll').scrollTop = 0;
  if(b.dataset.tab==='fix' && onBody() && view!=='apart') setView('apart');
  else if(b.dataset.tab==='light') setView('lit');
  else if(['form','base','hand'].includes(b.dataset.tab) && !['day','lit'].includes(view)) setView(assembledView);
   }));

// ---------- six ideas ----------
let tR = null; $('#six').addEventListener('click', async () => { const host = $('#sixGrid'), keepP = P, kd = P.kind, vw = view, rm = room; host.innerHTML = '<div class="ph">Drawing…</div>'.repeat(6); const ideas = []; $('#six').disabled = true; $('.side').inert = $('.mast').inert = true; const cam2 = [cam.position.clone(), ctl.target.clone(), cam.aspect]; window.__stop = true;
  const W = R.domElement.width, H = R.domElement.height, pr = R.getPixelRatio(); try { for (let i = 0; i < 6; i++) { await new Promise(r => setTimeout(r, 15)); const q = { ...full('', {}), ...ideaB(kd) }; P = keep.call(null, q); P.warm = keepP.warm; P.bulb = bestBulb(L, P); view = 'lit'; room = .25; R.setPixelRatio(1); R.setSize(300, 360, false); cam.aspect = 300 / 360; cam.updateProjectionMatrix(); camReset = true; const f = L.build(P, { cell: 2.4 }); draw(f, L.shade(f), L.fit(f)); R.render(sc, cam); const img = cv.toDataURL('image/jpeg', .85); ideas.push(P); const c = document.createElement('button'); c.className = 'vcard'; c.innerHTML = `<img alt="" src="${img}"><span class="cap">${esc(P.name)}</span>`; const mine = P; c.onclick = () => { P = keep(clone(mine)); touch(); camReset = true; sync(); commit(); }; host.replaceChild(c, host.children[i]); P = keepP; } } catch (e) { fail(e); } P = keepP; view = vw; room = rm; R.setPixelRatio(pr); size(); window.__stop = false; F = null; cam.position.copy(cam2[0]); ctl.target.copy(cam2[1]); camReset = false; $('#six').disabled = false; $('.side').inert = $('.mast').inert = false; solid(); });

// ---------- cost and export ----------
PCOST.mount(() => { if (!F) return []; const f = L.build(P, { cell: 4, print: 1 }); return [{ parts: onBody() ? [{ name: 'shade', mesh: L.positive(f) }, { name: 'porcelain body', mesh: L.standMesh(L.stand(f, { print: 1 }), 1) }] : [{ name: 'lamp', mesh: L.positive(f) }] }]; });
let dl = null; (async () => { try { dl = (window.claude && window.claude.use) ? await window.claude.use('downloads') : null; } catch (e) { dl = null; } if (!dl) dl = { save: async ({ filename, data }) => { const u = URL.createObjectURL(data instanceof Blob ? data : new Blob([data])); const a = document.createElement('a'); a.href = u; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); } }; })();
const bodyText = (f, b) => `\n\nPORCELAIN BODY\n${P.bH} mm tall, wall ${P.bWall} mm, about ${(weightB / 1000).toFixed(1)} kg. Shade and body together: ${Math.round(b.total)} mm.\nMold: ${b.sec.length} side pieces and a cap. Open the cap first, straight up, then pull the sides away.\n1. Pour through the open foot, which stands on top while casting. Let it stand longer than the shade: the wall is thicker. Cut the spare off at the small step.\n2. Cut the ${L.HOLDS[P.bHold][1]} mm hole in the top along the shallow mark. ${P.bHold === 'nipple' ? 'It takes an M10 x 1 threaded tube with the E27 holder on top.' : 'The E27 holder sinks in and rests on its shade ring.'} Cut the 10 mm cable hole low at the back along its mark, and put a rubber grommet in it.\n${b.seat ? `3. The shade's foot stands in a seat ${b.dep} mm deep, with ${P.bGap} mm of play all around (fired).` : `3. Twist lock: the spare of the shade has the outline of the opening, with ${L.notches(f.sec).length} notches. Cut along it exactly and clean the edge. Lower the shade over the lugs of the body, then turn it an eighth of a turn. Nominal play ${P.bGap} mm. Entry ${L.standFit(f,b).entry.toFixed(2)} mm, neck ${L.standFit(f,b).neck.toFixed(2)} mm and axial clearance ${L.standFit(f,b).axial.toFixed(2)} mm at the modeled fired size.`}\n4. Keep the shade and base from the same export. Automatic parting and lug positions can vary with resolution. For a good fit, cast both from the same batch of slip, dry them together, and try the joint when they are bone dry.\n5. Support each part separately for the trial firing. Measure the fired joint before testing assembly. Do not force the fit.\n6. Fire one test pair before a series. If the joint is too tight or too loose, change the play and print the body again. The shade can stay.\n7. Earth every metal part that can be touched, and keep the cable from pulling on the lamp holder with a cord grip.`;
const readme = (f, c, n, bs) => { const w = P.kind === 'wall', B = f.back, b = L.BULBS[P.bulb]; return `LUCERNA DUO · ${P.name}\n${KIND[P.kind]} lamp, ${bs ? 'the shade is ' : ''}${P.height} mm tall after firing, about ${(weight / 1000).toFixed(1)} kg\n\nThe print is ${(1 / (1 - P.shrink / 100)).toFixed(3)} times larger than the fired lamp (${P.shrink}% shrinkage). STL files are in mm, Z up.\nFired wall: ${P.wall} mm. Cast wall: about ${(P.wall / (1 - P.shrink / 100)).toFixed(1)} mm.\n\nMOLD\n${n} parts. Review parting lines with your mold maker before tooling.\n${w ? 'Pour through the opening in the flat back. After casting, cut the pouring collar off flush with the back, and cut the two keyholes along the shallow marks.' : 'Pour through the bottom. After casting, cut the spare off at the small step.' + (P.marks ? ' The ridges on the spare show where the mold parts meet.' : '')}${P.openT || P.openB ? '\nCut the closed caps off at the small step.' : ''}${P.op !== 'none' || P.spots.some(s => s.type === 'hole') ? '\nThe openings are marked as shallow recesses. Cut them out when the clay is leather hard.' : ''}${P.kind === 'hang' && !P.openT ? `\nCut the raised disc off the top: it leaves the ${L.CABLE[P.cable][1]} mm hole for the cable fitting.` : ''}${bs ? bodyText(f, bs) : ''}\n\nLIGHT\n${b[0]}${/E27|E14/.test(b[0]) ? ', at most 8 W, LED only' : ''}. ${Math.floor(FIT.clear)} mm of air at the closest point.\n${w ? `\nHANGING SYSTEM (all sizes after firing)\n1. Metal plate: 2 mm steel, laser cut from wall-plate.dxf (layer CUT), folded 90 degrees forward along the layer BEND line, inside radius 2 mm. Powder coat or stainless.\n2. Two M4 x 12 press-in studs, flat on the wall side, ${B.s} mm apart. On each stud: a silicone sleeve (outside 6 mm), then a 14 mm washer and a cap nut, leaving ${(P.wall + 2.5).toFixed(1)} mm between plate and washer.\n3. The plate fixes to a wall box with screws 60 mm apart (fits Chinese 86 boxes and European round boxes), plus one screw at the top. The cable comes through the 20 mm hole; put a rubber grommet in it.\n4. ${B.plate.tab ? 'The E27 holder stands on the folded tab, through the 10.5 mm hole (M10 x 1 nipple).' : 'The LED module screws to the plate.'}\n5. Connect the earth wire to the 4.3 mm hole.\n6. Stick two silicone pads, 3 mm thick, low on the back of the porcelain. They keep the lamp 3 mm off the wall, level, and let warm air out.\n7. Hook the lamp on: large holes over the washers, then let it slide down ${L.PL.drop} mm. The left and right slots differ in width, so small firing differences do not matter. To change the bulb, lift it and take it off.\n\nCheck the fired lamp against fixing-drawing.svg (print it at 100%) before ordering plates for a series.\n` : ''}\nSAFETY\nThis is a design aid, not a certificate. Have an electrician check the first lamp. Lamps sold in Europe need CE marking, and lamps sold in China need to meet the Chinese rules (ask about CCC).\nNothing in this file has been test printed, cast or hung yet.\n`; };
$('#export').addEventListener('click', async () => { const btn = $('#export'), msg = $('#exMsg'), say = (c, t) => { msg.innerHTML = ''; const d = document.createElement('div'); d.className = c; d.textContent = t; msg.append(d); }; btn.disabled = true; $('.side').inert = $('.mast').inert = true; try { const w = P.kind === 'wall', files = {}, nm = P.name.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'lamp', tick = () => new Promise(r => setTimeout(r, 30));
    say('note', 'Building the print file…'); await tick(); const cell = exportPitch(P), f = L.build(P, { cell, print: 1 }), m = L.positive(f), c = L.check(f, m); if (c.badPct > 0) throw { message: 'the finished mesh still caught in the mold, so nothing was saved. Move a slider a little and try again.' };
    const bs = onBody() ? L.stand(f, { print: 1 }) : null, bm = bs && L.standMesh(bs, 1); if (bs && (L.standCheck(bs, bm).badPct > 0 || !L.standFit(f, bs).ok)) throw { message: 'The base or joint failed the fit or mold check. Review Assembly and Mold before exporting.' };
    files[nm + (bs ? '-shade' : '') + '-print.stl'] = L.stl(m, P.name); if (bs) files[nm + '-body-print.stl'] = L.stl(bm, P.name + ' body'); let parts = f.sec.length + (w ? 1 : 0); if ($('#x-mold').checked) { say('note', 'Building the mold parts…'); await tick(); L.molds(f, m, (q, i) => { files[`mold/${nm}-mold-${i + 1}-of-${parts}${q.name === 'back slab' ? '-back-slab' : ''}.stl`] = L.stl(q, q.name); }); if (bs) L.standMolds(bs, bm).forEach((q, i, a) => { files[`mold-body/${nm}-body-mold-${i + 1}-of-${a.length}${i === a.length - 1 ? '-cap' : ''}.stl`] = L.stl(q, q.name); }); }
    files[nm + '-settings.json'] = fflate.strToU8(JSON.stringify({ lucerna: 1, params: P }, null, 1)); files['README.txt'] = fflate.strToU8(readme(f, c, parts, bs));
    if ($('#x-pic').checked) { say('note', 'Taking pictures…'); await tick(); const v0 = view, previous = assembledView; for (const v of ['lit', 'day', ...(bs ? ['apart'] : []), 'parts', ...(w ? ['back'] : [])]) { setView(v); camReset = true; draw(F, S, FIT); R.render(sc, cam); files[`pictures/${nm}-${{ lit: 'lit', day: 'daylight', parts: 'mold-lines', back: 'back', apart: 'apart' }[v]}.png`] = fflate.strToU8(atob(cv.toDataURL('image/png').split(',')[1]), true); } camReset = true; setView(v0); assembledView = previous; }
    say('note', 'Packing…'); await tick(); const z = fflate.zipSync(files, { level: 3 }); if (!dl) { say('warn', 'Downloads are not available in this view. Open Duo in your browser to save the files.'); return; } await dl.save({ filename: nm + '.zip', data: new Blob([z], { type: 'application/zip' }) }); say('ok', `Saved ${nm}.zip, ${(z.length / 1e6).toFixed(1)} MB. Check the fired fit on a trial cast.`); } catch (e) { say('warn', e && e.code === 'declined' ? 'Download cancelled.' : 'Export stopped: ' + ((e && e.message) || e)); } finally { btn.disabled = false; $('.side').inert = $('.mast').inert = false; } });
$('#snap').addEventListener('click', async () => { R.render(sc, cam); if (!dl) { $('#snapMsg').textContent = 'Downloads are not available in this view.'; return; } try { const b = await new Promise(r => cv.toBlob(r, 'image/png')); await dl.save({ filename: (P.name.replace(/[^\w\- ]+/g, '').trim() || 'lamp') + '.png', data: b }); } catch (e) { } });

function fromSettings(o) {
  if (!o || o.kind!=='table' || !Array.isArray(o.prof) || o.prof.length!==7 || !o.prof.every(Number.isFinite)) throw new Error('Choose table lamp settings.');
  const q=full(o.name||'Table lamp',o);
  for(const [k,v] of Object.entries(inp)){
    if(!Number.isFinite(q[k])) throw new Error('Check '+k);
    q[k]=cl(q[k],+v.el.min,+v.el.max);
  }
  for(const [k,items] of [['t1',L.SKINS],['t2',L.SKINS],['pic',L.PICS],['op',L.OPEN],['secA',L.SECT],['secB',L.SECT],['bulb',L.BULBS],['cable',L.CABLE],['bHold',L.HOLDS],['warm',WARM],['bStyle',L.BASES]]){
    if(!Object.prototype.hasOwnProperty.call(items,q[k])) throw new Error('Unknown '+k);
  }
  q.openFull=false;
  if(!['twist','seat'].includes(q.bJoint))q.bJoint='twist';
  if(q.bT!=='same'&&!L.SKINS[q.bT])q.bT='smooth';
  if(q.bSec!=='same'&&!L.SECT[q.bSec])q.bSec='same';
  if(q.body&&!q.body.p) q.body=null;
  q.spots=q.spots.filter(s=>s&&L.SPOTS[s.type]);
  return q;
}
const last=get(HK+'-now',null);
if(last) try { P=fromSettings(last); picked=null; } catch(err){ console.warn(err); }
drawLib(); sync(); size(); setView('day'); commit();
window.LUX={
  drawLib, open(o) { P=fromSettings(o); touch(); sel=-1; camReset=true; sync(); setView('day'); commit(); },
  get lib(){return get(HK+'-lib',[]);}, idle:()=>$('#busy').hidden, get P(){return P;},
  set(n,g){ P=keep(full(n,LAMPS[g][n])); camReset=true; sync(); commit(); },
  setView, get F(){return F;}, R, sc, cam, render:()=>R.render(sc,cam)
};
}
}
