const hyp = (a, b, c = 0) => Math.sqrt(a * a + b * b + c * c); // quicker than Math.hypot
// ===== Formcast core: form field, mesh, mold analysis, mold pieces, STL =====
const FC = (() => {
const TAU = Math.PI * 2;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrapPi = a => { a %= TAU; if (a <= -Math.PI) a += TAU; else if (a > Math.PI) a -= TAU; return a; };
const mod = (a, m) => ((a % m) + m) % m;
function rng(seed) { let s = Math.floor(Math.abs(seed) * 9973 + 1) % 2147483646 + 1; return () => (s = s * 16807 % 2147483647) / 2147483647; }

const DEFAULTS = {
  name: 'Untitled', seed: 7,
  height: 260, width: 170, depthRatio: 0.92,          // fired size, mm
  profile: [0.66, 0.84, 0.96, 0.92, 0.8, 0.72, 0.68], // radius at 7 heights (0 = base, 6 = top), relative to width/2
  domeStart: 0.7, crown: 2.2, foot: 0.12,
  lobes: 0, lobeDepth: 0, lobeSharp: 1, twist: 0,
  irregular: 0.15, detail: 2,
  bumps: 0, bumpSize: 0.2, bumpHeight: 0.1,
  strata: 0, strataDepth: 0,
  lean: 0, leanDir: 0,
  sides: 0, facet: 0,
  push: 0, pushDir: 0, pushHeight: 0.5,
  smoothness: 0.6,
  clay: 'jade', finish: 'biscuit', shrink: 18, opening: 45, spareHeight: 30,
  moldMode: 'auto', moldParts: 3, moldMax: 7, seamMode: 'curved', seamRotation: 0,
  draft: 3, plasterWall: 30, adapt: false,
  // irregularity: two faces, height bands, asymmetry
  face: 0, faceDir: 0, faceSoft: 0.3, faceB: 'smooth', faceBAmt: 1,
  bandBase: 'asis', bandMid: 'asis', bandTop: 'asis', bandLow: 0.3, bandHigh: 0.7, bandSoft: 0.08,
  asym: 0, asymSeed: 1, asymShape: false,
  seamMarks: true, // raised guide ridges on the pour spare, one per parting line
};

// natural cubic spline through equally spaced knots on [0,1]
function spline(vals) {
  const n = vals.length - 1, h = 1 / n, a = vals.slice(), c = new Array(n + 1).fill(0);
  const l = new Array(n + 1).fill(1), mu = new Array(n + 1).fill(0), z = new Array(n + 1).fill(0);
  for (let i = 1; i < n; i++) {
    const al = 3 / h * (a[i + 1] - 2 * a[i] + a[i - 1]);
    l[i] = 4 * h - h * mu[i - 1]; mu[i] = h / l[i]; z[i] = (al - h * z[i - 1]) / l[i];
  }
  const b = [], d = [];
  for (let j = n - 1; j >= 0; j--) {
    c[j] = z[j] - mu[j] * c[j + 1];
    b[j] = (a[j + 1] - a[j]) / h - h * (c[j + 1] + 2 * c[j]) / 3;
    d[j] = (c[j + 1] - c[j]) / (3 * h);
  }
  return t => { t = clamp(t, 0, 1); const j = Math.min(n - 1, Math.floor(t / h)); const x = t - j * h; return a[j] + b[j] * x + c[j] * x * x + d[j] * x * x * x; };
}

// ---------- the form ----------
const FT = 256, FV = 160; // field resolution (theta x t)
// ---------- surface treatments (used by two faces and height bands) ----------
const NEUTRAL = { irregular: 0, detail: 2, lobes: 0, lobeDepth: 0, lobeSharp: 1, bumps: 0, bumpSize: 0.2, bumpHeight: 0.1, strata: 0, strataDepth: 0, sides: 0, facet: 0 };
const TREATMENTS = {
  asis: { label: 'Main surface' },
  smooth: { label: 'Smooth', q: {} },
  folds: { label: 'Soft folds', q: { lobes: 7, lobeDepth: 0.12, lobeSharp: 2.5 } },
  ribs: { label: 'Fine ribs', q: { lobes: 14, lobeDepth: 0.06, lobeSharp: 3 } },
  ripples: { label: 'Ripples', q: { lobes: 0, strata: 11, strataDepth: 0.045, irregular: 0.12, detail: 2 } },
  wobble: { label: 'Wobble', q: { irregular: 0.6, detail: 2 } },
  erosion: { label: 'Erosion', q: { irregular: 0.55, detail: 5, strata: 8, strataDepth: 0.04 } },
  nodules: { label: 'Nodules', q: { bumps: 12, bumpHeight: 0.22, bumpSize: 0.2 } },
  strata: { label: 'Strata', q: { strata: 7, strataDepth: 0.06 } },
  facets: { label: 'Facets', q: { sides: 6, facet: 1 } },
};
const TREAT_SALT = { smooth: 0, folds: 11, ribs: 23, ripples: 37, wobble: 41, erosion: 53, nodules: 67, strata: 79, facets: 83 };
// returns (th, t) -> surface factor (no push). Random draws: harmonics, bumps, strata phase (order kept for old designs)
function surfaceFn(p, seed) {
  const r = rng(seed);
  const harm = [];
  for (let i = 0; i < 12; i++) {
    const m = 1 + Math.floor(r() * Math.max(1, p.detail));
    harm.push({ m, nv: 0.4 + r() * (0.5 + p.detail * 0.5), p1: r() * TAU, p2: r() * TAU, tw: (r() - 0.5) * 2, amp: (0.4 + r() * 0.6) / Math.pow(m, 1.1) });
  }
  let ampSum = 0; harm.forEach(h => ampSum += h.amp);
  const bumps = [];
  for (let i = 0; i < p.bumps; i++) bumps.push({ th: r() * TAU, t: 0.15 + r() * 0.7, s: p.bumpSize * (0.6 + r() * 0.8) * 0.5, h: p.bumpHeight * (0.6 + r() * 0.8) });
  const strPh = r() * TAU;
  const sides = Math.round(p.sides);
  let polyMean = 1;
  const poly = th => { const s = TAU / sides; return Math.cos(Math.PI / sides) / Math.cos(mod(th, s) - Math.PI / sides); };
  if (sides >= 3) { let s = 0; for (let i = 0; i < 720; i++) s += poly(i / 720 * TAU); polyMean = s / 720; }
  const sharp = Math.max(0.3, p.lobeSharp);
  let gMean = 0; if (p.lobes > 0) { for (let i = 0; i < 720; i++) gMean += Math.pow((1 + Math.cos(i / 720 * TAU)) / 2, sharp); gMean /= 720; }
  const aspect = (p.width / 2) / p.height, tw = p.twist * Math.PI / 180;
  return (th, t) => {
    const tht = th - tw * t;
    let f = 1;
    if (sides >= 3 && p.facet > 0) f *= 1 + p.facet * (poly(tht) / polyMean - 1);
    if (p.lobes > 0 && p.lobeDepth > 0) f *= 1 + p.lobeDepth * 2 * (Math.pow((1 + Math.cos(p.lobes * tht)) / 2, sharp) - gMean);
    if (p.irregular > 0) { let s = 0; for (const h of harm) s += h.amp * Math.cos(h.m * tht + h.p1 + h.tw * 2 * t) * Math.cos(h.nv * Math.PI * t + h.p2); f *= 1 + p.irregular * 0.55 * s / ampSum * 2.2; }
    for (const b of bumps) { const dx = wrapPi(th - b.th) * aspect, dz = t - b.t; f *= 1 + b.h * Math.exp(-(dx * dx + dz * dz) / (2 * b.s * b.s)); }
    if (p.strata > 0 && p.strataDepth > 0) f *= 1 + p.strataDepth * Math.sin(TAU * p.strata * t + 0.9 * Math.sin(th + strPh) * p.irregular * 4);
    return f;
  };
}
// smooth low-frequency noise on the cylinder, normalised to max |n| = 1
function lowNoise(seed, kmax, vmax) {
  const r = rng(seed), H = [];
  for (let i = 0; i < 7; i++) H.push({ k: Math.floor(r() * (kmax + 1)), v: 0.3 + r() * vmax, a: 0.5 + r() * 0.5, p1: r() * TAU, p2: r() * TAU });
  const N = new Float32Array(FT * FV); let mx = 1e-9;
  for (let v = 0; v < FV; v++) { const t = v / (FV - 1); for (let u = 0; u < FT; u++) { const th = u / FT * TAU; let s = 0; for (const h of H) s += h.a * Math.cos(h.k * th + h.p1 + 0.8 * t * h.k) * Math.cos(h.v * Math.PI * t + h.p2); N[v * FT + u] = s; mx = Math.max(mx, Math.abs(s)); } }
  for (let i = 0; i < N.length; i++) N[i] /= mx;
  return N;
}
function irregularOn(p) { return (p.face > 0) || (p.asym > 0) || ['bandBase', 'bandMid', 'bandTop'].some(k => p[k] && p[k] !== 'asis'); }
function buildField(p) {
  const main = surfaceFn(p, p.seed);
  const pdir = p.pushDir * Math.PI / 180;
  const pushF = (th, t) => { const c = Math.max(0, Math.cos(th - pdir)); return 1 + p.push * c * c * Math.exp(-((t - p.pushHeight) ** 2) / 0.06); };
  const L = new Float32Array(FT * FV);
  if (!irregularOn(p)) { // original path, bit-identical with earlier versions
    for (let v = 0; v < FV; v++) { const t = v / (FV - 1); for (let u = 0; u < FT; u++) { const th = u / FT * TAU; let f = main(th, t); if (p.push) f *= pushF(th, t); L[v * FT + u] = Math.log(Math.max(0.05, f)); } }
  } else {
    const fnCache = {};
    const treat = name => {
      if (!name || name === 'asis' || !TREATMENTS[name]) return main;
      if (!fnCache[name]) { const q = Object.assign({}, p, NEUTRAL, TREATMENTS[name].q); fnCache[name] = name === 'smooth' ? () => 1 : surfaceFn(q, p.seed * 131 + TREAT_SALT[name] + 5); }
      return fnCache[name];
    };
    const lnOf = (fn, th, t) => Math.log(Math.max(0.05, fn(th, t)));
    const bands = [treat(p.bandBase), treat(p.bandMid), treat(p.bandTop)];
    const bandsOn = bands.some(b => b !== main);
    const lo = Math.min(p.bandLow, p.bandHigh - 0.05), hi = Math.max(p.bandHigh, lo + 0.05), bs = 0.035 + Math.max(0, p.bandSoft); // a minimum blend keeps band borders smooth
    const faceB = treat(p.faceB), fdir = p.faceDir * Math.PI / 180, fs = Math.max(0.02, p.faceSoft), famt = p.faceBAmt == null ? 1 : p.faceBAmt;
    const asym = p.asym || 0, AN = asym > 0 ? lowNoise(p.asymSeed * 977 + 3, 3, 1.4) : null;
    const SN = asym > 0 && p.asymShape ? lowNoise(p.asymSeed * 563 + 29, 2, 0.8) : null;
    for (let v = 0; v < FV; v++) {
      const t = v / (FV - 1);
      const wB = 1 - sstep(lo - bs, lo + bs, t), wT = sstep(hi - bs, hi + bs, t), wM = Math.max(0, 1 - wB - wT);
      for (let u = 0; u < FT; u++) {
        const th = u / FT * TAU, i = v * FT + u;
        let ln;
        if (bandsOn) { ln = 0; if (wB > 1e-4) ln += wB * lnOf(bands[0], th, t); if (wM > 1e-4) ln += wM * lnOf(bands[1], th, t); if (wT > 1e-4) ln += wT * lnOf(bands[2], th, t); }
        else ln = lnOf(main, th, t);
        if (p.face > 0) {
          let c = Math.cos(th - fdir);
          if (AN) c += 0.25 * asym * AN[i]; // asymmetry also makes the border between faces wander
          const w = p.face / (1 + Math.exp(-c / (0.07 + fs * 0.5))); // minimum width keeps even a 'sharp' border free of creases
          ln = (1 - w) * ln + w * famt * lnOf(faceB, th, t);
        }
        if (AN) ln *= clamp(1 + asym * 1.8 * AN[i], 0, 1 + 0.7 * asym);
        if (SN) ln += asym * 0.14 * SN[i];
        if (p.push) ln += Math.log(Math.max(0.05, pushF(th, t)));
        L[i] = Math.max(Math.log(0.05), ln);
      }
    }
  }
  const sTh = p.smoothness * 0.06 / (TAU / FT), sT = p.smoothness * 0.035 * (FV - 1);
  blur2(L, FT, FV, sTh, sT, true);
  return L;
}
function kernel(s) { const r = Math.ceil(s * 3), k = []; let sum = 0; for (let i = -r; i <= r; i++) { const w = Math.exp(-i * i / (2 * s * s)); k.push(w); sum += w; } return { r, k: k.map(w => w / sum) }; }
function blur2(A, W, H, sx, sy, wrapX) {
  const tmp = new Float32Array(A.length);
  if (sx > 0.3) { const { r, k } = kernel(sx); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0; for (let i = -r; i <= r; i++) { const xx = wrapX ? mod(x + i, W) : clamp(x + i, 0, W - 1); s += k[i + r] * A[y * W + xx]; } tmp[y * W + x] = s; } A.set(tmp); }
  if (sy > 0.3) { const { r, k } = kernel(sy); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0; for (let i = -r; i <= r; i++) s += k[i + r] * A[clamp(y + i, 0, H - 1) * W + x]; tmp[y * W + x] = s; } A.set(tmp); }
}
// Catmull-Rom bicubic sample of the field
function cr(p0, p1, p2, p3, x) { return p1 + 0.5 * x * (p2 - p0 + x * (2 * p0 - 5 * p1 + 4 * p2 - p3 + x * (3 * (p1 - p2) + p3 - p0))); }
function sampleField(L, th, t) {
  const fu = mod(th / TAU * FT, FT), fv = clamp(t, 0, 1) * (FV - 1);
  const u = Math.floor(fu), v = Math.floor(fv), x = fu - u, y = fv - v, rows = [];
  for (let j = -1; j <= 2; j++) {
    const vv = clamp(v + j, 0, FV - 1) * FT;
    rows.push(cr(L[vv + mod(u - 1, FT)], L[vv + u], L[vv + mod(u + 1, FT)], L[vv + mod(u + 2, FT)], x));
  }
  return cr(rows[0], rows[1], rows[2], rows[3], y);
}

// base silhouette (no surface deformations), widest point = 1
function makeProfile(p) {
  const sp = spline(p.profile);
  const q = Math.max(1.3, p.crown), tD = clamp(p.domeStart, 0.05, 0.97);
  const dome = t => { const u = Math.max(0, (t - tD) / (1 - tD)); return Math.pow(Math.max(0, 1 - u * u * u), 1 / q); };
  const footF = t => 1 - p.foot * (1 - sstep(0, 0.14, t));
  const prof = t => Math.max(0.02, sp(t)) * dome(t) * footF(t);
  let mx = 0; for (let i = 0; i <= 400; i++) mx = Math.max(mx, prof(i / 400));
  return t => prof(t) / mx;
}
// Builds the positive form in PRINT millimetres (fired size / (1 - shrink)).
function buildForm(p, NC = 160, NR = 170) {
  const k = 1 / (1 - p.shrink / 100);
  const H = p.height * k, Wh = p.width / 2 * k;
  const prof = makeProfile(p);
  const rad = t => prof(t) * Wh;
  const lean = p.lean * H * 0.25, ld = p.leanDir * Math.PI / 180;
  const ctr = t => [lean * t * t * Math.cos(ld), lean * t * t * Math.sin(ld)];
  // rows spaced by meridian arc length
  const M = 2000, cum = new Float64Array(M + 1); let prev = [rad(0), 0];
  for (let i = 1; i <= M; i++) { const t = i / M, pt = [rad(t), t * H]; cum[i] = cum[i - 1] + Math.hypot(pt[0] - prev[0], pt[1] - prev[1]); prev = pt; }
  const ts = new Float64Array(NR); let ii = 0;
  for (let j = 0; j < NR; j++) {
    const target = cum[M] * j / NR;
    while (ii < M && cum[ii + 1] < target) ii++;
    const f = (target - cum[ii]) / Math.max(1e-9, cum[ii + 1] - cum[ii]);
    ts[j] = (ii + f) / M;
  }
  const field = buildField(p);
  const rho = new Float64Array(NR * NC), phi = new Float64Array(NR * NC), cx = new Float64Array(NR), cy = new Float64Array(NR), z = new Float64Array(NR);
  for (let j = 0; j < NR; j++) {
    const t = ts[j], rb = rad(t), c = ctr(t); cx[j] = c[0]; cy[j] = c[1]; z[j] = t * H;
    let last = -Infinity;
    for (let i = 0; i < NC; i++) {
      const th = i / NC * TAU, R = rb * Math.exp(sampleField(field, th, t));
      const x = R * Math.cos(th), y = R * Math.sin(th) * p.depthRatio;
      let a = Math.atan2(y, x); if (i === 0) a = wrapPi(a); else { while (a < last) a += TAU; }
      last = a; phi[j * NC + i] = a; rho[j * NC + i] = Math.hypot(x, y);
    }
  }
  const top = ctr(1);
  const form = { p, NC, NR, H, k, ts, rho, phi, cx, cy, z, pole: [top[0], top[1], H], Wh };
  // pour spare (reserve) = the bottom opening; becomes the E27/fitting hole after firing
  let minR = Infinity; for (let i = 0; i < NC; i++) minR = Math.min(minR, rho[i]);
  const want = p.opening / 2 * k;
  form.spareR = Math.min(want, minR * 0.92); form.spareClamped = want > minR * 0.92;
  form.spareH = Math.max(8, p.spareHeight);
  form.baseMinR = minR;
  return form;
}

// ---------- mold analysis ----------
// For every ring vertex: outward horizontal normal angle, horizontal fraction of the 3D normal, and area weight.
function surfaceInfo(f) {
  const { NC, NR, rho, phi, cx, cy, z } = f;
  const al = new Float64Array(NR * NC), hz = new Float64Array(NR * NC), w = new Float64Array(NR * NC);
  const X = (j, i) => cx[j] + rho[j * NC + i] * Math.cos(phi[j * NC + i]), Y = (j, i) => cy[j] + rho[j * NC + i] * Math.sin(phi[j * NC + i]);
  for (let j = 0; j < NR; j++) for (let i = 0; i < NC; i++) {
    const a = (i + NC - 1) % NC, b = (i + 1) % NC;
    const tx = X(j, b) - X(j, a), ty = Y(j, b) - Y(j, a);
    al[j * NC + i] = Math.atan2(-tx, ty); // outward normal of a CCW ring
    const ja = Math.max(0, j - 1), jb = Math.min(NR - 1, j + 1);
    const zb = jb === j && j === NR - 1 ? f.H : z[jb], rb = jb === j && j === NR - 1 ? 0 : rho[jb * NC + i];
    const dz = zb - z[ja], dr = rb - rho[ja * NC + i];
    hz[j * NC + i] = Math.abs(dz) / Math.hypot(dz, dr);
    w[j * NC + i] = Math.hypot(tx, ty) / 2 * Math.hypot(dz, dr) / Math.max(1, jb - ja);
  }
  return { al, hz, w };
}
function partOf(a, sig) { // sig: ascending seam angles (unwrapped from sig[0])
  const r = mod(a - sig[0], TAU) + sig[0];
  for (let k = sig.length - 1; k >= 0; k--) if (r >= sig[k]) return k;
  return sig.length - 1;
}
const LOCK_EPS = -0.02;
function lockCost(f, S, N, phi0, step) {
  const { NC, NR, phi } = f; let lock = 0, tot = 0; const sl = TAU / N;
  for (let j = 0; j < NR; j += step) for (let i = 0; i < NC; i += Math.max(1, step >> 1)) {
    const id = j * NC + i, kk = Math.floor(mod(phi[id] - phi0, TAU) / sl);
    const c = Math.cos(S.al[id] - (phi0 + (kk + 0.5) * sl));
    tot += S.w[id]; if (c < LOCK_EPS) lock += S.w[id];
  }
  return lock / tot * 100;
}
function planSeams(f, S) {
  const p = f.p, table = [];
  const nMin = 2, nMax = clamp(Math.round(p.moldMax), 2, 8);
  const evalN = N => {
    if (p.moldMode === 'fixed' && !p._optimizeRotation) return { N, phi0: p.seamRotation * Math.PI / 180, lock: lockCost(f, S, N, p.seamRotation * Math.PI / 180, 2) };
    let best = { lock: Infinity };
    const sl = TAU / N;
    for (let a = 0; a < sl; a += Math.PI / 90) { const l = lockCost(f, S, N, a, 4); if (l < best.lock - 1e-9) best = { N, phi0: a, lock: l }; }
    // refine
    let b2 = best; for (let a = best.phi0 - Math.PI / 90; a <= best.phi0 + Math.PI / 90; a += Math.PI / 720) { const l = lockCost(f, S, N, a, 2); if (l < b2.lock - 1e-9 || b2 === best) b2 = { N, phi0: a, lock: l }; }
    return b2;
  };
  for (let N = nMin; N <= nMax; N++) table.push(evalN(N));
  let pick;
  if (p.moldMode === 'fixed') pick = table.find(t => t.N === clamp(Math.round(p.moldParts), 2, 8)) || evalN(Math.round(p.moldParts));
  else { const mn = Math.min(...table.map(t => t.lock)); pick = table.find(t => t.lock <= Math.max(0.05, mn + 0.05)); }
  return { table, N: pick.N, phi0: pick.phi0 };
}
// seams per row; curved mode slides each seam along the silhouette to minimise locked area
function seamRows(f, S, N, phi0, curved) {
  const { NC, NR, phi } = f, sl = TAU / N;
  const psi = []; for (let k = 0; k < N; k++) psi.push(phi0 + (k + 0.5) * sl);
  const sig = []; for (let j = 0; j < NR; j++) { const r = []; for (let k = 0; k < N; k++) r.push(phi0 + k * sl); sig.push(r); }
  if (curved) {
    const win = Math.min(sl * 0.3, 25 * Math.PI / 180);
    for (let k = 0; k < N; k++) {
      const A = psi[(k + N - 1) % N] , B = psi[k], s0 = phi0 + k * sl; // left part pull A, right part pull B
      const raw = new Float64Array(NR);
      for (let j = 0; j < NR; j++) {
        const pts = [];
        for (let i = 0; i < NC; i++) { const id = j * NC + i, d = wrapPi(phi[id] - s0); if (Math.abs(d) <= win) pts.push([d, id]); }
        pts.sort((x, y) => x[0] - y[0]);
        const cost = (id, pull) => { const c = Math.cos(S.al[id] - pull); return (c < LOCK_EPS ? 1 : c < 0.05 ? 0.1 : 0) * S.w[id]; };
        let right = 0; for (const [, id] of pts) right += cost(id, B);
        let best = right, bestD = -win, left = 0;
        for (let q = 0; q < pts.length; q++) {
          left += cost(pts[q][1], A); right -= cost(pts[q][1], B);
          const d = q + 1 < pts.length ? (pts[q][0] + pts[q + 1][0]) / 2 : win, c = left + right;
          if (c < best - 1e-12 || (Math.abs(c - best) < 1e-12 && Math.abs(d) < Math.abs(bestD))) { best = c; bestD = d; }
        }
        raw[j] = bestD;
      }
      // smooth the seam path vertically so it can be followed with a clay bed
      const sm = Float32Array.from(raw); blur2(sm, 1, NR, 0, Math.max(1.5, NR * 0.025), false);
      for (let j = 0; j < NR; j++) sig[j][k] = s0 + clamp(sm[j], -win, win);
    }
  }
  return { N, phi0, psi, sig };
}
function classify(f, S, seams) {
  const { NC, NR, phi } = f, sd = Math.sin(f.p.draft * Math.PI / 180);
  const state = new Uint8Array(NR * NC), part = new Uint8Array(NR * NC);
  for (let j = 0; j < NR; j++) for (let i = 0; i < NC; i++) part[j * NC + i] = partOf(phi[j * NC + i], seams.sig[j]);
  let lock = 0, low = 0, tot = 0;
  for (let j = 0; j < NR; j++) for (let i = 0; i < NC; i++) {
    const id = j * NC + i, k = part[id];
    const c = Math.cos(S.al[id] - seams.psi[k]);
    // vertices sitting on the parting line itself belong to both halves: not an undercut
    const onSeam = part[j * NC + (i + 1) % NC] !== k || part[j * NC + (i + NC - 1) % NC] !== k;
    tot += S.w[id];
    if (c < LOCK_EPS && !(onSeam && c > -0.12)) { state[id] = 2; lock += S.w[id]; }
    else if (c * S.hz[id] < sd && c < 0.6) { state[id] = 1; low += S.w[id]; }
  }
  return { state, part, lockPct: lock / tot * 100, lowPct: low / tot * 100 };
}
// Adds material only where needed so every point can release toward its part's pull direction.
function adaptForm(f, seams) {
  const { NC, NR, phi, rho } = f, Lg = new Float64Array(NR * NC);
  for (let i = 0; i < Lg.length; i++) Lg[i] = Math.log(rho[i]);
  const g = 0.5 * Math.PI / 180;
  const fill = L => {
    for (let j = 0; j < NR; j++) for (let k = 0; k < seams.N; k++) {
      const a = seams.sig[j][k], b = seams.sig[j][(k + 1) % seams.N] + (k + 1 === seams.N ? TAU : 0), ps = seams.psi[k];
      const pts = [];
      for (let i = 0; i < NC; i++) { const id = j * NC + i, r = mod(phi[id] - a, TAU) + a; if (r >= a && r < b) pts.push([wrapPi(r - ps), id]); }
      pts.sort((x, y) => x[0] - y[0]);
      if (!pts.length) continue;
      let i0 = 0; for (let q = 1; q < pts.length; q++) if (Math.abs(pts[q][0]) < Math.abs(pts[i0][0])) i0 = q;
      const ls = d => Math.log(Math.max(1e-6, Math.sin(Math.abs(d) + g)));
      for (let q = i0 + 1; q < pts.length; q++) { const lim = L[pts[q - 1][1]] + ls(pts[q - 1][0]) - ls(pts[q][0]); if (L[pts[q][1]] < lim) L[pts[q][1]] = lim; }
      for (let q = i0 - 1; q >= 0; q--) { const lim = L[pts[q + 1][1]] + ls(pts[q + 1][0]) - ls(pts[q][0]); if (L[pts[q][1]] < lim) L[pts[q][1]] = lim; }
    }
  };
  const L1 = Float64Array.from(Lg); fill(L1);
  const D = new Float32Array(L1.length); for (let i = 0; i < D.length; i++) D[i] = L1[i] - Lg[i];
  // dilate then blur, so the added material is smooth and continuous across the parting lines
  const rx = Math.max(3, Math.round(NC / 40)), ry = Math.max(2, Math.round(NR / 60)), T = new Float32Array(D.length);
  for (let j = 0; j < NR; j++) for (let i = 0; i < NC; i++) { let m = 0; for (let q = -rx; q <= rx; q++) m = Math.max(m, D[j * NC + mod(i + q, NC)]); T[j * NC + i] = m; }
  for (let j = 0; j < NR; j++) for (let i = 0; i < NC; i++) { let m = 0; for (let q = -ry; q <= ry; q++) m = Math.max(m, T[clamp(j + q, 0, NR - 1) * NC + i]); D[j * NC + i] = m; }
  blur2(D, NC, NR, rx * 0.6, ry * 0.6, true);
  const L2 = new Float64Array(Lg.length); for (let i = 0; i < D.length; i++) L2[i] = Math.max(Lg[i] + D[i], Lg[i]);
  fill(L2);
  let added = 0; for (let i = 0; i < L2.length; i++) { const r = Math.exp(L2[i]); added = Math.max(added, r - rho[i]); rho[i] = r; }
  return added;
}

function analyze(f) {
  let S = surfaceInfo(f);
  const plan = planSeams(f, S);
  let seams = seamRows(f, S, plan.N, plan.phi0, f.p.seamMode === 'curved');
  let cls = classify(f, S, seams), before = cls.lockPct, added = 0;
  if (f.p.adapt && cls.lockPct > 0) {
    added = adaptForm(f, seams); S = surfaceInfo(f);
    seams = seamRows(f, S, plan.N, plan.phi0, f.p.seamMode === 'curved');
    cls = classify(f, S, seams);
  }
  f.marks = f.p.seamMarks === false ? null : seams.sig[0].slice();
  return { table: plan.table, seams, ...cls, before, added, S };
}

// ---------- meshes ----------
function formMesh(f) {
  const { NC, NR, rho, phi, cx, cy, z } = f, P = [], I = [];
  const add = (x, y, zz) => { P.push(x, y, zz); return P.length / 3 - 1; };
  // pour spare: bottom centre, bottom ring, top ring
  const c0 = [cx[0], cy[0]], S = f.spareH;
  const bc = add(c0[0], c0[1], -S);
  const ringA = [], ringB = [];
  const sa = spareAngles(f);
  for (let i = 0; i < NC; i++) { const a = sa[i], r = spareRad(f, a); ringA.push(add(c0[0] + r * Math.cos(a), c0[1] + r * Math.sin(a), -S)); }
  for (let i = 0; i < NC; i++) { const a = sa[i], r = spareRad(f, a); ringB.push(add(c0[0] + r * Math.cos(a), c0[1] + r * Math.sin(a), 0)); }
  const vStart = P.length / 3;
  for (let j = 0; j < NR; j++) for (let i = 0; i < NC; i++) { const id = j * NC + i; add(cx[j] + rho[id] * Math.cos(phi[id]), cy[j] + rho[id] * Math.sin(phi[id]), z[j]); }
  const pole = add(...f.pole);
  const quad = (a, b, c, d) => { I.push(a, b, c, a, c, d); };
  for (let i = 0; i < NC; i++) { const n = (i + 1) % NC; I.push(bc, ringA[n], ringA[i]); }
  for (let i = 0; i < NC; i++) { const n = (i + 1) % NC; quad(ringA[i], ringA[n], ringB[n], ringB[i]); }
  for (let i = 0; i < NC; i++) { const n = (i + 1) % NC; quad(ringB[i], ringB[n], vStart + n, vStart + i); } // flat base annulus (faces down)
  for (let j = 0; j < NR - 1; j++) for (let i = 0; i < NC; i++) { const n = (i + 1) % NC, a = vStart + j * NC; quad(a + i, a + n, a + NC + n, a + NC + i); }
  const lt = vStart + (NR - 1) * NC;
  for (let i = 0; i < NC; i++) I.push(lt + i, lt + (i + 1) % NC, pole);
  return { positions: new Float32Array(P), indices: new Uint32Array(I), vStart };
}
// radius of the pour spare at angle a: a cylinder, plus a small raised ridge on every parting line.
// The ridge tip sits exactly on the seam and each flank leans toward its own mold part, so it adds draft, never an undercut.
// It lives only on the spare, which is cut off the cast, so the sculpture's surface is untouched.
function markGeom(f) {
  const h = Math.max(0, Math.min(1.6, (f.baseMinR - f.spareR) * 0.6)), hw = 2.2;
  return { h, half: hw / Math.max(1, f.spareR) };
}
function spareRad(f, a) {
  if (!f.marks || !f.marks.length) return f.spareR;
  const g = markGeom(f); let best = Infinity;
  for (const s of f.marks) best = Math.min(best, Math.abs(wrapPi(a - s)));
  return f.spareR + g.h * Math.max(0, 1 - best / g.half);
}
// angles for the spare rings: the form's own angles, with the nearest one moved exactly onto each seam so the ridge tip is sharp
function spareAngles(f) {
  const { NC, phi } = f, out = Array.from(phi.subarray(0, NC));
  if (f.marks) for (const s of f.marks) {
    let bi = 0, bd = Infinity; for (let i = 0; i < NC; i++) { const d = Math.abs(wrapPi(out[i] - s)); if (d < bd) { bd = d; bi = i; } }
    out[bi] = out[bi] + wrapPi(s - out[bi]);
  }
  return out;
}
function ringRho(f, j, a) { // interpolate polar radius of row j at angle a
  const { NC, phi, rho } = f, o = j * NC, p0 = phi[o];
  const r = mod(a - p0, TAU) + p0;
  let lo = 0, hi = NC; // find last i with phi<=r
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (phi[o + m] <= r) lo = m; else hi = m; }
  const a0 = phi[o + lo], a1 = lo + 1 < NC ? phi[o + lo + 1] : p0 + TAU, r1 = lo + 1 < NC ? rho[o + lo + 1] : rho[o];
  return rho[o + lo] + (r1 - rho[o + lo]) * (r - a0) / Math.max(1e-9, a1 - a0);
}
function moldInfo(f, an) {
  const wall = f.p.plasterWall;
  let R = 0; for (let j = 0; j < f.NR; j++) for (let i = 0; i < f.NC; i++) R = Math.max(R, Math.hypot(f.cx[j], f.cy[j]) + f.rho[j * f.NC + i]);
  const Rc = R + wall, Hm = f.H + wall + f.spareH;
  return { Rc, Hm, zBot: -f.spareH, zTop: f.H + wall };
}
// Plaster mold pieces: each is a closed solid between the form and the cottle cylinder, bounded by the seam surfaces.
function moldPieces(f, an, A = 48, rowStep = 1) {
  const { Rc, zBot, zTop } = moldInfo(f, an), N = an.seams.N, out = [];
  const rows = []; // {z, c:[x,y], rhoAt(a), sig:[...]}
  const sig0 = an.seams.sig[0], sigN = an.seams.sig[f.NR - 1];
  rows.push({ z: zBot, c: [f.cx[0], f.cy[0]], r: a => spareRad(f, a), sig: sig0 });
  rows.push({ z: 0, c: [f.cx[0], f.cy[0]], r: a => spareRad(f, a), sig: sig0 });
  for (let j = 0; j < f.NR; j += rowStep) rows.push({ z: f.z[j], c: [f.cx[j], f.cy[j]], r: a => ringRho(f, j, a), sig: an.seams.sig[j] });
  if ((f.NR - 1) % rowStep) rows.push({ z: f.z[f.NR - 1], c: [f.cx[f.NR - 1], f.cy[f.NR - 1]], r: a => ringRho(f, f.NR - 1, a), sig: sigN });
  rows.push({ z: f.H, c: [f.pole[0], f.pole[1]], r: () => 0.05, sig: sigN });
  rows.push({ z: zTop, c: [f.pole[0], f.pole[1]], r: () => 0.05, sig: sigN });
  for (let k = 0; k < N; k++) {
    const P = [], I = [], L = 2 * (A + 1);
    for (const row of rows) {
      const a0 = row.sig[k], a1 = row.sig[(k + 1) % N] + (k + 1 === N ? TAU : 0);
      const inner = [], outer = [];
      for (let s = 0; s <= A; s++) {
        const a = a0 + (a1 - a0) * s / A, ca = Math.cos(a), sa = Math.sin(a), ri = Math.max(0.05, row.r(a));
        inner.push([row.c[0] + ri * ca, row.c[1] + ri * sa]);
        const ce = row.c[0] * ca + row.c[1] * sa, lam = -ce + Math.sqrt(ce * ce - (row.c[0] ** 2 + row.c[1] ** 2) + Rc * Rc);
        outer.push([row.c[0] + lam * ca, row.c[1] + lam * sa]);
      }
      // loop: inner 0..A then outer A..0  (CW seen from above, so the solid is on the left)
      for (let s = 0; s <= A; s++) P.push(inner[s][0], inner[s][1], row.z);
      for (let s = A; s >= 0; s--) P.push(outer[s][0], outer[s][1], row.z);
    }
    for (let r = 0; r < rows.length - 1; r++) for (let q = 0; q < L; q++) {
      const n = (q + 1) % L, a = r * L + q, b = r * L + n, c = (r + 1) * L + n, d = (r + 1) * L + q;
      I.push(a, c, b, a, d, c);
    }
    const capTri = (base, flip) => { for (let s = 0; s < A; s++) { const i0 = base + s, i1 = base + s + 1, o0 = base + L - 1 - s, o1 = base + L - 2 - s; if (flip) I.push(i0, i1, o1, i0, o1, o0); else I.push(i0, o1, i1, i0, o0, o1); } };
    capTri(0, true); capTri((rows.length - 1) * L, false);
    out.push({ positions: new Float32Array(P), indices: new Uint32Array(I), pull: an.seams.psi[k] });
  }
  return out;
}
function seamLines(f, an) { // polylines of the parting lines on the form surface
  const lines = [];
  for (let k = 0; k < an.seams.N; k++) {
    const pts = [];
    const s0 = an.seams.sig[0][k], r0 = spareRad(f, s0);
    pts.push([f.cx[0] + r0 * Math.cos(s0), f.cy[0] + r0 * Math.sin(s0), -f.spareH]);
    pts.push([f.cx[0] + r0 * Math.cos(s0), f.cy[0] + r0 * Math.sin(s0), 0]);
    for (let j = 0; j < f.NR; j++) { const a = an.seams.sig[j][k], r = ringRho(f, j, a); pts.push([f.cx[j] + r * Math.cos(a), f.cy[j] + r * Math.sin(a), f.z[j]]); }
    pts.push(f.pole); lines.push(pts);
  }
  return lines;
}
function volume(m) { const P = m.positions, I = m.indices; let v = 0; for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3; v += (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6; } return v; }
function stl(m, name = 'formcast') {
  const P = m.positions, I = m.indices, nt = I.length / 3, buf = new ArrayBuffer(84 + nt * 50), dv = new DataView(buf);
  const hdr = ('formcast ' + name).slice(0, 79); for (let i = 0; i < hdr.length; i++) dv.setUint8(i, hdr.charCodeAt(i) & 127);
  dv.setUint32(80, nt, true); let o = 84;
  for (let t = 0; t < nt; t++) {
    const a = I[3 * t] * 3, b = I[3 * t + 1] * 3, c = I[3 * t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1;
    dv.setFloat32(o, nx / l, true); dv.setFloat32(o + 4, ny / l, true); dv.setFloat32(o + 8, nz / l, true); o += 12;
    for (const q of [a, b, c]) { dv.setFloat32(o, P[q], true); dv.setFloat32(o + 4, P[q + 1], true); dv.setFloat32(o + 8, P[q + 2], true); o += 12; }
    o += 2;
  }
  return new Uint8Array(buf);
}
function checkClosed(m) { // every edge used exactly once in each direction
  const I = m.indices, E = new Map(); let bad = 0;
  for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const a = I[t + e], b = I[t + (e + 1) % 3], key = a + ',' + b; E.set(key, (E.get(key) || 0) + 1); }
  for (const [key, n] of E) { const [a, b] = key.split(','); if (n !== 1 || E.get(b + ',' + a) !== 1) bad++; }
  return bad;
}
// ---------- variations: deterministic from (parent, series, index, strength, what varies) ----------
const STRENGTH = { subtle: 0.35, medium: 0.7, bold: 1.2 };
function vary(parent, opt) {
  const a = STRENGTH[opt.strength] || 0.7, vs = opt.vary || {};
  const r = rng(opt.series * 1013 + opt.index * 7919 + 17), j = x => (r() * 2 - 1) * x;
  const p = JSON.parse(JSON.stringify(parent));
  // draw every random number in a fixed order so locking one group never changes another
  const prof = parent.profile.map(() => j(0.12 * a)), dome = j(0.08 * a), crown = j(0.6 * a), foot = j(0.05 * a);
  const surf = { seed: 1 + Math.floor(r() * 98), irr: j(0.12 * a), lob: Math.round(j(2.2 * a)), lobD: j(0.05 * a), lobS: j(0.8 * a), bmp: Math.round(j(3 * a)), bmpH: j(0.05 * a), str: Math.round(j(1.5 * a)), strD: j(0.012 * a), addLobes: r() < 0.25 * a, addBumps: r() < 0.2 * a };
  const tw = j(60 * a), ln = j(0.12 * a), lnd = j(90 * a), sz = j(0.15 * a), wd = j(0.12 * a);
  if (vs.silhouette) {
    // neighbouring knots move together so the silhouette stays calm
    const sm = prof.map((v, i) => (prof[Math.max(0, i - 1)] + 2 * v + prof[Math.min(prof.length - 1, i + 1)]) / 4);
    p.profile = parent.profile.map((v, i) => clamp(v + sm[i], 0.3, 1.15));
    p.domeStart = clamp(parent.domeStart + dome, 0.2, 0.95); p.crown = clamp(parent.crown + crown, 1.3, 6); p.foot = clamp(parent.foot + foot, 0, 0.5);
  }
  if (vs.surface) {
    p.seed = surf.seed; p.irregular = clamp(parent.irregular + surf.irr, 0, 0.8);
    if (parent.lobes > 0) { p.lobes = clamp(parent.lobes + surf.lob, 1, 24); p.lobeDepth = clamp(parent.lobeDepth + surf.lobD, 0.01, 0.3); p.lobeSharp = clamp(parent.lobeSharp + surf.lobS, 0.5, 6); }
    else if (surf.addLobes) { p.lobes = 3 + Math.abs(surf.lob) * 2; p.lobeDepth = 0.04 + Math.abs(surf.lobD); }
    if (parent.bumps > 0) { p.bumps = clamp(parent.bumps + surf.bmp, 1, 24); p.bumpHeight = clamp(parent.bumpHeight + surf.bmpH, 0.03, 0.4); }
    else if (surf.addBumps) { p.bumps = 2 + Math.abs(surf.bmp); p.bumpHeight = 0.08 + Math.abs(surf.bmpH); }
    if (parent.strata > 0) { p.strata = clamp(parent.strata + surf.str, 1, 12); p.strataDepth = clamp(parent.strataDepth + surf.strD, 0.005, 0.1); }
  }
  // irregularity draws come last so series codes made before this feature rebuild the same forms
  const irr = { aseed: 1 + Math.floor(r() * 997), fdir: j(70 * a), fsoft: j(0.12 * a), famt: j(0.25 * a), blo: j(0.06 * a), bhi: j(0.06 * a), asym: j(0.12 * a) };
  if (vs.surface && irregularOn(parent)) {
    if (parent.asym > 0) { p.asymSeed = irr.aseed; p.asym = clamp(parent.asym + irr.asym, 0.05, 1); }
    if (parent.face > 0) { p.faceDir = Math.round(mod(parent.faceDir + irr.fdir, 360)); p.faceSoft = clamp(parent.faceSoft + irr.fsoft, 0.05, 1); p.faceBAmt = clamp(parent.faceBAmt + irr.famt, 0.2, 1.5); }
    if (['bandBase', 'bandMid', 'bandTop'].some(k => parent[k] && parent[k] !== 'asis')) { p.bandLow = clamp(parent.bandLow + irr.blo, 0.1, 0.5); p.bandHigh = clamp(parent.bandHigh + irr.bhi, p.bandLow + 0.1, 0.92); }
  }
  if (vs.twist) p.twist = Math.round(clamp(parent.twist + tw, -360, 360));
  if (vs.lean) { p.lean = clamp(parent.lean + ln, 0, 0.6); p.leanDir = Math.round(mod(parent.leanDir + lnd, 360)); }
  if (vs.size) { p.height = Math.round(clamp(parent.height * (1 + sz), 60, 600)); p.width = Math.round(clamp(parent.width * (1 + wd), 60, 450)); }
  const code = 'S' + opt.series + '-' + String(opt.index).padStart(2, '0');
  p.name = (opt.baseName || parent.name) + ' · ' + code; p.preset = null;
  p.variation = { code, series: opt.series, index: opt.index, strength: opt.strength, vary: vs, parent: opt.baseName || parent.name };
  return p;
}
return { adaptForm, DEFAULTS, markGeom, TREATMENTS, irregularOn, vary, makeProfile, buildForm, analyze, formMesh, moldPieces, moldInfo, seamLines, volume, stl, checkClosed, rng, clamp, spareRad, spareAngles, surfaceInfo, fieldOf: p => { const L = buildField(p); return (th, t) => sampleField(L, th, t); } };
})();


// ===== meshing and mold tools for free forms (from the Rhizoma engine) =====
const RZ = (() => {
const TAU = Math.PI * 2;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
function rng(seed) { let s = Math.floor(Math.abs(seed) * 9973 + 1) % 2147483646 + 1; return () => (s = s * 16807 % 2147483647) / 2147483647; }
function hash(a, b, c) { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = a => { const l = hyp(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
function polygonize(f, box, h, opt = {}) {
  const o = [box.mn[0] - 2 * h, box.mn[1] - 2 * h, box.mn[2] - 2 * h];
  const nx = Math.ceil((box.mx[0] - box.mn[0]) / h) + 5, ny = Math.ceil((box.mx[1] - box.mn[1]) / h) + 5, nz = Math.ceil((box.mx[2] - box.mn[2]) / h) + 5;
  const V = new Float32Array(nx * ny * nz), idx = (i, j, k) => (k * ny + j) * nx + i;
  // coarse pass, then refine near the surface
  const B = 4, cx = Math.ceil(nx / B) + 1, cy = Math.ceil(ny / B) + 1, cz = Math.ceil(nz / B) + 1, CV = new Float32Array(cx * cy * cz);
  for (let k = 0; k < cz; k++) for (let j = 0; j < cy; j++) for (let i = 0; i < cx; i++) CV[(k * cy + j) * cx + i] = f(o[0] + i * B * h, o[1] + j * B * h, o[2] + k * B * h);
  const band = B * h * 1.2 + 0.5;
  let evals = cx * cy * cz;
  for (let k = 0; k < cz - 1; k++) for (let j = 0; j < cy - 1; j++) for (let i = 0; i < cx - 1; i++) {
    let near = false, s = 0;
    for (let c = 0; c < 8; c++) { const v = CV[((k + (c >> 2)) * cy + j + ((c >> 1) & 1)) * cx + i + (c & 1)]; s += v; if (Math.abs(v) < band) near = true; }
    for (let kk = k * B; kk < Math.min(nz, k * B + B); kk++) for (let jj = j * B; jj < Math.min(ny, j * B + B); jj++) for (let ii = i * B; ii < Math.min(nx, i * B + B); ii++) {
      if (near) { V[idx(ii, jj, kk)] = f(o[0] + ii * h, o[1] + jj * h, o[2] + kk * h); evals++; }
      else V[idx(ii, jj, kk)] = s / 8;
    }
  }
  // force the outer shell positive so the surface is closed
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (i === 0 || j === 0 || k === 0 || i === nx - 1 || j === ny - 1 || k === nz - 1) V[idx(i, j, k)] = Math.max(V[idx(i, j, k)], h);
  // remove ambiguous (checkerboard) faces by nudging the corner closest to zero: keeps the mesh manifold
  let fixes = 0;
  for (let pass = 0; pass < 16; pass++) {
    let changed = 0;
    for (let ax = 0; ax < 3; ax++) {
      const sb = [1, nx, nx * ny][(ax + 1) % 3], sc = [1, nx, nx * ny][(ax + 2) % 3];
      const lim = [nx, ny, nz], lb = lim[(ax + 1) % 3], lc = lim[(ax + 2) % 3], la = lim[ax], sa = [1, nx, nx * ny][ax];
      for (let a = 0; a < la; a++) for (let c = 0; c < lc - 1; c++) for (let b = 0; b < lb - 1; b++) {
        const i0 = a * sa + b * sb + c * sc, i1 = i0 + sb, i2 = i0 + sc, i3 = i0 + sb + sc;
        const s0 = V[i0] < 0, s1 = V[i1] < 0, s2 = V[i2] < 0, s3 = V[i3] < 0;
        if (s0 === s3 && s1 === s2 && s0 !== s1) {
          let m = i0; for (const q of [i1, i2, i3]) if (Math.abs(V[q]) < Math.abs(V[m])) m = q;
          V[m] = V[m] < 0 ? 1e-4 * h : -1e-4 * h; changed++;
        }
      }
    }
    fixes += changed; if (!changed) break;
  }
  // vertices: one per mixed cell
  const cell = new Map(), P = [];
  const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const cv = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let mask = 0;
    for (let c = 0; c < 8; c++) { const v = V[idx(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))]; cv[c] = v; if (v < 0) mask |= 1 << c; }
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of EDGES) {
      const va = cv[a], vb = cv[b]; if ((va < 0) === (vb < 0)) continue;
      const t = va / (va - vb);
      sx += (a & 1) + ((b & 1) - (a & 1)) * t; sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; sz += (a >> 2) + ((b >> 2) - (a >> 2)) * t; n++;
    }
    cell.set(idx(i, j, k), P.length / 3);
    P.push(o[0] + (i + sx / n) * h, o[1] + (j + sy / n) * h, o[2] + (k + sz / n) * h);
  }
  // faces: one quad per sign-changing grid edge
  const I = [];
  const quad = (a, b, c, d) => {
    // split along the shorter diagonal
    const d1 = (P[3 * a] - P[3 * c]) ** 2 + (P[3 * a + 1] - P[3 * c + 1]) ** 2 + (P[3 * a + 2] - P[3 * c + 2]) ** 2;
    const d2 = (P[3 * b] - P[3 * d]) ** 2 + (P[3 * b + 1] - P[3 * d + 1]) ** 2 + (P[3 * b + 2] - P[3 * d + 2]) ** 2;
    if (d1 <= d2) I.push(a, b, c, a, c, d); else I.push(a, b, d, b, c, d);
  };
  const st = [1, nx, nx * ny];
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const id = idx(i, j, k), v0 = V[id];
    for (let ax = 0; ax < 3; ax++) {
      const v1 = V[id + st[ax]]; if ((v0 < 0) === (v1 < 0)) continue;
      const b = st[(ax + 1) % 3], c = st[(ax + 2) % 3];
      const q = [cell.get(id - b - c), cell.get(id - c), cell.get(id), cell.get(id - b)];
      if (q.some(x => x === undefined)) continue;
      if (v0 < 0) quad(q[0], q[1], q[2], q[3]); else quad(q[3], q[2], q[1], q[0]);
    }
  }
  // project vertices onto the zero set (keeps the true smooth surface, not the grid)
  const iters = opt.project === undefined ? 2 : opt.project, e = Math.min(0.1, h * 0.05);
  for (let it = 0; it < iters; it++) for (let v = 0; v < P.length; v += 3) {
    const x = P[v], y = P[v + 1], z = P[v + 2], d = f(x, y, z), gx = (f(x + e, y, z) - d) / e, gy = (f(x, y + e, z) - d) / e, gz = (f(x, y, z + e) - d) / e, g2 = gx * gx + gy * gy + gz * gz; if (g2 < 1e-6) continue;
    let s = d / g2; const mag = Math.abs(d) / Math.sqrt(g2); if (mag > h * 0.7) s *= h * 0.7 / mag;
    P[v] -= s * gx; P[v + 1] -= s * gy; P[v + 2] -= s * gz; evals += 7;
  }
  return { positions: new Float32Array(P), indices: new Uint32Array(I), h, evals, fixes, grid: [nx, ny, nz] };
}

// ---------- rotations ----------
function frameFor(A, pull) { // local frame: z = pull, x = spare axis direction (outward)
  const z = pull, x0 = A, d = x0[0] * z[0] + x0[1] * z[1] + x0[2] * z[2];
  let x = [x0[0] - d * z[0], x0[1] - d * z[1], x0[2] - d * z[2]]; const l = hyp(...x) || 1; x = x.map(v => v / l);
  const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  return [x, y, z];
}
function perpPulls(A, n) { // n candidate pull directions perpendicular to the axis A
  let u = Math.abs(A[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const d = u[0] * A[0] + u[1] * A[1] + u[2] * A[2]; u = u.map((v, k) => v - d * A[k]); const l = hyp(...u); u = u.map(v => v / l);
  const w = [A[1] * u[2] - A[2] * u[1], A[2] * u[0] - A[0] * u[2], A[0] * u[1] - A[1] * u[0]];
  const out = []; for (let i = 0; i < n; i++) { const a = Math.PI * i / n; out.push(u.map((v, k) => Math.cos(a) * v + Math.sin(a) * w[k])); }
  return out; // half circle: each pull covers both mold halves
}

function moldBlocks(f, mesh, cls, dirs, wall, h, spare) {
  // one plaster block per pull direction. Each point of the box goes to the part of the nearest skin (flood fill
  // from the classified surface), smoothed so the parting faces are calm; the box is cut flush with the pour spare.
  const T = triInfo(mesh), A = spare ? spare.A : dirs[0];
  const ez = A, ex = norm(cross(ez, Math.abs(ez[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), ey = cross(ez, ex);
  const loc = (x, y, z) => [x * ex[0] + y * ex[1] + z * ex[2], x * ey[0] + y * ey[1] + z * ey[2], x * ez[0] + y * ez[1] + z * ez[2]];
  const P = mesh.positions; let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (let i = 0; i < P.length; i += 3) { const l = loc(P[i], P[i + 1], P[i + 2]); for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], l[k]); mx[k] = Math.max(mx[k], l[k]); } }
  const lo = mn.map(v => v - wall), hi = mx.map(v => v + wall);
  if (spare) { const e = spare.P.map((v, k) => v + spare.A[k] * spare.H); hi[2] = loc(...e)[2] - 0.01; }
  const gs = clamp(wall / 6, 1.5, 4), gx = Math.ceil((hi[0] - lo[0]) / gs) + 1, gy = Math.ceil((hi[1] - lo[1]) / gs) + 1, gz = Math.ceil((hi[2] - lo[2]) / gs) + 1, NC = gx * gy * gz;
  const id = (i, j, k) => (k * gy + j) * gx + i, lab = new Int8Array(NC).fill(-1), queue = new Int32Array(NC); const far = new Uint8Array(NC); let qh = 0, qt = 0;
  for (let t = 0; t < T.nt; t++) {
    let c = cls[t] < LOCK ? cls[t] % 100 : -1;
    if (c < 0) { let bv = -2; dirs.forEach((d, i) => { const v = T.N[3 * t] * d[0] + T.N[3 * t + 1] * d[1] + T.N[3 * t + 2] * d[2]; if (v > bv) { bv = v; c = i; } }); }
    const q = loc(T.C[3 * t] + T.N[3 * t] * gs * 0.6, T.C[3 * t + 1] + T.N[3 * t + 1] * gs * 0.6, T.C[3 * t + 2] + T.N[3 * t + 2] * gs * 0.6);
    const i = Math.round((q[0] - lo[0]) / gs), j = Math.round((q[1] - lo[1]) / gs), k = Math.round((q[2] - lo[2]) / gs);
    if (i < 0 || j < 0 || k < 0 || i >= gx || j >= gy || k >= gz) continue;
    const n = id(i, j, k); if (lab[n] < 0) { lab[n] = c; queue[qt++] = n; }
  }
  while (qh < qt) { // breadth-first flood: nearest labelled skin wins
    const n = queue[qh++], i = n % gx, j = Math.floor(n / gx) % gy, k = Math.floor(n / (gx * gy));
    for (const [di, dj, dk] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const a = i + di, b = j + dj, c = k + dk; if (a < 0 || b < 0 || c < 0 || a >= gx || b >= gy || c >= gz) continue;
      const m = id(a, b, c); if (lab[m] < 0) { lab[m] = lab[n]; far[m] = Math.min(250, far[n] + 1); queue[qt++] = m; }
    }
  }
  const FV = new Float32Array(NC);
  if (spare) { // away from the skin the plaster is shared out by side, but a part only takes what it can carry straight out past the form
    const inside = new Uint8Array(NC), xyz = (i, j, k) => { const u = lo[0] + i * gs, v = lo[1] + j * gs, w = lo[2] + k * gs; return [u * ex[0] + v * ey[0] + w * ez[0], u * ex[1] + v * ey[1] + w * ez[1], u * ex[2] + v * ey[2] + w * ez[2]]; };
    for (let k = 0, n = 0; k < gz; k++) for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++, n++) { const q = xyz(i, j, k); inside[n] = (FV[n] = f(q[0], q[1], q[2])) < -0.35 * gs ? 1 : 0; }
    const C = [0, 1, 2].map(e => (mn[e] + mx[e]) / 2), Rb = Math.max(hi[0] - lo[0], hi[1] - lo[1]) / 2, Hf = mx[2] - mn[2], best = new Float32Array(NC).fill(-1e9), was = lab.slice(), N3 = [gx, gy, gz], St = [1, gx, gx * gy];
    dirs.forEach((d, p) => {
      const l = loc(d[0], d[1], d[2]), a = [0, 1, 2].reduce((m, e) => Math.abs(l[e]) > Math.abs(l[m]) ? e : m, 0), b = (a + 1) % 3, c = (a + 2) % 3, sg = l[a] > 0 ? 1 : -1, sb = l[b] / Math.abs(l[a]), sc = l[c] / Math.abs(l[a]), stop = new Uint8Array(NC), cap = d[2] > 0.9;
      const cd = new Float32Array(NC); // how far the nearest obstacle sideways shift has drifted, kept per layer through bilinear sums
      for (let q = 0; q < N3[a]; q++) { const x = sg > 0 ? N3[a] - 1 - q : q; for (let y = 0; y < N3[b]; y++) for (let z = 0; z < N3[c]; z++) {
        const n = x * St[a] + y * St[b] + z * St[c]; let v = 0; if (q) { const yy = clamp(y + sb, 0, N3[b] - 1.001), zz = clamp(z + sc, 0, N3[c] - 1.001), y0 = Math.floor(yy), z0 = Math.floor(zz), fy = yy - y0, fz = zz - z0, o = (x + sg) * St[a] + y0 * St[b] + z0 * St[c]; v = (cd[o] * (1 - fy) + cd[o + St[b]] * fy) * (1 - fz) + (cd[o + St[c]] * (1 - fy) + cd[o + St[b] + St[c]] * fy) * fz; } if (inside[n]) v = 1; cd[n] = v; stop[n] = v > 0.5 ? 1 : 0; } }
      for (let k = 0, n = 0; k < gz; k++) for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++, n++) { const u = lo[0] + i * gs - C[0], v = lo[1] + j * gs - C[1], w = lo[2] + k * gs, s = (cap ? 4 * ((mn[2] + 0.1 * Hf - w) / Hf) : (u * l[0] + v * l[1]) / Rb) + (was[n] === p ? 2.6 * Math.exp(-far[n] * gs / 9) : 0) - (stop[n] ? 3 : 0); if (s > best[n]) { best[n] = s; lab[n] = p; } }
    });
  }
  const W = dirs.map((_, p) => { // smoothed indicator per part
    let w = new Float32Array(NC); for (let n = 0; n < NC; n++) w[n] = lab[n] === p ? 1 : 0;
    const t = new Float32Array(NC);
    for (let pass = 0; pass < (spare ? 3 : 2); pass++) for (const [sx, sy, sz] of [[1, 0, 0], [0, gx, 0], [0, 0, gx * gy]]) {
      const st = sx + sy + sz;
      for (let n = 0; n < NC; n++) { let s = w[n], c = 1; const i = n % gx, j = Math.floor(n / gx) % gy, k = Math.floor(n / (gx * gy)); const ok = sx ? [i > 0, i < gx - 1] : sy ? [j > 0, j < gy - 1] : [k > 0, k < gz - 1]; if (ok[0]) { s += w[n - st]; c++; } if (ok[1]) { s += w[n + st]; c++; } t[n] = s / c; }
      w.set(t);
    }
    return w;
  });
  const tri = (w, u, v, z) => {
    const fi = clamp((u - lo[0]) / gs, 0, gx - 1.001), fj = clamp((v - lo[1]) / gs, 0, gy - 1.001), fk = clamp((z - lo[2]) / gs, 0, gz - 1.001);
    const i = Math.floor(fi), j = Math.floor(fj), k = Math.floor(fk), a = fi - i, b = fj - j, c = fk - k, n = id(i, j, k), sy = gx, sz = gx * gy;
    return lerp(lerp(lerp(w[n], w[n + 1], a), lerp(w[n + sy], w[n + sy + 1], a), b), lerp(lerp(w[n + sz], w[n + sz + 1], a), lerp(w[n + sz + sy], w[n + sz + sy + 1], a), b), c);
  };
  const toW = (u, v, w) => [u * ex[0] + v * ey[0] + w * ez[0], u * ex[1] + v * ey[1] + w * ez[1], u * ex[2] + v * ey[2] + w * ez[2]];
  let bmn = [1e9, 1e9, 1e9], bmx = [-1e9, -1e9, -1e9];
  for (let c = 0; c < 8; c++) { const q = toW(c & 1 ? hi[0] : lo[0], c & 2 ? hi[1] : lo[1], c & 4 ? hi[2] : lo[2]); for (let k = 0; k < 3; k++) { bmn[k] = Math.min(bmn[k], q[k]); bmx[k] = Math.max(bmx[k], q[k]); } }
  const out = [];
  dirs.forEach((d, p) => {
    const g = (x, y, z) => {
      const [u, v, w] = loc(x, y, z);
      const box = Math.max(lo[0] - u, u - hi[0], lo[1] - v, v - hi[1], lo[2] - w, w - hi[2]);
      if (box > gs) return box;
      const mine = tri(W[p], u, v, w); let other = 0; if (mine < 0.999) { if (mine < 0.02) return Math.max(box, 1.6 * gs); for (let q = 0; q < dirs.length; q++) if (q !== p) other = Math.max(other, tri(W[q], u, v, w)); }
      const side = Math.max(box, (other - mine) * gs * 2.5); if (spare) { const a = tri(FV, u, v, w); if (Math.abs(a) > gs * 2.5) return Math.max(side, -a); }
      return Math.max(side, -f(x, y, z));
    };
    const cut = q => polygonize(g, { mn: bmn, mx: bmx }, q, { project: 1 }), m = moldBlocks.exact ? sound(cut, h) : cut(h);
    m.side = 'part ' + (p + 1); m.dir = d; m.part = p; out.push(m);
  });
  return { blocks: out, size: [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]] };
}

// ---------- small helpers ----------
function volume(m) { const P = m.positions, I = m.indices; let v = 0; for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3; v += (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6; } return v; }
function bounds(m) { const P = m.positions, mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], P[i + k]); mx[k] = Math.max(mx[k], P[i + k]); } return { mn, mx, size: [0, 1, 2].map(k => mx[k] - mn[k]) }; }
function checkClosed(m) {
  const I = m.indices, E = new Map(); let bad = 0;
  for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const a = I[t + e], b = I[t + (e + 1) % 3], key = a + ',' + b; E.set(key, (E.get(key) || 0) + 1); }
  for (const [key, n] of E) { const [a, b] = key.split(','); if (n !== 1 || E.get(b + ',' + a) !== 1) bad++; }
  return bad;
}
const LOCK = 200, FLAT = 201;
function triInfo(mesh) {
  const P = mesh.positions, I = mesh.indices, nt = I.length / 3, N = new Float32Array(nt * 3), C = new Float32Array(nt * 3), A = new Float32Array(nt);
  for (let t = 0; t < nt; t++) {
    const a = 3 * I[3 * t], b = 3 * I[3 * t + 1], c = 3 * I[3 * t + 2];
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = hyp(nx, ny, nz) || 1e-12;
    N[3 * t] = nx / l; N[3 * t + 1] = ny / l; N[3 * t + 2] = nz / l; A[t] = l / 2;
    C[3 * t] = (P[a] + P[b] + P[c]) / 3; C[3 * t + 1] = (P[a + 1] + P[b + 1] + P[c + 1]) / 3; C[3 * t + 2] = (P[a + 2] + P[b + 2] + P[c + 2]) / 3;
  }
  let area = 0; for (let t = 0; t < nt; t++) area += A[t];
  return { N, C, A, nt, area };
}
// which triangles can be pulled out along d (face d, nothing in front of them): 1 = free; also how deep a blocked one sits
function rayFree(f, c, n, d, len) { // sphere-trace from just off the surface along d: true if it never enters the form
  let q0 = [c[0] + n[0] * 0.7, c[1] + n[1] * 0.7, c[2] + n[2] * 0.7], t = 0, v;
  for (let k = 0; k < 400 && t < len; k++) {
    v = f(q0[0] + d[0] * t, q0[1] + d[1] * t, q0[2] + d[2] * t);
    if (v < -0.25 && t > 0.3) return false;
    t += Math.max(0.35, Math.abs(v) * 0.9);
  }
  return true;
}
function freeAlong(mesh, T, d, cell, sd, depth, field, len) {
  const P = mesh.positions, I = mesh.indices, [ex, ey] = frameFor(Math.abs(d[0]) > 0.9 ? [0, 1, 0] : [1, 0, 0], d);
  const nv = P.length / 3, U = new Float32Array(nv), V = new Float32Array(nv), W = new Float32Array(nv);
  let mn0 = 1e9, mn1 = 1e9, mx0 = -1e9, mx1 = -1e9;
  for (let i = 0; i < nv; i++) { const x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2]; U[i] = x * ex[0] + y * ex[1] + z * ex[2]; V[i] = x * ey[0] + y * ey[1] + z * ey[2]; W[i] = x * d[0] + y * d[1] + z * d[2]; if (U[i] < mn0) mn0 = U[i]; if (U[i] > mx0) mx0 = U[i]; if (V[i] < mn1) mn1 = V[i]; if (V[i] > mx1) mx1 = V[i]; }
  const g = cell, gx = Math.ceil((mx0 - mn0) / g) + 2, gy = Math.ceil((mx1 - mn1) / g) + 2, top = new Float32Array(gx * gy).fill(-1e9);
  for (let t = 0; t < T.nt; t++) {
    const a = I[3 * t], b = I[3 * t + 1], c = I[3 * t + 2];
    const x0 = (U[a] - mn0) / g, y0 = (V[a] - mn1) / g, x1 = (U[b] - mn0) / g, y1 = (V[b] - mn1) / g, x2 = (U[c] - mn0) / g, y2 = (V[c] - mn1) / g;
    const den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2); if (Math.abs(den) < 1e-12) continue;
    const i0 = Math.max(0, Math.floor(Math.min(x0, x1, x2))), i1 = Math.min(gx - 1, Math.ceil(Math.max(x0, x1, x2))), j0 = Math.max(0, Math.floor(Math.min(y0, y1, y2))), j1 = Math.min(gy - 1, Math.ceil(Math.max(y0, y1, y2)));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const l0 = ((y1 - y2) * (i - x2) + (x2 - x1) * (j - y2)) / den, l1 = ((y2 - y0) * (i - x2) + (x0 - x2) * (j - y2)) / den, l2 = 1 - l0 - l1;
      if (l0 < -1e-6 || l1 < -1e-6 || l2 < -1e-6) continue;
      const w = l0 * W[a] + l1 * W[b] + l2 * W[c], k = j * gx + i; if (w > top[k]) top[k] = w;
    }
  }
  const out = new Uint8Array(T.nt), tol = Math.max(0.5, g * 0.8);
  for (let t = 0; t < T.nt; t++) {
    const nd = T.N[3 * t] * d[0] + T.N[3 * t + 1] * d[1] + T.N[3 * t + 2] * d[2]; if (nd <= sd) continue;
    const cx = T.C[3 * t], cy = T.C[3 * t + 1], cz = T.C[3 * t + 2];
    const u = cx * ex[0] + cy * ex[1] + cz * ex[2], v = cx * ey[0] + cy * ey[1] + cz * ey[2], w = cx * d[0] + cy * d[1] + cz * d[2];
    const k = clamp(Math.round((v - mn1) / g), 0, gy - 1) * gx + clamp(Math.round((u - mn0) / g), 0, gx - 1);
    const slope = Math.min(6, Math.sqrt(Math.max(0, 1 - nd * nd)) / nd), gap = top[k] - w;
    if (gap <= tol + g * 0.75 * slope) out[t] = 1;
    else if (field && rayFree(field, [cx, cy, cz], [T.N[3 * t], T.N[3 * t + 1], T.N[3 * t + 2]], d, len)) out[t] = 1;
    else if (depth) depth[t] = Math.min(depth[t] || 1e9, gap);
  }
  return out;
}
let PM = { m: null, v: null }; // the visibility masks are shared while the number of parts is being compared
function planMold(mesh, opt = {}) {
  const T = triInfo(mesh), sd = Math.sin((opt.draft ?? 1) * Math.PI / 180), cell = opt.cell || 1.2, maxParts = clamp(opt.maxParts || 3, 2, 8);
  // with a pour spare the parts must split the spare: every pull lies across the spare axis (as in a hand-made mold)
  const hemi = perpPulls(opt.axis, opt.dirs || 24), cand = hemi.concat(hemi.map(d => d.map(v => -v)));
  cand.push([0, 0, 1]);
  if (PM.m !== mesh) PM = { m: mesh, v: cand.map(d => freeAlong(mesh, T, d, cell, Math.max(sd, 0.02))) }; const masks = PM.v;
  const covered = set => { let a = 0; for (let t = 0; t < T.nt; t++) for (const i of set) if (masks[i][t]) { a += T.A[t]; break; } return a; };
  // best opposite pair
  const H = hemi.length; let best2 = null;
  const pairs = []; for (let i = 0; i < H; i++) pairs.push([i, i + H]);
  for (const pr of pairs) { const c = covered(pr); if (!best2 || c > best2.c) best2 = { set: pr, c }; }
  let best = best2;
  const done = c => T.area - c < T.area * 2e-4;
  if (opt.force || !done(best2.c) && maxParts >= 3) { // greedy: add the direction that frees most of what is still locked, at least 60° from the others
    let set = best2.set.slice(), c = best2.c;
    const far = (i, S) => S.every(j => dot(cand[i], cand[j]) < 0.5);
    for (let k = set.length; k < maxParts && !done(c); k++) {
      let bi = -1, bc = c; for (let i = 0; i < cand.length; i++) { if (set.includes(i) || !far(i, set)) continue; const cc = covered([...set, i]); if (cc > bc + T.area * 1e-4) { bc = cc; bi = i; } }
      if (bi < 0) break; set.push(bi); c = bc;
    }
    // also try three directions from scratch, spread around (often better for upright forms)
    let s3 = []; let c3 = 0;
    for (let k = 0; k < 3; k++) { let bi = -1, bc = c3; for (let i = 0; i < cand.length; i++) { if (s3.includes(i) || !far(i, s3)) continue; const cc = covered([...s3, i]); if (cc > bc) { bc = cc; bi = i; } } if (bi < 0) break; s3.push(bi); c3 = bc; }
    if (c3 > c + T.area * 1e-4 && s3.length <= maxParts) { set = s3; c = c3; }
    if (c > best2.c + T.area * 5e-4) best = { set, c };
  }
  return { dirs: best.set.map(i => cand[i]), antipodal: best.set.length === 2 && dot(cand[best.set[0]], cand[best.set[1]]) < -0.999, lockPct: 100 * (T.area - best.c) / T.area };
}
// final classification of a mesh for a chosen set of pulls: part index per triangle, LOCK or FLAT
// where two skins just touch, an edge can end up with four faces: a hair finer grid settles it
function pinched(m) { const I = m.indices, E = new Set(), n = m.positions.length / 3; let c = 0; for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const k = I[t + e] * n + I[t + (e + 1) % 3]; if (E.has(k)) c++; else E.add(k); } return c; }
function sound(make, h) { let best = null, bc = 1e9; for (const q of [1, 0.97, 1.03, 0.94, 0.9]) { const m = make(h * q), c = pinched(m); if (c < bc) { best = m; bc = c; } if (!c) break; } return best; }
return { sound, polygonize, moldBlocks, volume, bounds, checkClosed, planMold, triInfo, freeAlong, LOCK };
})();

// ===== Formcast 2 form builder (P.eng = 2): turned forms and free forms, solid surface patterns, work by hand =====
// Design sizes are fired millimetres; finished geometry is print millimetres (fired / (1 - shrink)).
const FS = (() => {
const TAU = Math.PI * 2, GOLD = Math.PI * (3 - Math.sqrt(5)), FF = FC;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x, sstep = (a, b, x) => { const t = clamp((x - a) / (b - a || 1e-9), 0, 1); return t * t * (3 - 2 * t); }, lerp = (a, b, t) => a + (b - a) * t;
const wrapPi = a => { a %= TAU; if (a <= -Math.PI) a += TAU; else if (a > Math.PI) a -= TAU; return a; }, mod = (a, m) => ((a % m) + m) % m, frac = x => x - Math.floor(x);
function rng(s) { s = Math.imul(s | 0, 2654435761) | 0; return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function hash4(a, b, c, s) { let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(c, 1274126177) ^ Math.imul(s, 1911520717); h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return h >>> 0; }
const hf = h => (h & 0xffffff) / 0x1000000, Q5 = t => t * t * t * (t * (t * 6 - 15) + 10), kern = u => u >= 1 ? 0 : (1 - u * u) ** 3;
function vnoise(x, y, z, salt) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), u = Q5(x - X), v = Q5(y - Y), w = Q5(z - Z), H = (a, b, c) => hf(hash4(X + a, Y + b, Z + c, salt)) * 2 - 1, l = (a, b, t) => a + (b - a) * t;
  return l(l(l(H(0, 0, 0), H(1, 0, 0), u), l(H(0, 1, 0), H(1, 1, 0), u), v), l(l(H(0, 0, 1), H(1, 0, 1), u), l(H(0, 1, 1), H(1, 1, 1), u), v), w);
}
// C2 blends: no crease in the curvature, so reflections stay unbroken across a joint
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * h * k / 6; }, smax = (a, b, k) => -smin(-a, -b, k);
const isPierced = p => (p.holes > 0) || touchesOf(p).some(t => t.t === 'pierce');
const VIAF = new Set(), isFree = p => p.kind === 'free' || isPierced(p) || !!p.rel && VIAF.has(lvKey(p)); // a bent turned form whose own overhangs would catch is built as a free form

const DEF = {
  eng: 2, kind: 'round', fam: 'stone', fN: 3, fThick: 0.5, fSpread: 0.5, fBlend: 0.5, fVar: 0.4, fTwist: 0, fTaper: 0, wander: 0.15,
  holes: 0, holeMm: 50, holeTall: 1.2, holeSoft: 18, holeDir: 0,
  secA: 'circle', secM: 'circle', secB: 'circle', secAmt: 1, bend: 0, sway: 0, swayN: 1, axisDir: 0,
  t1: 'none', t1gap: 12, t1mm: 1.5, t1char: 0.5, t1stretch: 1, t1var: 0.5, t1lo: 0, t1hi: 1, t1fade: 0.12, t1side: 0, t1dir: 0, t1calm: 0,
  t2: 'none', t2gap: 12, t2mm: 1, t2char: 0.5, t2stretch: 1, t2var: 0.5, t2lo: 0, t2hi: 1, t2fade: 0.12, t2side: 0, t2dir: 0, t2calm: 0,
  grainMm: 0, ease: true, touches: [],
};

// ---------- a sampled surface (fired mm) to spread points on ----------
function sampler(P, I, key) {
  const n = I.length / 3, cum = new Float64Array(n + 1), N = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const a = I[3 * i] * 3, b = I[3 * i + 1] * 3, c = I[3 * i + 2] * 3, u = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], v = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]], x = u[1] * v[2] - u[2] * v[1], y = u[2] * v[0] - u[0] * v[2], z = u[0] * v[1] - u[1] * v[0], l = hyp(x, y, z) || 1e-9; N[3 * i] = x / l; N[3 * i + 1] = y / l; N[3 * i + 2] = z / l; cum[i + 1] = cum[i] + l / 2; }
  return { n, cum, N, key, area: cum[n], pt: (i, o, a = 1 / 3, b = 1 / 3) => { if (a + b > 1) { a = 1 - a; b = 1 - b; } for (let c = 0; c < 3; c++) o[c] = P[I[3 * i] * 3 + c] * (1 - a - b) + P[I[3 * i + 1] * 3 + c] * a + P[I[3 * i + 2] * 3 + c] * b; return o; } };
}
// points kept at least g apart, spread evenly over the surface; sz squeezes the height, for stretched cells
function scatter(W, g, seed, sz) {
  const r = rng(seed * 7 + 3), cs = g * 1.6, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], q = [0, 0, 0];
  for (let i = 0; i < W.n; i++) { W.pt(i, q); q[2] *= sz; for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], q[k]); hi[k] = Math.max(hi[k], q[k]); } }
  for (let k = 0; k < 3; k++) { lo[k] -= cs * 2.01; hi[k] += cs * 2.01; }
  const nx = Math.ceil((hi[0] - lo[0]) / cs) + 1, ny = Math.ceil((hi[1] - lo[1]) / cs) + 1, nz = Math.ceil((hi[2] - lo[2]) / cs) + 1, head = new Int32Array(nx * ny * nz).fill(-1), next = [], X = [], Y = [], Z = [], T = [], RN = [];
  const near2 = (x, y, z, out) => {
    const a = Math.floor((x - lo[0]) / cs), b = Math.floor((y - lo[1]) / cs), c = Math.floor((z - lo[2]) / cs); let f1 = 1e18, f2 = 1e18, id = -1;
    for (let k = Math.max(0, c - 1); k <= Math.min(nz - 1, c + 1); k++) for (let j = Math.max(0, b - 1); j <= Math.min(ny - 1, b + 1); j++) for (let i = Math.max(0, a - 1); i <= Math.min(nx - 1, a + 1); i++)
      for (let e = head[(k * ny + j) * nx + i]; e >= 0; e = next[e]) { const d = (X[e] - x) ** 2 + (Y[e] - y) ** 2 + (Z[e] - z) ** 2; if (d < f1) { f2 = f1; f1 = d; id = e; } else if (d < f2) f2 = d; }
    out[0] = Math.sqrt(f1); out[1] = Math.sqrt(f2); out[2] = id; return out;
  };
  const o = [0, 0, 0], area = W.area, M = Math.min(260000, Math.ceil(22 * area / (g * g)));
  for (let t = 0; t < M; t++) { const V = r() * area; let a = 0, b = W.n; while (b - a > 1) { const m = a + b >> 1; W.cum[m] <= V ? a = m : b = m; } W.pt(a, q, r(), r()); q[2] *= sz; if (near2(q[0], q[1], q[2], o)[0] >= g) { const c = (Math.floor((q[2] - lo[2]) / cs) * ny + Math.floor((q[1] - lo[1]) / cs)) * nx + Math.floor((q[0] - lo[0]) / cs); X.push(q[0]); Y.push(q[1]); Z.push(q[2]); T.push(a); RN.push(r()); next.push(head[c]); head[c] = X.length - 1; } }
  return { n: X.length, X, Y, Z, T, rnd: (e, k) => { const a = RN[e] * 7919 * (k + 1); return a - Math.floor(a); },
    q: (x, y, z, out) => { near2(x, y, z * sz, out); if (out[2] < 0) { out[0] = g; out[1] = g; } else if (out[1] > 1e8) out[1] = Math.max(out[0], g * 1.6); return out; },
    each: (x, y, z, R, cb) => { z *= sz; const w = Math.ceil(R / cs), a = Math.floor((x - lo[0]) / cs), b = Math.floor((y - lo[1]) / cs), c = Math.floor((z - lo[2]) / cs), R2 = R * R; for (let k = Math.max(0, c - w); k <= Math.min(nz - 1, c + w); k++) for (let j = Math.max(0, b - w); j <= Math.min(ny - 1, b + w); j++) for (let i = Math.max(0, a - w); i <= Math.min(nx - 1, a + w); i++) for (let e = head[(k * ny + j) * nx + i]; e >= 0; e = next[e]) { const dx = x - X[e], dy = y - Y[e], dz = z - Z[e], d = dx * dx + dy * dy + dz * dz; if (d < R2) cb(d, e, dx, dy, dz); } } };
}
const SCC = new Map();
function scatterC(W, g, seed, sz) { const k = W.key + '|' + [g, seed, sz].join(); if (SCC.has(k)) return SCC.get(k); const s = scatter(W, g, seed, sz); SCC.set(k, s); if (SCC.size > 24) SCC.delete(SCC.keys().next().value); return s; }

// ---------- surface patterns: solid functions of the place on the surface, in fired mm ----------
// [label, group, start size, start height, start shape, names of the shape slider's two ends]
const SKINS = {
  none: ['Perfectly smooth', ''],
  ripples: ['Wind ripples', 'Flow', 13, 1.6, .5, 'round', 'sharp'], labyrinth: ['Labyrinth', 'Flow', 13, 2, .5, 'walls', 'islands'], combed: ['Combed lines', 'Flow', 6, 1.1, .4, 'round', 'fine cuts'], veins: ['Veins', 'Flow', 24, 1.6, .5, 'thick', 'thin'], crumple: ['Crumpled', 'Flow', 34, 3, .6, 'soft', 'crisp'],
  hammered: ['Hammered', 'Tool', 17, 1.4, .6, 'soft', 'crisp'], gouges: ['Carved gouges', 'Tool', 11, 1.6, .7, 'soft', 'crisp'], facets: ['Cut facets', 'Tool', 30, 3, .5, 'crisp', 'crisp'], throwing: ['Throwing rings', 'Tool', 9, 1, .4, 'round', 'grooved'], basket: ['Basket weave', 'Tool', 15, 2.6, .5, 'flat', 'round'], woven: ['Woven', 'Tool', 15, 2, .4, 'flat', 'round'], pleats: ['Knife pleats', 'Tool', 15, 2.4, .6, 'soft', 'crisp'],
  erosion: ['Erosion', 'Stone', 38, 5, .5, 'worn', 'rugged'], strata: ['Rock layers', 'Stone', 15, 2.6, .6, 'worn', 'ledges'], bark: ['Bark', 'Stone', 13, 2.6, .5, 'wide cracks', 'fine cracks'], cracks: ['Branching cracks', 'Stone', 26, 2, .5, 'wide cracks', 'fine cracks'], crackle: ['Dried mud', 'Stone', 24, 1.6, .6, 'wide cracks', 'fine cracks'], craters: ['Craters', 'Stone', 20, 2.6, .5, 'shallow', 'deep'],
  pebbles: ['Pebbles', 'Living', 12, 2.6, .3, 'flat', 'domed'], bubbles: ['Bubbles', 'Living', 26, 5, .5, 'soft', 'round'], scales: ['Scales', 'Living', 19, 2.2, .4, 'round', 'pointed'], rows: ['Urchin rows', 'Living', 12, 4, .5, 'round', 'pointed'], spikes: ['Spikes', 'Living', 13, 6, .6, 'blunt', 'sharp'],
};
function pattern(T, o, C) { // o: g size, mm height, c shape, v irregular, st stretch, seed
  const { g, mm, c, v, st, seed } = o, q = [0, 0, 0], W = C.W; if (!SKINS[T] || T === 'none' || !(Math.abs(mm) > 0)) return null;
  const S = () => scatterC(W, g, seed, 1 / st), round = n => Math.max(3, Math.round(n));
  switch (T) {
    case 'ripples': { const a = 0.5 + 0.32 * c, w = 0.9 + 2.4 * v, L = g * 4.5; return (x, y, z) => { const u = (x * 0.33 + y * 0.2 + z * 0.92 / st) / g + w * vnoise(x / L, y / L, z / L, seed) + 0.35 * v * vnoise(x / L * 2.6, y / L * 2.6, z / L * 2.6, seed + 1), f = frac(u), k = Math.floor(u), h = f < a ? f / a : (1 - f) / (1 - a), s = 0.5 - 0.5 * Math.cos(Math.PI * h); return mm * (lerp(s, h * h * (1.6 - 0.6 * h), c * 0.8) - 0.4) * (1 - 0.35 * v + 0.5 * v * vnoise(x / L, y / L, z / L + k, seed + 2)); }; }
    case 'labyrinth': { // many plane waves of one wavelength: walls that wander, meet and split
      const r = rng(seed + 9), K = 30, A = []; for (let i = 0; i < K; i++) { const z = 1 - 2 * (i + 0.5) / K, a = i * GOLD + r() * 0.6, s = Math.sqrt(1 - z * z), k = TAU / g * (1 + 0.28 * v * (r() - 0.5)); A.push(s * Math.cos(a) * k, s * Math.sin(a) * k, z * k / st, r() * TAU); }
      const N = Math.sqrt(2 / K), b = (0.5 - c) * 1.9; return (x, y, z) => { let s = 0; for (let i = 0; i < A.length; i += 4) s += Math.cos(A[i] * x + A[i + 1] * y + A[i + 2] * z + A[i + 3]); return mm * 0.5 * Math.tanh(1.7 * (s * N + b)); }; }
    case 'combed': case 'pleats': { const n = round(TAU * C.R * 0.92 / g), sl = (st - 1) * 0.9, L = g * 6, pl = T === 'pleats'; return (x, y, z) => { const rl = hyp(x, y), u = Math.atan2(y, x) / TAU * n + sl * z / g + (pl ? 0.5 : 1.7) * v * vnoise(x / L, y / L, z / L / 1.6, seed), f = frac(u), w = sstep(0.28, 0.62, rl / (C.R || 1) * 1) * 1; let h;
      if (pl) { const a = 0.55 + 0.38 * c; h = f < a ? f / a : (1 - f) / (1 - a); h = lerp(0.5 - 0.5 * Math.cos(Math.PI * h), h, 0.75 * c); } else h = Math.pow(Math.abs(Math.sin(Math.PI * u)), 0.45 + 0.5 * (1 - c) * 2.2); return mm * (h - 0.6) * lerp(sstep(0.05, 0.3, rl / C.R), 1, w); }; }
    case 'throwing': { const L = C.R * 0.9; return (x, y, z) => { const u = z / g / st + Math.atan2(y, x) / TAU + 0.45 * v * vnoise(x / L, y / L, z / L, seed), k = Math.floor(z / g / st * 0.7), a = 1 - 0.5 * v + 0.6 * v * vnoise(k * 1.7, 3.1, z / g * 0.35, seed + 4); return mm * a * (Math.pow(Math.abs(Math.sin(Math.PI * u)), 1.6 - 1.15 * c) - 0.62); }; }
    case 'veins': { const s = S(), w = 0.05 + 0.12 * (1 - c), j = g * 0.3; return (x, y, z) => { const k = 1.7 / g, a = x + j * v * 2 * vnoise(x * k, y * k, z * k, seed + 1), b = y + j * v * 2 * vnoise(x * k, y * k, z * k, seed + 2), d = z + j * v * 2 * vnoise(x * k, y * k, z * k, seed + 3); s.q(a, b, d, q); const e = (q[1] - q[0]) / (g * w * (1 + 0.6 * v * vnoise(x / g, y / g, z / g, seed + 5))); return mm * Math.exp(-e * e * 0.7); }; }
    case 'crumple': { const r = rng(seed + 31), K = []; for (let i = 0; i < 7; i++) { const z = 2 * r() - 1, a = r() * TAU, s = Math.sqrt(1 - z * z), k = 1 / (g * (0.75 + 1.1 * r())); K.push([s * Math.cos(a) * k, s * Math.sin(a) * k, z * k / st, r(), 0.6 + 0.7 * r()]); } const e = 0.12 * (1 - c) + 0.012, L = g * 1.6; return (x, y, z) => { let h = 0; const n = vnoise(x / L, y / L, z / L, seed) * (0.35 + 0.9 * v), m = vnoise(x / L + 9, y / L, z / L, seed + 1) * (0.35 + 0.9 * v); for (let i = 0; i < 7; i++) { const k = K[i], f = frac(k[0] * x + k[1] * y + k[2] * z + k[3] + (i & 1 ? n : m)) - 0.5; h += k[4] * (Math.sqrt(f * f + e * e) - 0.25); } return mm * h * 0.95; }; }
    case 'hammered': case 'gouges': { const s = T === 'gouges' ? scatterC(W, g, seed, 1 / (2.6 * st)) : S(), k = (0.02 + 0.3 * (1 - c)); return (x, y, z) => { s.q(x, y, z, q); const a = (q[0] / g) ** 2 * 2.2, b = (q[1] / g) ** 2 * 2.2, d = 1 - 0.4 * v + 0.7 * v * s.rnd(q[2] < 0 ? 0 : q[2], 0); return mm * (Math.min(1.15, smin(a, b, k)) - 0.8) * d; }; }
    case 'facets': { const s = S(), A = clamp(mm / 3, 0, 1.4); return (x, y, z, nx, ny, nz) => { let d = 1e9; s.each(x, y, z, g * 1.9, (_, e, dx, dy, dz) => { const t = s.T[e] * 3, a = W.N[t], b = W.N[t + 1], w = W.N[t + 2], m = a * nx + b * ny + w * nz; if (m < 0.3) return; const h = -(a * dx + b * dy + w * dz * st) / m - v * g * 0.05 * s.rnd(e, 1) + g * (0.9 * sstep(1, 1.9, Math.sqrt(dx * dx + dy * dy + dz * dz) / g) + 0.9 * (1 - sstep(0.3, 0.75, m))); if (h < d) d = h; }); return d > 1e8 ? 0 : A * clamp(d, -g * 0.35, g * 0.35); }; }
    case 'woven': { const n = round(TAU * C.R * 0.92 / g / 2) * 2, e = 0.35 + 0.6 * c, pr = f => Math.pow(Math.max(0, 1 - (2 * f - 1) ** 2), e), j = 0.25 * v; return (x, y, z) => { const a = Math.atan2(y, x) / TAU * n + j * vnoise(x / g / 3, y / g / 3, z / g / 3, seed), b = z / g / st + j * vnoise(x / g / 3, y / g / 3, z / g / 3, seed + 1), ia = mod(Math.floor(a), 2) ? -1 : 1, ib = mod(Math.floor(b), 2) ? -1 : 1, V = pr(frac(a)) * (0.62 + 0.38 * Math.sin(Math.PI * b) * ia), H = pr(frac(b)) * (0.62 - 0.38 * Math.sin(Math.PI * a) * ib); return mm * (smax(V, H, 0.12) - 0.5) * sstep(0.12, 0.4, hyp(x, y) / C.R); }; }
    case 'erosion': { const am = 0.38 + 0.3 * c; return (x, y, z) => { let h = 0, a = 1, w = 1, k = 1 / g, t = 0; const wx = 0.55 * v * vnoise(x * k * 0.8, y * k * 0.8, z * k * 0.8, seed + 9), wy = 0.55 * v * vnoise(x * k * 0.8, y * k * 0.8 + 5, z * k * 0.8, seed + 10); for (let i = 0; i < 5; i++) { const b = vnoise(x * k + i * 7 + wx, y * k + wy, z * k / st + wx, seed + i), n = 1.1 - Math.sqrt(b * b + 0.02) * (1.5 + v), s = n * Math.abs(n) * w; h += a * s; t += a; w = clamp(s * 1.4, 0.15, 1); a *= am; k *= 2.07; } return mm * (h / t * 1.5 - 0.62); }; }
    case 'strata': { const w = 0.12 + 0.5 * (1 - c), L = C.R * 1.1; return (x, y, z) => { const wx = 1.5 * v * vnoise(x / L, y / L, z / L, seed) + 0.25 * v * vnoise(x / g, y / g, z / g, seed + 1), u = z / g / st + 0.12 * x / g * v + wx, a = u + 0.32 * vnoise(u * 0.9, 5, 1, seed + 2), i = Math.floor(a), f = a - i, h0 = hf(hash4(i, 1, 1, seed)), h1 = hf(hash4(i + 1, 1, 1, seed)), h = lerp(h0, h1, sstep(1 - w, 1, f)), j = Math.exp(-(((f - 1 + w / 2) / (0.09 + w * 0.3)) ** 2)); return mm * (h - 0.5 - 0.3 * j + 0.22 * c * vnoise(x / 4, y / 4, z / 1.7, seed + 3) + 0.25 * vnoise(x / 15, y / 15, z / 9, seed + 4)); }; }
    case 'bark': { const w = 0.1 + 0.22 * (1 - c), k = 1 / (g * 1.7), kz = k / (3.6 * st); return (x, y, z) => { const j = 0.5 * v * vnoise(x * k * 2.2, y * k * 2.2, z * k * 0.8, seed + 4), a = Math.abs(vnoise(x * k + j, y * k + j, z * kz, seed) + 0.33 * vnoise(x * k * 2.1, y * k * 2.1, z * kz * 2.4 + j, seed + 1)), h = sstep(0, w * 1.9, a); return mm * (h - 0.75 + 0.3 * (1 - Math.abs(vnoise(x * k * 3.3, y * k * 3.3, z * kz * 2.6, seed + 2)) * 2) * h + 0.5 * Math.min(0.5, a)); }; }
    case 'crackle': { const s = S(), w = 0.08 + 0.24 * (1 - c); return (x, y, z) => { const j = g * 0.16 * v; s.q(x + j * vnoise(x / g * 3, y / g * 3, z / g * 3, seed), y + j * vnoise(x / g * 3, y / g * 3, z / g * 3, seed + 1), z, q); const e = (q[1] - q[0]) / (q[0] + q[1] || 1), i = Math.max(0, q[2]); return mm * (sstep(0, w, e) - 0.85 + 0.3 * Math.exp(-(((e - w * 1.2) / 0.16) ** 2)) + 0.25 * v * (s.rnd(i, 0) - 0.5) * sstep(0, w, e)); }; }
    case 'craters': { const s = S(); return (x, y, z) => { let h = 0, lo = 0; s.each(x, y, z, g, (d2, e) => { const k = 1 - v * 0.6 + v * 0.75 * s.rnd(e, 0), u = Math.sqrt(d2) / (g * 0.6 * k); if (u >= 1.65) return; h = Math.max(h, k * Math.exp(-(((u - 0.72) / 0.24) ** 2))); lo = Math.max(lo, k * (0.25 + 0.95 * c) * kern(u / 0.78)); }); return mm * (h - lo); }; }
    case 'pebbles': { const s = S(); return (x, y, z) => { s.q(x, y, z, q); const e = q[0] + q[1] > 0 ? (q[1] - q[0]) / (q[0] + q[1]) : 0, h = 1 - v * 0.5 + v * 0.8 * s.rnd(Math.max(0, q[2]), 0); return mm * (h * (lerp(sstep(0, 0.45, e), Math.sqrt(Math.max(0, 1 - (1 - e) ** 2)), c)) - 0.45); }; }
    case 'bubbles': { const s = scatterC(W, g * 0.42, seed, 1 / st); return (x, y, z) => { let h = 0; s.each(x, y, z, g * 0.62, (d2, e) => { const a = g * (0.6 - 0.42 * Math.pow(s.rnd(e, 0), 0.35 + 0.9 * v) * (0.35 + 0.65 * v)), t = 1 - d2 / (a * a); if (t <= 0) return; const H = a / (0.6 * g) * lerp(t * t * (1.5 - 0.5 * t), Math.sqrt(t), c); if (H > 0) h = smax(h, H, 0.1); }); return mm * (h - 0.25); }; }
    case 'scales': { const s = S(); return (x, y, z) => { let h = 0; s.each(x, y, z, g * 1.25, (d2, e, dx, dy, dz) => { const lat = Math.sqrt(Math.max(0, d2 - dz * dz)) / (g * 0.68), t = (dz / g + 0.62) / 1.35; if (t <= 0 || t >= 1) return; const hw = Math.pow(Math.min(1, t * 2.4), 0.5 + 0.7 * c) * (0.86 + 0.2 * v * (s.rnd(e, 1) - 0.5)); if (lat >= hw) return; const m = Math.min(hw - lat, t * 1.3), H = (0.02 + 0.98 * Math.pow(1 - t, 0.8)) * (0.72 + 0.28 * (1 - lat * lat)) * sstep(0, 0.16, m) * (1 + 0.3 * v * (s.rnd(e, 0) - 0.5)); if (H > h) h = H; }); return mm * (h - 0.3); }; }
    case 'spikes': { const s = S(), e1 = 1 + 1.7 * c; return (x, y, z) => { s.q(x, y, z, q); const e = q[0] + q[1] > 0 ? (q[1] - q[0]) / (q[0] + q[1]) : 0; return mm * (1 - v * 0.45 + v * 0.8 * s.rnd(Math.max(0, q[2]), 0)) * (0.4 * e * e * (2 - e) + 0.6 * Math.pow(e, e1)); }; }
    // a sea urchin: five wide and five narrow bands of beads from pole to pole, largest at the middle, fine grains between them
    case 'rows': { const R = C.R, H2 = C.H / 2, dg = g / R, SEC = TAU / 5, m = Math.max(2, Math.round(0.56 * SEC / (dg * 1.12))), K = []; for (let j = 0; j < m; j++) { const f = m < 2 ? 0 : -0.28 + 0.56 * j / (m - 1), e = Math.abs(2 * j / (m - 1) - 1); K.push([f, (m > 3 ? lerp(0.62, 1, Math.abs(((j * 2 + 1) % 4) - 2)) : 1) * (0.82 + 0.18 * e), 1.12 * dg * st, (j & 1) * 0.5]); } K.push([0.425, 0.55, 0.62 * dg * st, 0], [-0.425, 0.55, 0.62 * dg * st, 0.5]);
      const e1 = 1 + 1.5 * c; return (x, y, z) => { const rl = hyp(x, y) / R, ph = Math.atan2(rl, (z - H2) / H2), sp = Math.sin(ph), fade = sstep(1.7, 3.4, g * sp) * (z > H2 ? sstep(0.2, 0.27, rl) : 1), ring = z > H2 ? 0.3 * Math.exp(-(((rl - 0.17) / 0.028) ** 2)) : 0; if (fade <= 0) return mm * ring;
        const t = Math.log(Math.tan(clamp(ph, 0.02, 3.12) / 2)), a = Math.atan2(y, x) / SEC + 5, sec = Math.floor(a), f = a - sec - 0.5; let h = 0, near = 9;
        for (const [fc, sz, dt, o] of K) { const dx = (f - fc) * SEC, w = 0.5 * dg * sz; if (Math.abs(dx) > w * 1.5) continue; const u = t / dt + o, k = Math.floor(u); for (let i = k - 1; i <= k + 1; i++) { const q = hf(hash4(i, sec % 5 * 31 + Math.round(fc * 100), 3, seed)), s1 = 1 - 0.55 * v * q, d = hyp(dx + 0.12 * v * dg * (q - 0.5), (u - i - 0.5 + 0.25 * v * (q - 0.5)) * dt) / (w * s1); if (d < near) near = d; if (d >= 1) continue; h = Math.max(h, s1 * sz * (0.42 * (1 - d * d) ** 2 * (1 + d * d) + 0.58 * Math.pow(1 - sstep(0, 1, d * 1.15), e1))); } }
        const cg = 0.34 * dg, ga = f * SEC / cg, gi = Math.floor(ga), gb = t / cg + (gi & 1) * 0.5, gj = Math.floor(gb), q = hf(hash4(gi, gj, sec % 5, seed + 5)), gd = hyp(ga - gi - 0.5, gb - gj - 0.5) / (0.34 + 0.12 * q); if (gd < 1) h = Math.max(h, 0.17 * (0.6 + 0.6 * q) * (1 - gd * gd) ** 1.5 * sstep(1, 1.25, near));
        const gr = 0.1 * Math.exp(-(((0.5 - Math.abs(f)) * SEC / (dg * 0.13)) ** 2)) + 0.07 * Math.exp(-((f * SEC / (dg * 0.12)) ** 2)); return mm * ((h - gr * (near > 1 ? 1 : near) - 0.12) * fade * lerp(0.35, 1, sp) + ring); }; }
    case 'cracks': return crackNet(o, C);
    case 'basket': return basketWeave(o, C);
  }
  return null;
}
// cracks that begin at one spot, run on, branch at steep angles and thin out: small plates near the start, large ones and bare skin far away
const NETS = new Map();
function crackNet({ g, mm, c, v, st, seed, dir }, C) {
  const W = C.W, key = W.key + [g, v, st, seed, dir].join(), hit = NETS.get(key); let N = hit;
  if (!N) {
    const near = scatterC(W, Math.max(1.2, Math.min(g * 0.16, Math.sqrt(W.area) / 40)), seed + 70, 1), r = rng(seed * 13 + 5), q = [0, 0, 0], step = g * 0.16, cs = g * 0.6, S = [], grid = new Map(), kk = (a, b, d) => (a + 500) * 1000003 + (b + 500) * 1009 + d + 500, H = C.H;
    const cell = (p, cb) => { const a = Math.floor(p[0] / cs), b = Math.floor(p[1] / cs), d = Math.floor(p[2] / cs); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) { const l = grid.get(kk(a + i, b + j, d + k)); if (l) for (const e of l) cb(e); } };
    const onto = p => { near.q(p[0], p[1], p[2], q); const e = q[2]; if (e < 0) return null; const t = near.T[e] * 3, n = [W.N[t], W.N[t + 1], W.N[t + 2]], d = (p[0] - near.X[e]) * n[0] + (p[1] - near.Y[e]) * n[1] + (p[2] - near.Z[e]) * n[2]; return { p: [p[0] - n[0] * d, p[1] - n[1] * d, p[2] - n[2] * d], n }; };
    const flat = (d, n) => { const k = d[0] * n[0] + d[1] * n[1] + d[2] * n[2]; return unit3([d[0] - n[0] * k, d[1] - n[1] * k, d[2] - n[2] * k]); }, turn = (d, n, a) => { const b = [n[1] * d[2] - n[2] * d[1], n[2] * d[0] - n[0] * d[2], n[0] * d[1] - n[1] * d[0]], co = Math.cos(a), si = Math.sin(a); return [d[0] * co + b[0] * si, d[1] * co + b[1] * si, d[2] * co + b[2] * si]; };
    let id = 0; const run = (at, d, len, w, own) => { const me = ++id, L = [at], ws = []; let p = at, h = flat(d, at.n), go = 0, bend = 0, w0 = w, kink = r() < 0.5 ? -1 : 1; const T = []; while (go < len) { bend = bend * 0.6 + (0.1 + 0.3 * v) * (r() - 0.5); h = turn(h, p.n, bend); if (r() < 0.1 + 0.08 * v) { kink = -kink; h = turn(h, p.n, kink * (0.25 + 0.4 * r())); } if (st !== 1) h = flat([h[0], h[1], h[2] * (1 + 0.12 * (st - 1))], p.n); const nx = onto([p.p[0] + h[0] * step, p.p[1] + h[1] * step, p.p[2] + h[2] * step]); if (!nx || nx.p[2] < H * 0.03) break; h = flat(h, nx.n); let stop = null; if (go > (own ? step * 1.5 : g * 1.3)) cell(nx.p, e => { if (e.id === me && go - e.s < g * 1.5 || (e.id === own && go < g * 0.6)) return; const D = hyp(nx.p[0] - e.b[0], nx.p[1] - e.b[1], nx.p[2] - e.b[2]); if (D < step * 0.95 && (!stop || D < stop[0])) stop = [D, e]; }); T.push([p.p, stop ? stop[1].b : nx.p, go, nx.n, h]); go += step; L.push(nx); if (stop) { len = go * 2.5; break; } p = nx; }
      const out = []; for (const [a, b, s, n, hh] of T) { const e = { a, b, id: me, w: w0 * (0.35 + 0.65 * Math.pow(Math.max(0, 1 - s / len), 0.6)) * (0.85 + 0.3 * r()), w2: 0, n, h: hh, s }; if (S.length > 5000) break; S.push(e); out.push(e); const k = kk(Math.floor(b[0] / cs), Math.floor(b[1] / cs), Math.floor(b[2] / cs)); (grid.get(k) || grid.set(k, []).get(k)).push(e); } out.id = me; return out; };
    // the first spot: somewhere on the upper side, off the middle
    let o0 = null, best = -1e9; const a0 = dir + (r() - 0.5) * 0.5, zz = H * (0.55 + 0.18 * r()); for (let e = 0; e < near.n; e++) { const s = (near.X[e] * Math.cos(a0) + near.Y[e] * Math.sin(a0)) - 1.4 * Math.abs(near.Z[e] - zz); if (s > best) { best = s; o0 = e; } } if (o0 === null) return null; const O = onto([near.X[o0], near.Y[o0], near.Z[o0]]), D0 = flat([r() - 0.5, r() - 0.5, r() - 0.5], O.n), reach = Math.sqrt(W.area) * 0.62, far = e => hyp(e.b[0] - O.p[0], e.b[1] - O.p[1], e.b[2] - O.p[2]) / reach;
    const M = 4 + (r() < 0.5 ? 1 : 0); let L = []; for (let i = 0; i < M; i++) L.push(run(O, turn(D0, O.n, (i + 0.5 * (r() - 0.5)) / M * TAU), reach * (0.55 + 0.75 * r()), 1, 0));
    for (let lv = 1; lv <= 3; lv++) { const nw = []; for (const l of L) { let nx = g * (0.35 + 0.5 * r()), sd = r() < 0.5 ? -1 : 1; for (const e of l) { if (e.s < nx) continue; const f = far(e); nx = e.s + g * (0.55 + 0.9 * r() + 1.6 * f) * (lv > 1 ? 1.25 : 1); sd = r() < 0.75 ? -sd : sd; if (r() < f * (0.35 + 0.35 * lv)) continue; const at = onto(e.b); if (at) nw.push(run(at, turn(flat(e.h, at.n), at.n, sd * (1.05 + 0.6 * r())), g * (lv === 1 ? 2 + 3.2 * r() : 1 + 1.6 * r()) * (1.15 - 0.6 * Math.min(1, f)), 0.78 ** lv, e.id)); } } L = nw; }
    N = { S }; NETS.set(key, N); if (NETS.size > 8) NETS.delete(NETS.keys().next().value);
  }
  const S = N.S, w = g * (0.035 + 0.1 * (1 - c)), cs = Math.max(g * 0.3, w * 2.6), G = new Map(), kk = (a, b, d) => (a + 500) * 1000003 + (b + 500) * 1009 + d + 500; S.forEach((e, i) => { const lo = [0, 1, 2].map(k => Math.floor((Math.min(e.a[k], e.b[k]) - w * 2.6) / cs)), hi = [0, 1, 2].map(k => Math.floor((Math.max(e.a[k], e.b[k]) + w * 2.6) / cs)); for (let a = lo[0]; a <= hi[0]; a++) for (let b = lo[1]; b <= hi[1]; b++) for (let d = lo[2]; d <= hi[2]; d++) { const k = kk(a, b, d), l = G.get(k); if (l) l.push(i); else G.set(k, [i]); } });
  return (x, y, z) => { const l = G.get(kk(Math.floor(x / cs), Math.floor(y / cs), Math.floor(z / cs))); if (!l) return 0; let m = 0, lip = 0; for (const i of l) { const { a, b, w: ww } = S[i], ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], t = clamp(((x - a[0]) * ux + (y - a[1]) * uy + (z - a[2]) * uz) / (ux * ux + uy * uy + uz * uz || 1), 0, 1), d = hyp(x - a[0] - t * ux, y - a[1] - t * uy, z - a[2] - t * uz) / (w * (0.35 + 0.65 * ww)), k = Math.pow(ww, 0.7); if (d < 1) m = Math.max(m, k * (1 - d * d) ** 1.5); if (d < 2.5) lip = Math.max(lip, k * sstep(2.5, 1.2, d)); } return mm * (0.14 * lip - 1.14 * m); };
}
// a basket the way it is made: a small crossed start on the crown, a rope around it, then stakes that double as the wall widens
const PROF = new Map();
function profileOf(C) {
  const k = C.W.key; let v = PROF.get(k); if (v) return v; const n = 72, A = Array.from({ length: n }, () => [0, 0, 0]), q = [0, 0, 0], H2 = C.H / 2; let top = 0;
  for (let i = 0; i < C.W.n; i++) { C.W.pt(i, q); if (q[2] < 0.5) continue; const r = hyp(q[0], q[1]), b = A[Math.min(n - 1, Math.floor(Math.atan2(r / C.R, (q[2] - H2) / H2) / Math.PI * n))]; b[0] += r; b[1] += q[2]; b[2]++; top = Math.max(top, q[2]); }
  const L = [[0, top, 0]]; for (const b of A) if (b[2]) { const p = [b[0] / b[2], b[1] / b[2]], a = L[L.length - 1], d = hyp(p[0] - a[0], p[1] - a[1]); if (d > 1) L.push([p[0], p[1], a[2] + d]); }
  const at = (r, z) => { let m = 1e9, s = 0; for (let i = 1; i < L.length; i++) { const a = L[i - 1], b = L[i], u = b[0] - a[0], w = b[1] - a[1], t = clamp(((r - a[0]) * u + (z - a[1]) * w) / (u * u + w * w), 0, 1), d = (r - a[0] - t * u) ** 2 + (z - a[1] - t * w) ** 2; if (d < m) { m = d; s = a[2] + t * (b[2] - a[2]); } } return s; }, rad = s => { for (let i = 1; i < L.length; i++) if (L[i][2] >= s) return lerp(L[i - 1][0], L[i][0], (s - L[i - 1][2]) / (L[i][2] - L[i - 1][2])); return L[L.length - 1][0]; };
  v = { at, rad }; PROF.set(k, v); if (PROF.size > 8) PROF.delete(PROF.keys().next().value); return v;
}
function basketWeave({ g, mm, c, v, st, seed }, C) {
  const P = profileOf(C), e = 0.4 + 0.45 * c, pr = f => { const u = 1 - (2 * f - 1) ** 2; return u <= 0 ? 0 : Math.pow(u, e); }, h = g * 0.62 * st, nM = Math.max(8, Math.round(TAU * C.R * 0.95 / g / 8) * 8), rs = Math.max(g * 2.1, C.R * 0.24), rr = g * 0.36, s0 = rs + rr, RW = []; for (let i = 0; i < 400; i++) { const q = P.rad(s0 + (i + 0.5) * h); RW.push(nM / 2 ** clamp(Math.round(Math.log2(C.R * 0.95 / Math.max(1, q))), 0, 3)); } const L = g * 3.5;
  const strip = f => pr(clamp((f - 0.5) / 0.86 + 0.5, 0, 1));
  return (x, y, z) => { const rl = hyp(x, y), s = P.at(rl, z) + 0.22 * g * v * vnoise(x / L, y / L, z / L, seed), th = Math.atan2(y, x); let H;
    if (s < rs + rr) { const u = x / (g * 0.72) + 0.16 * v * vnoise(x / L, y / L, 1, seed + 1) + 100, w = y / (g * 0.72) + 100, iu = Math.floor(u), iw = Math.floor(w), o = Math.cos(Math.PI * (u - iu - 0.5)) , o2 = Math.cos(Math.PI * (w - iw - 0.5)), k = (iu + iw) & 1 ? 1 : -1; H = Math.max(strip(u - iu) * (0.55 + 0.42 * k * o2), strip(w - iw) * (0.55 - 0.42 * k * o)) * sstep(rs + rr * 0.1, rs - rr * 1.3, s); const d = (s - rs) / rr; if (Math.abs(d) < 1) { const n = Math.max(8, Math.round(TAU * rs / (g * 0.62))); H = Math.max(H, Math.pow(1 - d * d, 0.6) * (0.78 + 0.27 * Math.cos(th * n + d * 1.5))); } return mm * (H - 0.5); }
    const b = (s - s0) / h, ib = Math.min(398, Math.floor(b)), n = RW[ib], a = th / TAU * n + 0.18 * v * vnoise(x / L, y / L, z / L, seed + 2) + 1000, ia = Math.floor(a), fa = a - ia, fb = b - Math.floor(b), w = Math.cos(Math.PI * (fa - 0.5)) * ((ia + ib) & 1 ? 1 : -1), sw = 1 - 0.3 * v * hf(hash4(ib, 1, 1, seed)), cut = (RW[ib + 1] !== n ? sstep(1, 0.8, fb) : 1) * (ib && RW[ib - 1] !== n ? sstep(0, 0.2, fb) : 1), nb = n / TAU, W1 = Math.cos(Math.PI * (fa - 0.5));
    const V = pr(clamp((fa - 0.5) / 0.6 + 0.5, 0, 1)) * (0.62 - 0.3 * w) * cut, F = pr(clamp((fb - 0.5) / 0.96 + 0.5, 0, 1)) * (0.52 + 0.48 * w) * sw; return mm * (smax(V, F, 0.08) - 0.5); };
}
// a layer with its limits: from / to a height, and one side of the piece
function layer(p, q, C, salt) {
  const f = pattern(p[q], { g: Math.max(2, p[q + 'gap']), mm: p[q + 'mm'], c: clamp(p[q + 'char'], 0, 1), v: clamp(p[q + 'var'], 0, 1), st: clamp(p[q + 'stretch'], 0.3, 4), dir: (p[q + 'dir'] || 0) * Math.PI / 180, seed: (p.seed || 1) * 3 + salt }, C); if (!f) return null;
  const Rq = rng((p.seed || 1) * 5 + salt), Qw = Array.from({ length: 5 }, () => { const z = 1.6 * Rq() - 0.8, t = Rq() * TAU, s = Math.sqrt(1 - z * z), k = 1.5 + 1.1 * Rq(); return [s * Math.cos(t) * k, s * Math.sin(t) * k, z * k, Rq() * TAU]; }), lo = p[q + 'lo'], hi = p[q + 'hi'], fd = Math.max(0.02, p[q + 'fade']), sd = p[q + 'side'] || 0, cm = p[q + 'calm'] || 0, Lc = Math.max(12, C.R * 0.95), a = (p[q + 'dir'] || 0) * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), H = p.height; if (lo <= 0 && hi >= 1 && !sd && !cm) return f;
  return (x, y, z, nx, ny, nz) => { const h = z / H; let w = (lo <= 0 ? 1 : sstep(lo - fd, lo + fd, h)) * (hi >= 1 ? 1 : 1 - sstep(hi - fd, hi + fd, h)); if (sd) { const c = (x * ca + y * sa) / Math.max(8, C.R) + 0.18 * vnoise(x / 40, y / 40, z / 40, salt); w *= lerp(1, sstep(-0.32, 0.38, c + (0.5 - sd) * 0.6), Math.min(1, sd * 2)); } if (cm) { let n = 0; for (const [a, b, c, d] of Qw) n += Math.cos((a * x + b * y + c * z) / Lc + d); w *= lerp(1, 0.04 + 0.96 * sstep(-0.75, 0.85, n * 0.55 + 0.45 - 0.5 * cm), Math.min(1, cm * 1.5)); } return w > 0.002 ? w * f(x, y, z, nx, ny, nz) : 0; };
}
function skinOf(p, C) {
  const A = layer(p, 't1', C, 11), B = layer(p, 't2', C, 23), g = p.grainMm || 0, sd = (p.seed || 1) * 31; if (!A && !B && !g) return null;
  return (x, y, z, nx, ny, nz) => { let d = 0; if (A) d += A(x, y, z, nx, ny, nz); if (B) d += B(x, y, z, nx, ny, nz); if (g) d += g * (vnoise(x / 1.3, y / 1.3, z / 1.3, sd + 19) + 0.6 * vnoise(x / 3, y / 3, z / 3, sd + 20)); return d; };
}

// ---------- work by hand: touches placed on one spot, or drawn along a line, kept with the design ----------
// a touch: { t, pts: [[x, y, z, nx, ny, nz] ...], r, m, a }; points are in half widths / heights of the design, sizes in fired mm, a in degrees
const TOUCH = { press: 'Press in', pull: 'Pull out', pinch: 'Pinch', flat: 'Flatten', knife: 'Knife line', bite: 'Bite', rub: 'Rub smooth', patch: 'Texture here', pellet: 'Add clay', pierce: 'Pierce through' };
const unit3 = v => { const l = hyp(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const touchesOf = p => (Array.isArray(p.touches) ? p.touches : []).filter(t => t && TOUCH[t.t] && Array.isArray(t.pts) && t.pts.length && t.r > 0).slice(0, 60);
const bump = u => u >= 1 ? 0 : (1 - u * u) ** 2;
const reachOf = t => t.t === 'knife' ? t.r * 4 : t.t === 'bite' ? t.r * 1.75 : t.t === 'press' ? t.r * 1.5 : t.t === 'flat' ? t.r * 1.8 : t.t === 'pellet' ? t.r * 1.3 : t.r * 1.05;
// anchors in model units; settle(pt, normal, radius) puts each point back on the surface as it is now
function layTouch(p, t, k, settle, C) {
  const W = p.width / 2 * k, H = p.height * k, r = t.r * k, m = t.m * k, A = t.pts.map(q => { const n = unit3([q[3], q[4], q[5]]); return { n, c: settle([q[0] * W, q[1] * W, q[2] * H], n, r) }; }).filter(a => a.c); if (!A.length) return null;
  const n0 = A[0].n, ref = Math.abs(n0[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], e1 = unit3(cross3(ref, n0)), e2 = cross3(n0, e1), an = (t.a || 0) * Math.PI / 180, T = [0, 1, 2].map(i => e1[i] * Math.cos(an) + e2[i] * Math.sin(an)), Bi = cross3(n0, T);
  if (t.t === 'knife' && A.length === 1) { const c = A[0].c, L = r * 5; A.length = 0; for (let i = -3; i <= 3; i++) { const q = settle([0, 1, 2].map(e => c[e] + T[e] * L * i / 3 * 0.9), n0, r); if (q) A.push({ n: n0, c: q }); } }
  const rc = reachOf(t) * k, len = [0]; for (let i = 1; i < A.length; i++) len.push(len[i - 1] + hyp(...[0, 1, 2].map(e => A[i].c[e] - A[i - 1].c[e]))); const Lt = len[len.length - 1];
  const lo = [0, 1, 2].map(e => Math.min(...A.map(a => a.c[e])) - rc), hi = [0, 1, 2].map(e => Math.max(...A.map(a => a.c[e])) + rc), sd = Math.round(Math.abs(t.pts[0][0] * 971 + t.pts[0][2] * 577)) + 3, o = { d: 0, h: 0, s: 0, n: n0, c: null };
  const near = (x, y, z) => { // nearest place on the drawn line
    let bd = 1e18, bi = 0, bf = 0; if (A.length === 1) { const c = A[0].c; bd = (x - c[0]) ** 2 + (y - c[1]) ** 2 + (z - c[2]) ** 2; } else for (let i = 0; i + 1 < A.length; i++) { const a = A[i].c, b = A[i + 1].c, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], l2 = ux * ux + uy * uy + uz * uz || 1e-9, f = clamp(((x - a[0]) * ux + (y - a[1]) * uy + (z - a[2]) * uz) / l2, 0, 1), d = (x - a[0] - ux * f) ** 2 + (y - a[1] - uy * f) ** 2 + (z - a[2] - uz * f) ** 2; if (d < bd) { bd = d; bi = i; bf = f; } }
    const a = A[bi], b = A[Math.min(A.length - 1, bi + 1)], n = bf ? unit3([0, 1, 2].map(e => a.n[e] + (b.n[e] - a.n[e]) * bf)) : a.n, c = bf ? [0, 1, 2].map(e => a.c[e] + (b.c[e] - a.c[e]) * bf) : a.c; o.h = (x - c[0]) * n[0] + (y - c[1]) * n[1] + (z - c[2]) * n[2]; o.d = Math.sqrt(Math.max(0, bd - o.h * o.h)); o.n = n; o.c = c; o.s = bi < len.length - 1 ? len[bi] + (len[bi + 1] - len[bi]) * bf : len[bi]; return o; };
  // move(x, y, z): how far this spot moves along the touch's own direction. plane: the spot is cut down to a level instead
  const back = q => sstep(-1.25 * r - 2 * k, -0.6 * r, q.h); // the far side of a thin piece stays as it is
  const shape = {
    press: q => { const u = q.d / r; return (-m * bump(u) + 0.13 * m * Math.exp(-(((u - 1.04) / 0.17) ** 2))) * back(q); },
    pull: q => m * Math.pow(bump(q.d / r), 1.25) * back(q),
    pinch: (q, x, y, z) => { const c = q.c, dx = x - c[0], dy = y - c[1], dz = z - c[2], u = Math.abs(dx * T[0] + dy * T[1] + dz * T[2]) / r, b = Math.abs(dx * Bi[0] + dy * Bi[1] + dz * Bi[2]) / r, K = bump(u) * back(q); return (m * Math.exp(-((b / 0.2) ** 2)) - 0.45 * m * Math.exp(-(((b - 0.55) / 0.24) ** 2))) * K; },
    knife: (q, x, y, z) => { const w = r * 0.5, e = Lt > 0 ? sstep(0, Math.min(Lt * 0.3, r * 5), Math.min(q.s, Lt - q.s) + 0.02 * Lt) : 1, d = Math.abs(q.d + 0.16 * w * vnoise(x / (3 * k), y / (3 * k), z / (3 * k), sd)); return (-m * Math.pow(Math.max(0, 1 - d / w), 0.8) + 0.2 * m * Math.exp(-(((d - 1.45 * w) / (0.6 * w)) ** 2))) * e * sstep(-6 * r, -3 * r, q.h); },
  };
  if (t.t === 'patch') { const pt = pattern(t.tex || 'hammered', { g: Math.max(2, t.g || 10), mm: t.m, c: t.c == null ? 0.5 : t.c, v: 0.5, st: 1, seed: (p.seed || 1) * 7 + 41 }, C || { R: p.width / 2 }); shape.patch = (q, x, y, z) => { const w = sstep(1, 0.62, q.d / r) * back(q); return w && pt ? w * k * pt(x / k, y / k, z / k, q.n[0], q.n[1], q.n[2]) : 0; }; }
  if (t.t === 'pellet') shape.pellet = q => { const u = q.d / r; return u >= 1.25 ? 0 : m * (u < 1 ? Math.sqrt(1 - u * u * 0.97) : 0.173 * (1 - (u - 1) / 0.25) ** 2) * back(q); };
  const level = t.t === 'flat' ? q => q.h > -r * 1.6 ? -m + 5 * r * Math.max(0, q.d / r - 1) ** 2 : null : t.t === 'bite' ? (q, x, y, z) => {
    const c = q.c, dx = x - c[0], dy = y - c[1], dz = z - c[2], u = (dx * T[0] + dy * T[1] + dz * T[2]) / r, v = (dx * Bi[0] + dy * Bi[1] + dz * Bi[2]) / r; let best = 1e9; if (q.h < -r * 1.6) return null; // three overlapping scoops with the marks of teeth
    for (const [a, b, g, dp] of [[0, 0, 0.92, 1], [-0.62, 0.16, 0.7, 0.8], [0.6, 0.2, 0.72, 0.84]]) { const pu = u - a, pv = v - b, ro = hyp(pu, pv) / g, th = Math.atan2(pv, pu), tooth = 0.055 * Math.abs(Math.sin(th * 4.5 + a * 3)) * sstep(0.35, 0.85, ro), l = -m * dp + m * 1.45 * dp * Math.pow(ro + tooth * 1.6, 2.6); if (ro < 1.12 && l < best) best = l; }
    return best > 1e8 ? null : best + 0.34 * k * vnoise(x / (2.3 * k), y / (2.3 * k), z / (2.3 * k), sd) + 0.5 * k * vnoise(x / (7 * k), y / (7 * k), z / (7 * k), sd + 1); } : null;
  return { cuts: t.t === 'bite' || t.t === 'knife', lo, hi, near, shape: shape[t.t], level, r, m, rub: t.t === 'rub', w: q => bump(q.d / r * 0.9) * back(q), has: (x, y, z) => x > lo[0] && y > lo[1] && z > lo[2] && x < hi[0] && y < hi[1] && z < hi[2] };
}
function moveOf(L, t, q, x, y, z, k) { let d = 0; if (L.level) { const l = L.level(q, x, y, z); if (l !== null) { const s = 0.35 * k, e = q.h - l; d = e < -6 * s ? 0 : -s * Math.log(1 + Math.exp(Math.min(40, e / s))); if (t.t === 'flat') d += 0.12 * L.m * Math.exp(-(((q.h + L.m) / Math.max(k, L.m * 0.6)) ** 2)) * (e < 0 ? 1 : Math.max(0, 1 - e / L.m)) * sstep(0, -L.m * 0.5, e) * sstep(1.4 * L.r, 1.05 * L.r, q.d); } } else d = L.shape(q, x, y, z); return d; }
// turned forms: move the ring points
function touchForm(f) {
  const list = touchesOf(f.p).filter(t => t.t !== 'pierce'); if (!list.length) return f;
  const { NC, NR, k } = f, N = NC * NR, X = new Float64Array(N), Y = new Float64Array(N), Z = new Float64Array(N), keep = new Float32Array(NR), step = []; let Vb = null;
  for (let j = 0; j < NR; j++) for (let i = 0; i < NC; i++) { const id = j * NC + i; X[id] = f.cx[j] + f.rho[id] * Math.cos(f.phi[id]); Y[id] = f.cy[j] + f.rho[id] * Math.sin(f.phi[id]); Z[id] = f.z[j] + f.zo[id]; }
  { const q = [0, 1, 2, 3].map(e => Math.round(e * NC / 4)), L = [0]; for (let j = 1; j < NR; j++) { let s = 0; for (const i of q) { const a = j * NC + i % NC, b = a - NC; s += hyp(X[a] - X[b], Y[a] - Y[b], Z[a] - Z[b]) / 4; } L.push(L[j - 1] + s); } for (let j = 0; j < NR; j++) keep[j] = sstep(1 * k, 7 * k, L[j]) * (f.seat ? sstep(0.5 * k, 5 * k, L[NR - 1] - L[j]) : 1); } // the pour hole and the stem seat stay true
  const settle = (P, n, r) => { let b = 1e18, al = 0; const rr = (Math.max(2 * k, r * 0.22)) ** 2; let sw = 0, sa = 0; for (let id = 0; id < N; id++) { const dx = X[id] - P[0], dy = Y[id] - P[1], dz = Z[id] - P[2], h = dx * n[0] + dy * n[1] + dz * n[2], d2 = dx * dx + dy * dy + dz * dz, l2 = d2 - h * h, e = l2 + 0.2 * h * h; if (e < b) { b = e; al = h; } } for (let id = 0; id < N; id++) { const dx = X[id] - P[0], dy = Y[id] - P[1], dz = Z[id] - P[2], h = dx * n[0] + dy * n[1] + dz * n[2], l2 = dx * dx + dy * dy + dz * dz - h * h; if (l2 < rr && Math.abs(h - al) < r + 4 * k) { const w = 1 - l2 / rr; sw += w; sa += w * h; } } if (sw > 0) al = sa / sw; return [P[0] + n[0] * al, P[1] + n[1] * al, P[2] + n[2] * al]; };
  for (const t of list) {
    const L = layTouch(f.p, t, k, settle, f.C); if (!L) continue;
    if (L.rub) { const w = new Float32Array(N); for (let id = 0; id < N; id++) if (L.has(X[id], Y[id], Z[id])) w[id] = Math.min(1, 1.6 * L.w(L.near(X[id], Y[id], Z[id]))) * keep[Math.floor(id / NC)]; rubGrid(f, X, Y, Z, w, clamp(t.m, 0, 30)); continue; }
    const mv = new Float32Array(N), nn = new Float32Array(N * 3); for (let id = 0; id < N; id++) { if (!L.has(X[id], Y[id], Z[id])) continue; const q = L.near(X[id], Y[id], Z[id]); let d = moveOf(L, t, q, X[id], Y[id], Z[id], k); if (!d) continue; d *= keep[Math.floor(id / NC)]; mv[id] = d; nn[id * 3] = q.n[0]; nn[id * 3 + 1] = q.n[1]; nn[id * 3 + 2] = q.n[2]; }
    for (let id = 0; id < N; id++) if (mv[id]) { X[id] += nn[id * 3] * mv[id]; Y[id] += nn[id * 3 + 1] * mv[id]; Z[id] += nn[id * 3 + 2] * mv[id]; }
  }
  let zt = 0, ps = 0; const last = (NR - 1) * NC; for (let i = 0; i < NC; i++) ps -= f.z[NR - 1] + f.zo[last + i];
  for (let j = 0; j < NR; j++) for (let i = 0; i < NC; i++) { const id = j * NC + i, x = X[id] - f.cx[j], y = Y[id] - f.cy[j], zz = Math.max(j ? 0.02 * k : 0, Z[id]); if (Z[id] > zt) zt = Z[id]; f.rho[id] = hyp(x, y); f.phi[id] += wrapPi(Math.atan2(y, x) - f.phi[id]); f.zo[id] = zz - f.z[j]; }
  if (!f.seat) { for (let i = 0; i < NC; i++) ps += f.z[NR - 1] + f.zo[last + i]; let sx = 0, sy = 0; for (let i = 0; i < NC; i++) { sx += X[last + i]; sy += Y[last + i]; } if (Math.abs(ps) > 1e-6 && !(f.face && f.face[last])) { f.pole[2] += ps / NC; } }
  f.H = Math.max(zt, f.pole[2]); return f;
}
function rubGrid(f, X, Y, Z, w, mm) { // evens the surface out where w is 1: repeated averaging over the neighbours
  const { NC, NR, k } = f, N = NC * NR, hi = TAU * f.Wh / NC, hj = f.La / NR, r = clamp(Math.round(mm * 0.3 * k / hi), 1, NC >> 4), q = clamp(Math.round(mm * 0.3 * k / hj), 1, NR >> 4), t = new Float64Array(N), b = new Float64Array(N); let j0 = NR, j1 = 0; for (let j = 0; j < NR; j++) for (let i = 0; i < NC; i++) if (w[j * NC + i]) { j0 = Math.min(j0, j); j1 = Math.max(j1, j); } if (j0 > j1) return; const a0 = Math.max(0, j0 - q), a1 = Math.min(NR - 1, j1 + q);
  for (let it = 0; it < 3; it++) for (const A of [X, Y, Z]) {
    for (let j = a0; j <= a1; j++) { const o = j * NC; let s = 0; for (let i = -r; i <= r; i++) s += A[o + mod(i, NC)]; for (let i = 0; i < NC; i++) { t[o + i] = s / (2 * r + 1); s += A[o + (i + r + 1) % NC] - A[o + (i - r + NC) % NC]; } }
    for (let i = 0; i < NC; i++) for (let j = j0; j <= j1; j++) { const id = j * NC + i; if (!w[id]) continue; let s = 0, c = 0; for (let e = Math.max(a0, j - q); e <= Math.min(a1, j + q); e++) { s += t[e * NC + i]; c++; } b[id] = s / c; }
    for (let id = j0 * NC; id < (j1 + 1) * NC; id++) if (w[id]) A[id] += (b[id] - A[id]) * w[id];
  }
}
// free forms: the same touches on the open mesh (print mm)
function touchMesh(f, P) {
  const list = touchesOf(f.p).filter(t => t.t !== 'pierce'); if (!list.length) return; const k = f.k, n = P.length / 3; let LK = null;
  const settle = (Q, nn, r) => { // slide the anchor along its own direction to the nearest skin on that side
    let b = 1e18, al = 0; const rr = Math.max(2 * k, r * 0.22) ** 2; for (let i = 0; i < n; i++) { const dx = P[3 * i] - Q[0], dy = P[3 * i + 1] - Q[1], dz = P[3 * i + 2] - Q[2], h = dx * nn[0] + dy * nn[1] + dz * nn[2], d2 = dx * dx + dy * dy + dz * dz, e = d2 - 0.8 * h * h; if (e < b && f.N[3 * i] * nn[0] + f.N[3 * i + 1] * nn[1] + f.N[3 * i + 2] * nn[2] > 0) { b = e; al = h; } }
    let sw = 0, sa = 0; for (let i = 0; i < n; i++) { const dx = P[3 * i] - Q[0], dy = P[3 * i + 1] - Q[1], dz = P[3 * i + 2] - Q[2], h = dx * nn[0] + dy * nn[1] + dz * nn[2], l2 = dx * dx + dy * dy + dz * dz - h * h; if (l2 < rr && Math.abs(h - al) < r + 4 * k) { const w = 1 - l2 / rr; sw += w; sa += w * h; } } if (sw > 0) al = sa / sw; return [0, 1, 2].map(e => Q[e] + nn[e] * al); };
  for (const t of list) {
    const L = layTouch(f.p, t, k, settle, f.C); if (!L) continue; const id = [], w = [];
    for (let i = 0; i < n; i++) { const x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2]; if (z < k || !L.has(x, y, z)) continue; const q = L.near(x, y, z), kp = sstep(1 * k, 7 * k, z); if (L.rub) { const v = Math.min(1, 1.6 * L.w(q)) * kp; if (v > 0.004) { id.push(i); w.push(v); } continue; } const d = moveOf(L, t, q, x, y, z, k) * kp; if (d) { id.push(i); w.push(d * q.n[0], d * q.n[1], d * q.n[2]); } }
    if (!L.rub) { for (let e = 0; e < id.length; e++) for (let c = 0; c < 3; c++) P[3 * id[e] + c] += w[3 * e + c]; for (const i of id) if (P[3 * i + 2] < 0.1) P[3 * i + 2] = 0.1; continue; }
    LK = LK || links(f.I, n); const h = Math.sqrt(f.F.area / n), T = new Float32Array(id.length * 3), it = clamp(Math.round((clamp(t.m, 0, 30) * 0.32 / h) ** 2), 1, 160); for (let s = 0; s < it; s++) { for (let e = 0; e < id.length; e++) { const i = id[e], m = LK.c[i + 1] - LK.c[i]; let x = 0, y = 0, z = 0; for (let q = LK.c[i]; q < LK.c[i + 1]; q++) { const v = 3 * LK.L[q]; x += P[v]; y += P[v + 1]; z += P[v + 2]; } T[3 * e] = P[3 * i] + (x / m - P[3 * i]) * 0.6 * w[e]; T[3 * e + 1] = P[3 * i + 1] + (y / m - P[3 * i + 1]) * 0.6 * w[e]; T[3 * e + 2] = P[3 * i + 2] + (z / m - P[3 * i + 2]) * 0.6 * w[e]; } for (let e = 0; e < id.length; e++) for (let c = 0; c < 3; c++) P[3 * id[e] + c] = T[3 * e + c]; }
  }
}

// ---------- turned forms: the silhouette, its cross-section and its axis, on a fine grid ----------
const SECS = {
  circle: ['Round', () => 1], square: ['Square', a => 1 / Math.pow(Math.abs(Math.cos(a)) ** 5 + Math.abs(Math.sin(a)) ** 5, 1 / 5)], squircle: ['Soft square', a => 1 / Math.pow(Math.abs(Math.cos(a)) ** 3 + Math.abs(Math.sin(a)) ** 3, 1 / 3)],
  triangle: ['Triangle', a => polyR(a, 3, 5)], hexagon: ['Hexagon', a => polyR(a, 6, 14)], oval: ['Oval', a => 1 / hyp(Math.cos(a), Math.sin(a) / 0.62)], leaf: ['Leaf', a => 1 / Math.pow(Math.pow(Math.abs(Math.cos(a)), 1.25) + Math.pow(Math.abs(Math.sin(a)) / 0.55, 1.25), 1 / 1.25)],
  clover: ['Clover', a => 1 + 0.2 * Math.cos(3 * a)], quatre: ['Four petals', a => 1 + 0.17 * Math.cos(4 * a)], star: ['Star', a => 1 + 0.2 * Math.cos(5 * a) + 0.05 * Math.cos(10 * a)], bean: ['Bean', a => 1 - 0.36 * Math.exp(-((wrapPi(a - Math.PI) / 0.62) ** 2)) + 0.05 * Math.cos(2 * a)], drop: ['Drop', a => 0.82 + 0.42 * Math.exp(-((wrapPi(a) / 0.42) ** 2) * 0.9)], egg: ['Off-centre', a => 0.28 * Math.cos(a) + Math.sqrt(1 - 0.0784 * Math.sin(a) ** 2)],
};
function polyR(a, n, q) { let s = 0; for (let i = 0; i < n; i++) s += Math.pow(Math.max(0, Math.cos(a - i / n * TAU)), q); return Math.pow(s, -1 / q); }
const SEC = {}; for (const k in SECS) { let s = 0; for (let i = 0; i < 720; i++) s += SECS[k][1](i / 720 * TAU) / 720; SEC[k] = a => SECS[k][1](a) / s; }
function sectionOf(p) {
  const A = SEC[p.secA] || SEC.circle, M = SEC[p.secM] || SEC.circle, B = SEC[p.secB] || SEC.circle, w = p.secAmt == null ? 1 : p.secAmt; if (!w || A === SEC.circle && M === A && B === A) return null; const tw = p.twist * Math.PI / 180;
  return (th, t) => { const a = th - tw * t, v = t < 0.5 ? lerp(A(a), M(a), sstep(0.04, 0.5, t)) : lerp(M(a), B(a), sstep(0.5, 0.95, t)); return 1 + w * (v - 1); };
}
function axisOf(p, H) {
  let b = (p.bend || 0) * Math.PI / 180, s = p.sway || 0; if (!b && !s) return null; const N = 200, turn = (Math.abs(b) * 1.6 + Math.abs(s) * 1.5 * TAU * p.swayN) / H * p.width / 2, ok = Math.min(1, 0.8 / turn); b *= ok; s *= ok; // never tighter than the form is wide, or it would fold into itself
  const C = [[0, 0]], A = [0], ang = t => b * sstep(0, 1, t) * (0.4 + 0.6 * t) + s * 1.5 * Math.sin(TAU * p.swayN * t) * sstep(0, 0.2, t); for (let i = 1; i <= N; i++) { const a = ang((i - 0.5) / N); C.push([C[i - 1][0] + Math.sin(a) / N, C[i - 1][1] + Math.cos(a) / N]); A.push(ang(i / N)); }
  let zt = 0; for (const c of C) zt = Math.max(zt, c[1]); const L = H / Math.max(0.35, zt); for (const c of C) { c[0] *= L; c[1] *= L; } const d = (p.axisDir || 0) * Math.PI / 180, cd = Math.cos(d), sd = Math.sin(d);
  const at = t => { const q = clamp(t, 0, 1) * N, i = Math.min(N - 1, Math.floor(q)), f = q - i, a = lerp(A[i], A[i + 1], f), o = (t - clamp(t, 0, 1)) * H; return [lerp(C[i][0], C[i + 1][0], f) + Math.sin(a) * o, lerp(C[i][1], C[i + 1][1], f) + Math.cos(a) * o, a]; };
  return { fwd: (x, y, z) => { const u = x * cd + y * sd, v = -x * sd + y * cd, c = at(z / H), U = c[0] + u * Math.cos(c[2]), w = c[1] - u * Math.sin(c[2]); return [U * cd - v * sd, U * sd + v * cd, w]; },
    inv: (x, y, w) => { const U = x * cd + y * sd, v = -x * sd + y * cd; let b = 1e18, bi = 0; for (let i = 0; i <= N; i += 4) { const e = (C[i][0] - U) ** 2 + (C[i][1] - w) ** 2; if (e < b) { b = e; bi = i; } } let t = bi / N; for (let it = 0; it < 4; it++) { const c = at(t), al = (U - c[0]) * Math.sin(c[2]) + (w - c[1]) * Math.cos(c[2]); t = clamp(t + al / L * 0.9, -0.2, 1.3); } const c = at(t), u = (U - c[0]) * Math.cos(c[2]) - (w - c[1]) * Math.sin(c[2]); return [u * cd - v * sd, u * sd + v * cd, t * H]; } };
}
const classicP = p => { const q = {}; for (const k in FC.DEFAULTS) q[k] = p[k] === undefined ? FC.DEFAULTS[k] : p[k]; return q; };
// body on the grid, print mm: every row is a closed ring from the pour hole to the crown
function roundBody(p, NC, NR) {
  const f0 = FC.buildForm(classicP(p), NC, NR), sec = sectionOf(p); if (sec) { let m = 1e9; for (let j = 0; j < NR; j++) for (let i = 0; i < NC; i++) { f0.rho[j * NC + i] *= sec(i / NC * TAU, f0.ts[j]); if (!j) m = Math.min(m, f0.rho[i]); } const want = p.opening / 2 * f0.k; f0.baseMinR = m; f0.spareR = Math.min(want, m * 0.92); f0.spareClamped = want > m * 0.92; }
  let added = 0, before = 0; if (p.adapt) { const a = FC.analyze(f0); added = a.added; before = a.before; }
  const N = NC * NR, X = new Float64Array(N), Y = new Float64Array(N), Z = new Float64Array(N), ax = axisOf(p, p.height), k = f0.k, ctr = []; for (let j = 0; j < NR; j++) { const c = [f0.cx[j], f0.cy[j], f0.z[j]]; ctr.push(ax ? ax.fwd(c[0] / k, c[1] / k, c[2] / k).map(v => v * k) : c); for (let i = 0; i < NC; i++) { const id = j * NC + i; let x = f0.cx[j] + f0.rho[id] * Math.cos(f0.phi[id]), y = f0.cy[j] + f0.rho[id] * Math.sin(f0.phi[id]), z = f0.z[j]; if (ax && j) { const q = ax.fwd(x / k, y / k, z / k); x = q[0] * k; y = q[1] * k; z = q[2] * k; } X[id] = x; Y[id] = y; Z[id] = Math.max(j ? 0.05 : 0, z); } }
  const pole = ax ? ax.fwd(f0.pole[0] / k, f0.pole[1] / k, f0.pole[2] / k).map(v => v * k) : f0.pole.slice(); return { f0, X, Y, Z, ctr, pole, k, added, before };
}
let RWC = { k: '', v: null };
function roundW(p) { // the same coarse skin whatever the resolution, so a pattern never moves between preview and print
  const key = bodyKey(p) + !!p.adapt + (p.adapt ? [p.moldMode, p.moldParts, p.moldMax, p.seamMode, p.seamRotation].join() : ''); if (RWC.k === key) return RWC.v; const C = 128, R = 150, B = roundBody(p, C, R), P = new Float32Array((C * R + 1) * 3), I = [], k = B.k; for (let i = 0; i < C * R; i++) { P[3 * i] = B.X[i] / k; P[3 * i + 1] = B.Y[i] / k; P[3 * i + 2] = B.Z[i] / k; } for (let c = 0; c < 3; c++) P[3 * C * R + c] = B.pole[c] / k;
  for (let j = 0; j < R - 1; j++) for (let i = 0; i < C; i++) { const n = (i + 1) % C, a = j * C; I.push(a + i, a + n, a + C + n, a + i, a + C + n, a + C + i); } for (let i = 0; i < C; i++) I.push((R - 1) * C + i, (R - 1) * C + (i + 1) % C, C * R); RWC = { k: key, v: sampler(P, I, 'R' + key) }; return RWC.v;
}
function dimsOf(p) { const pr = FC.makeProfile(p), R = p.width / 2; let L = 0, a = [pr(0) * R, 0]; for (let i = 1; i <= 300; i++) { const b = [pr(i / 300) * R, i / 300 * p.height]; L += hyp(b[0] - a[0], b[1] - a[1]); a = b; } return [TAU * R * 1.06, L]; }
function gridFor(p, h, cap) { const [a, b] = dimsOf(p), hh = Math.max(h, Math.sqrt(a * b / cap)); return [clamp(Math.ceil(a / hh / 4) * 4, 120, 3200), clamp(Math.ceil(b / hh / 4) * 4, 120, 3600)]; }
function roundForm(p, NC, NR) {
  const B = roundBody(p, NC, NR), { f0, X, Y, Z, k } = B, N = NC * NR, D = new Float32Array(N), nx = new Float32Array(N), ny = new Float32Array(N), nz = new Float32Array(N), has = p.t1 !== 'none' || p.t2 !== 'none' || p.grainMm > 0 || touchesOf(p).some(t => t.t === 'patch'), C = has ? { W: roundW(p), R: p.width / 2, H: p.height } : null, sk = has ? skinOf(p, C) : null, La = dimsOf(p)[1];
  for (let j = 0; j < NR; j++) { const ja = Math.max(0, j - 1), jb = Math.min(NR - 1, j + 1), fade = sstep(1.5, 9, j / NR * La); for (let i = 0; i < NC; i++) {
    const id = j * NC + i, a = j * NC + (i + 1) % NC, b = j * NC + (i + NC - 1) % NC, c = jb * NC + i, d = ja * NC + i, ux = X[a] - X[b], uy = Y[a] - Y[b], uz = Z[a] - Z[b], vx = X[c] - X[d], vy = Y[c] - Y[d], vz = Z[c] - Z[d]; let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = hyp(x, y, z); if (l < 1e-9) { x = y = 0; z = 1; } else { x /= l; y /= l; z /= l; } nx[id] = x; ny[id] = y; nz[id] = z; if (sk && fade > 0) D[id] = fade * k * sk(X[id] / k, Y[id] / k, Z[id] / k, x, y, z); } }
  let pd = 0; if (sk) { for (let j = NR - 1; j >= 0; j--) { const e = sstep(0, Math.min(5, p.width * 0.05), (NR - j) / NR * La); if (e >= 1) break; let a = 0; for (let i = 0; i < NC; i++) a += D[j * NC + i]; a /= NC; if (j === NR - 1) pd = a; for (let i = 0; i < NC; i++) D[j * NC + i] = a + (D[j * NC + i] - a) * e; } }
  const rho = new Float64Array(N), phi = new Float64Array(N), zo = new Float64Array(N), rho0 = new Float64Array(N), phi0 = new Float64Array(N), zo0 = new Float64Array(N), cx = new Float64Array(NR), cy = new Float64Array(NR), z = new Float64Array(NR), S = new Float64Array(NR); let zt = 0;
  for (let j = 0; j < NR; j++) { const c = B.ctr[j]; cx[j] = c[0]; cy[j] = c[1]; z[j] = j ? c[2] : 0; S[j] = j / NR; for (let i = 0; i < NC; i++) { const id = j * NC + i, th = f0.phi[id]; let d = D[id]; const bx = X[id] - cx[j], by = Y[id] - cy[j], R1 = hyp(bx, by), inw = nx[id] * bx + ny[id] * by; if (inw * d < 0) { const hr = Math.abs(inw * d) / Math.max(1e-6, R1); if (hr > R1 * 0.45) d *= R1 * 0.45 / hr; }
    rho0[id] = R1; phi0[id] = th + wrapPi(Math.atan2(by, bx) - th); zo0[id] = Z[id] - z[j]; const px = bx + nx[id] * d, py = by + ny[id] * d, pz = Z[id] + nz[id] * d; rho[id] = hyp(px, py); phi[id] = phi0[id] + wrapPi(Math.atan2(py, px) - phi0[id]); zo[id] = Math.max(j ? 0.04 : 0, pz) - z[j]; if (pz > zt) zt = pz; } }
  const pole = [B.pole[0], B.pole[1], B.pole[2] + pd]; if (pole[2] > zt) zt = pole[2];
  const f = { eng: 2, p, kind: 'round', NC, NR, rho, phi, zo, rho0, phi0, zo0, cx, cy, z, k, H: zt, Wh: p.width / 2 * k, S, sCrest: 1, sLow: 0, La: La * k, pole, tilt: 0, seat: false, seatR: 0, baseMinR: f0.baseMinR, spareR: f0.spareR, spareClamped: f0.spareClamped, spareH: f0.spareH, C, added: B.added, before0: B.before, plain: !sk && !touchesOf(p).length && !axisOf(p, 1) };
  return touchForm(f);
}

// ---------- free forms: bodies described by a distance field, so they can branch, knot and open ----------
// label, note, slider names for [parts, thickness, spread, softness] with the range of parts
const FAMS = {
  stone: { label: 'Pierced stone', n: ['Bulges', 0, 6], thick: 'Bulge size', spread: 'Bulge spread', blend: 'Softness' },
  arp: { label: 'Biomorph', n: ['Limbs', 2, 9], thick: 'Limb size', spread: 'Reach', blend: 'Melting' },
  cairn: { label: 'Balanced stones', n: ['Stones', 2, 8], thick: 'Flatness', spread: 'Off balance', blend: 'Joint' },
  cut: { label: 'Cut stone', n: ['Cuts', 4, 30], thick: 'Depth of cuts', spread: 'Steepness', blend: 'Edge rounding' },
  bubbles: { label: 'Cluster', n: ['Cells', 6, 60], thick: 'Cell size', spread: 'Core size', blend: 'Crease' },
  crystal: { label: 'Crystals', n: ['Crystals', 1, 11], thick: 'Width', spread: 'Spread', blend: 'Edge rounding' },
  ring: { label: 'Standing rings', n: ['Rings', 1, 4], thick: 'Thickness', spread: 'Warp', blend: 'Joint' },
  knot: { label: 'Knot', n: ['Loops', 2, 7], thick: 'Thickness', spread: 'Openness', blend: 'Joint' },
  shell: { label: 'Spiral shell', n: ['Whorls', 2, 7], thick: 'Whorl size', spread: 'Slenderness', blend: 'Crease' },
  fan: { label: 'Fan shell', n: ['Ribs', 5, 30], thick: 'Fullness', spread: 'Rib depth', blend: 'Rib rounding' },
  cloud: { label: 'Cloud', n: ['Billows', 3, 12], thick: 'Billow size', spread: 'Height of the towers', blend: 'Softness' },
  spine: { label: 'Vertebrae', n: ['Vertebrae', 2, 9], thick: 'Core', spread: 'Wings', blend: 'Softness' },
  cage: { label: 'Open cage', n: ['Columns', 2, 6], thick: 'Thickness', spread: 'Belly', blend: 'Softness' },
  coral: { label: 'Branching', n: ['Tips', 3, 16], thick: 'Thickness', spread: 'Spread', blend: 'Softness' },
  flame: { label: 'Flames', n: ['Tongues', 2, 11], thick: 'Thickness', spread: 'Flare', blend: 'Softness' },
  ribbon: { label: 'Folded wall', n: ['Folds', 1, 7], thick: 'Thickness', spread: 'Fold depth', blend: 'Edge rounding' },
};
const cubic = (a, b, c, d, f) => b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
// a tube of changing radius along a curve; where the curve passes close to itself the passes melt together
function tube(curve, N, closed, bl) {
  const C = []; for (let i = 0; i < N; i++) C.push(curve(closed ? i / N : i / (N - 1)));
  const at = i => closed ? C[mod(i, N)] : i < 0 ? C[0].map((v, k) => 2 * v - C[1][k]) : i >= N ? C[N - 1].map((v, k) => 2 * v - C[N - 2][k]) : C[i], Q = []; for (let i = -2; i < N + 3; i++) Q.push(at(i)); const last = closed ? N - 1 : N - 1;
  let mx = [0, 0, 0], br = 0; for (const c of C) for (let k = 0; k < 3; k++) mx[k] += c[k] / N; for (const c of C) br = Math.max(br, hyp(c[0] - mx[0], c[1] - mx[1], c[2] - mx[2]) + c[3]);
  const X = Float64Array.from(C, c => c[0]), Y = Float64Array.from(C, c => c[1]), Z = Float64Array.from(C, c => c[2]), R = Float64Array.from(C, c => c[3]), D = new Float64Array(N);
  // every span as four cubics, so the nearest place can be found exactly between the samples
  const K = new Float64Array((last + 1) * 16); for (let j = 0; j <= last; j++) for (let k = 0; k < 4; k++) { const a = Q[j + 1][k], b = Q[j + 2][k], c = Q[Math.min(Q.length - 1, j + 3)][k], d = Q[Math.min(Q.length - 1, j + 4)][k], o = j * 16 + k * 4; K[o] = b; K[o + 1] = 0.5 * (c - a); K[o + 2] = 0.5 * (2 * a - 5 * b + 4 * c - d); K[o + 3] = 0.5 * (3 * (b - c) + d - a); }
  const GN = Math.ceil(N / 8), GS = []; for (let g = 0; g < GN; g++) { const e = C.slice(g * 8, g * 8 + 8), c = [0, 1, 2].map(k => e.reduce((a, q) => a + q[k], 0) / e.length); GS.push(...c, Math.max(...e.map(q => hyp(q[0] - c[0], q[1] - c[1], q[2] - c[2]) + q[3]))); } const GB = new Float64Array(GN);
  let lastU = 0; const refine = (x, y, z, i) => { let u = i; for (let it = 0; it < 5; it++) { const j = Math.min(closed ? N - 1 : N - 2, Math.max(0, Math.floor(u))), f = u - j, o = j * 16, ex = x - (K[o] + f * (K[o + 1] + f * (K[o + 2] + f * K[o + 3]))), ey = y - (K[o + 4] + f * (K[o + 5] + f * (K[o + 6] + f * K[o + 7]))), ez = z - (K[o + 8] + f * (K[o + 9] + f * (K[o + 10] + f * K[o + 11]))), d = Math.sqrt(ex * ex + ey * ey + ez * ez);
    if (it === 4) lastU = u; if (it === 4) return d - (K[o + 12] + f * (K[o + 13] + f * (K[o + 14] + f * K[o + 15]))); const tx = K[o + 1] + f * (2 * K[o + 2] + 3 * f * K[o + 3]), ty = K[o + 5] + f * (2 * K[o + 6] + 3 * f * K[o + 7]), tz = K[o + 9] + f * (2 * K[o + 10] + 3 * f * K[o + 11]), tr = K[o + 13] + f * (2 * K[o + 14] + 3 * f * K[o + 15]), T2 = tx * tx + ty * ty + tz * tz + 1e-9; u += clamp((ex * tx + ey * ty + ez * tz + tr * d) / Math.max(0.35 * T2, T2 - ex * (2 * K[o + 2] + 6 * f * K[o + 3]) - ey * (2 * K[o + 6] + 6 * f * K[o + 7]) - ez * (2 * K[o + 10] + 6 * f * K[o + 11])), -0.7, 0.7); if (!closed) u = clamp(u, 0, last); else if (u < 0) u += N; else if (u >= N) u -= N; } };
  const f = (x, y, z, lim) => {
    const far = hyp(x - mx[0], y - mx[1], z - mx[2]) - br; if (far > lim) return far;
    let m = 1e9, up = 1e9; for (let g = 0; g < GN; g++) { const dx = x - GS[4 * g], dy = y - GS[4 * g + 1], dz = z - GS[4 * g + 2], q = Math.sqrt(dx * dx + dy * dy + dz * dz); GB[g] = q - GS[4 * g + 3]; if (q < up) up = q; }
    for (let g = 0; g < GN; g++) { const e = Math.min(N, g * 8 + 8); if (GB[g] > Math.min(up, m) + bl + 4) { for (let i = g * 8; i < e; i++) D[i] = 1e9; continue; } for (let i = g * 8; i < e; i++) { const dx = x - X[i], dy = y - Y[i], dz = z - Z[i], d = Math.sqrt(dx * dx + dy * dy + dz * dz) - R[i]; D[i] = d; if (d < m) m = d; } } if (m > 60) return m;
    let o = 1e9, ou = 0; for (let i = 0; i < N; i++) { if (D[i] > m + bl + 4) continue; const a = i ? D[i - 1] : closed ? D[N - 1] : 1e9, b = i < N - 1 ? D[i + 1] : closed ? D[0] : 1e9; if (D[i] < a && D[i] <= b) { const v = refine(x, y, z, i); if (o > 1e8) { o = v; ou = lastU; } else { let du = Math.abs(lastU - ou); if (closed) du = Math.min(du, N - du); const q = bl * sstep(1, 10, du); if (v < o) ou = lastU; o = q > 0.01 ? smin(o, v, q) : Math.min(o, v); } } } return o > 1e8 ? m : o;
  };
  return f;
}
const ellip = (x, y, z, a, b, c) => { const k0 = Math.sqrt((x / a) ** 2 + (y / b) ** 2 + (z / c) ** 2), k1 = Math.sqrt((x / (a * a)) ** 2 + (y / (b * b)) ** 2 + (z / (c * c)) ** 2); return k1 < 1e-9 ? -Math.min(a, b, c) : k0 * (k0 - 1) / k1; };
const FAR = 1e9;
// every body: g(x, y, z), z = 0 is the ground; sizes follow the width and height asked for
const BODY = {
  stone(p, R, H, r) {
    const n = Math.round(p.fN), L = [], k = R * (0.35 + 0.9 * p.fBlend); for (let i = 0; i < n; i++) { const a = i * GOLD + r() * 1.4, z = H * (0.3 + 0.5 * (i + 0.5) / n + 0.12 * (r() - 0.5)), q = R * (0.25 + 0.5 * p.fThick) * (1 - 0.5 * p.fVar * r()), o = R * (0.35 + 0.55 * p.fSpread); L.push([Math.cos(a) * o, Math.sin(a) * o, z, q, q * (0.9 + 0.4 * r())]); }
    const m = n ? 0.74 : 1; return (x, y, z) => { const q = Math.abs((z - H * 0.47) / (H * 0.56)); let d = ellip(x, y, z - H * 0.47, R * m, R * m, H * 0.56) * (1 + 0.05 * q); for (const b of L) d = smin(d, ellip(x - b[0], y - b[1], z - b[2], b[3], b[3], b[4]), k); return d; };
  },
  arp(p, R, H, r) {
    const n = Math.round(p.fN), B = [[0, 0, H * 0.24, R * (0.5 + 0.25 * p.fThick), 1]], k = Math.min(R, H * 0.6) * (0.25 + 1.1 * p.fBlend); let az = r() * TAU;
    for (let i = 1; i <= n; i++) { const t = i / n, q = B[Math.max(0, i - 1 - Math.floor(r() * 2))]; az += GOLD * (0.7 + 0.6 * r()); const rr = R * (0.18 + 0.36 * p.fThick) * (1 - 0.4 * t) * (1 + p.fVar * (r() - 0.5)), o = R * p.fSpread * (0.55 + 0.6 * r()); B.push([clamp(q[0] * 0.4 + Math.cos(az) * o, -R, R), clamp(q[1] * 0.4 + Math.sin(az) * o, -R, R), H * (0.28 + 0.62 * t), rr, 1 + 0.5 * p.fVar * (r() - 0.3)]); }
    const seg = B.slice(1).map((b, i) => { let a = B[0], bd = 1e9; for (let j = 0; j <= i; j++) { const d = hyp(B[j][0] - b[0], B[j][1] - b[1], (B[j][2] - b[2]) * 1.2); if (d < bd) { bd = d; a = B[j]; } } const m = [0, 1, 2].map(e => (a[e] + b[e]) / 2); return [...m, bd * 0.36, Math.min(a[3], b[3]) * 0.6]; });
    return (x, y, z) => { let d = FAR; for (const b of B) { const v = ellip(x - b[0], y - b[1], z - b[2], b[3], b[3], b[3] * b[4]); d = d > 1e8 ? v : smin(d, v, k); } for (const s of seg) d = smin(d, hyp(x - s[0], y - s[1], z - s[2]) - s[4], k); return d; };
  },
  cairn(p, R, H, r) {
    const n = Math.round(p.fN), h = [], B = []; let s = 0; for (let i = 0; i < n; i++) { const v = 1 + p.fVar * 1.3 * (r() - 0.5); h.push(v); s += v; } let z = 0, cx = 0, cy = 0; const lap = 0.13;
    for (let i = 0; i < n; i++) { const hh = h[i] / s * H * (1 + lap * 2), t = i / Math.max(1, n - 1), rr = clamp(R * (1 - 0.42 * t) * (1 + p.fVar * 0.8 * (r() - 0.55)), hh * 0.42, R), a = r() * TAU, o = i ? R * 0.42 * p.fSpread * (0.4 + r()) : 0; cx = cx * 0.45 + Math.cos(a) * o; cy = cy * 0.45 + Math.sin(a) * o; const e = 1 + 0.35 * p.fVar * (r() - 0.5), tl = 0.3 * p.fVar * (r() - 0.5), b = r() * TAU; B.push({ c: [cx, cy, z + hh / 2], a: rr * e, b: rr / e, h: hh / 2 * (1.02), ca: Math.cos(b), sa: Math.sin(b), t: tl, q: 2 + 1.6 * p.fThick }); z += hh * (1 - lap * 1.6); }
    const k = 6 + 40 * p.fBlend * p.fBlend, sz = H / (z + 0.001) * 0.99; return (x, y, z0) => { const zz = z0 / sz; let d = FAR; for (const b of B) { const X = x - b.c[0], Y = y - b.c[1], u = X * b.ca + Y * b.sa, v = -X * b.sa + Y * b.ca, w = zz - b.c[2] - u * b.t, q = b.q, A = Math.sqrt(u * u / (b.a * b.a) + v * v / (b.b * b.b)), C = Math.abs(w) / b.h, L = Math.pow(Math.pow(A, q) + Math.pow(C, q), 1 / q), g = Math.pow(Math.max(1e-9, L), 1 - q) * hyp(Math.pow(A, q - 1) / Math.min(b.a, b.b), Math.pow(C, q - 1) / b.h), e = L < 0.05 ? -b.h * 0.9 : (L - 1) / Math.max(g, 0.25 / Math.max(b.a, b.b)); d = d > 1e8 ? e : smin(d, e, k); } return d; };
  },
  cut(p, R, H, r) {
    const n = Math.round(p.fN), L = [], k = 1.5 + 30 * p.fBlend * p.fBlend; for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, z = lerp(-0.25, 0.97, t) * (0.35 + 0.65 * p.fSpread) + 0.25 * p.fVar * (r() - 0.5), a = i * GOLD + p.fVar * 1.6 * (r() - 0.5), zz = clamp(z, -0.35, 0.98), s = Math.sqrt(1 - zz * zz), N = [s * Math.cos(a), s * Math.sin(a), zz], sup = hyp(N[0] * R, N[1] * R, N[2] * H * 0.55); L.push([...N, sup * (1 - (0.12 + 0.34 * p.fThick) * (1 - 0.7 * p.fVar * r()))]); }
    return (x, y, z) => { const w = z - H * 0.46; let d = ellip(x, y, w, R * 1.05, R * 1.05, H * 0.58); for (const q of L) d = smax(d, q[0] * x + q[1] * y + q[2] * w - q[3], k); return d; };
  },
  bubbles(p, R, H, r) {
    const n = Math.round(p.fN), c = 0.35 + 0.45 * p.fSpread, B = [], k = 2 + 34 * p.fBlend * p.fBlend, s0 = (0.32 + 0.75 * p.fThick) * Math.sqrt(12 / n) * Math.min(R, H * 0.6); for (let i = 0; i < n; i++) { const z = 1 - 1.75 * (i + 0.5) / n, a = i * GOLD + 0.5 * p.fVar * r(), s = Math.sqrt(1 - z * z), q = clamp(s0 * (1 + 1.3 * p.fVar * (r() - 0.55)), 9, R * 0.8), e = R * c, f = H * 0.5 * c; B.push([s * Math.cos(a) * e, s * Math.sin(a) * e, H * 0.47 + z * f, q]); }
    return (x, y, z) => { let d = ellip(x, y, z - H * 0.47, R * c, R * c, H * 0.5 * c); for (const b of B) d = smin(d, hyp(x - b[0], y - b[1], z - b[2]) - b[3], k); return d; };
  },
  crystal(p, R, H, r) {
    const n = Math.round(p.fN), B = [], k = 0.8 + 16 * p.fBlend * p.fBlend; for (let i = 0; i < n; i++) { const t = i / Math.max(1, n), out = i ? (0.16 + 0.75 * p.fSpread * (0.45 + 0.7 * r())) : 0.05 * p.fVar, a = i * GOLD + r() * 0.8, A = [Math.sin(out) * Math.cos(a), Math.sin(out) * Math.sin(a), Math.cos(out)], u0 = Math.abs(A[2]) < 0.95 ? [-A[1], A[0], 0] : [1, 0, -A[0] / A[2]], l = hyp(...u0), U = u0.map(v => v / l), V = [A[1] * U[2] - A[2] * U[1], A[2] * U[0] - A[0] * U[2], A[0] * U[1] - A[1] * U[0]], w = Math.min(R, H * 0.5) * (0.2 + 0.42 * p.fThick) * (1 - 0.45 * t * p.fVar - 0.25 * t) * (i ? 0.72 + 0.3 * r() : 1), len = H * (i ? (0.9 - 0.5 * t * (0.4 + p.fVar)) * (0.75 + 0.3 * r()) : 1), F = [], T = []; for (let e = 0; e < 6; e++) { const b = e / 6 * TAU, f = 1 - 0.28 * p.fVar * r(); F.push([Math.cos(b), Math.sin(b), w * f]); T.push(0.55 + 0.4 * r() * p.fVar); } B.push({ A, U, V, len, w, F, T, o: [Math.cos(a) * w * 0.35 * (i ? 1 : 0), Math.sin(a) * w * 0.35 * (i ? 1 : 0)] }); }
    return (x, y, z) => { let d = FAR; for (const b of B) { const X = x - b.o[0], Y = y - b.o[1], a = X * b.A[0] + Y * b.A[1] + z * b.A[2], u = X * b.U[0] + Y * b.U[1] + z * b.U[2], v = X * b.V[0] + Y * b.V[1] + z * b.V[2]; if (hyp(u, v) - b.w * 1.2 > Math.min(d, 60) + k) continue; let e = -a - b.w; for (let i = 0; i < 6; i++) { const q = b.F[i], s = u * q[0] + v * q[1]; e = smax(e, s - q[2], k); const c = b.T[i], h = hyp(1, c); e = smax(e, (s * 1 + (a - b.len) * c) / h, k); } d = d > 1e8 ? e : smin(d, e, k * 0.8 + 1); } return d; };
  },
  ring(p, R, H, r) {
    const n = Math.round(p.fN), T = Math.min(R, H * 0.5) * (0.12 + 0.34 * p.fThick), k = 4 + 60 * p.fBlend, F = []; for (let i = 0; i < n; i++) { const s = 1 - 0.2 * i * (0.4 + p.fVar), t = T * (1 - 0.12 * i), a = i * Math.PI / n + (i ? 0.4 * p.fVar * (r() - 0.5) : 0), A = (R - t) * s, B = (H * s) / 2 - t, w = p.fSpread * R * 0.75, ph = r() * TAU, sq = 1 - 0.15 * p.fVar * r(); F.push(tube(u => { const f = u * TAU, x = Math.sin(f) * A * (1 + 0.16 * p.fVar * Math.sin(f * 2 + ph)), y = w * Math.sin(2 * f) * 0.7, z = t * 0.72 + B - Math.cos(f) * B * sq, th = t * (1 + 0.35 * Math.cos(f) + 0.3 * p.fVar * Math.sin(f + ph)); return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), z, th]; }, 72, true, k)); }
    return (x, y, z) => { let d = FAR; for (const f of F) { const v = f(x, y, z, Math.min(d, 1e3) + k); d = d > 1e8 ? v : smin(d, v, k); } return d; };
  },
  knot(p, R, H, r) {
    const q = Math.round(p.fN), a = q % 2 ? 2 : q % 3 ? 3 : 5, s = Math.min(R, H / 2), T = s * (0.1 + 0.3 * p.fThick) * (a > 2 ? 0.72 : 1), k = 2 + 34 * p.fBlend, o = 0.22 + 0.3 * p.fSpread, m = 1 + o, ph = r() * TAU, f = tube(u => { const t = u * TAU, c = Math.cos(q * t + 0.5), rr = (1 + o * c) / m, e = a * t + ph * 0 + Math.PI / 2; return [rr * Math.cos(e) * (R - T), o / m * Math.sin(q * t + 0.5) * (R - T) * 1.15, H / 2 + rr * Math.sin(e) * (H / 2 - T * 0.9), T * (1 + 0.4 * p.fVar * Math.cos(t + ph))]; }, 170, true, k); return (x, y, z) => f(x, y, z, 1e3);
  },
  shell(p, R, H, r) {
    const n = Math.round(p.fN), w = lerp(0.55, 0.82, p.fSpread), T = (1 - w) * (0.62 + 0.5 * p.fThick), b = -Math.log(w), k = 2 + 30 * p.fBlend, z0 = T * 0.55, S = R / (T * 1.95), dir = r() < 0.15 ? -1 : 1, o = r() * TAU, f = tube(u => { const e = -0.25 + (n + 0.4) * u, s = Math.exp(-b * Math.max(e, -0.3)), open = sstep(0.4, -0.3, e), rr = T * s * (1 + 0.28 * open) * Math.min(1, 0.55 + 0.6 * sstep(1.02, 0.85, u)); return [Math.cos(dir * e * TAU + o) * T * 0.92 * s * S, Math.sin(dir * e * TAU + o) * T * 0.92 * s * S, (z0 + 1 - s) * H / (1 + z0), rr * (S * 0.62 + 0.38 * H / (1 + z0))]; }, Math.max(60, n * 30), false, k); return (x, y, z) => f(x, y, z, 1e3);
  },
  spine(p, R, H, r) {
    const n = Math.round(p.fN), U = H / n, k = U * (0.18 + 0.75 * p.fBlend), W = Math.round(2 + 2 * p.fVar + r()), B = [], c = R * (0.16 + 0.36 * p.fThick), st = (0.25 + 0.6 * r()) * (r() < 0.5 ? -1 : 1); for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, e = (0.72 + 0.35 * Math.sin(Math.PI * (t * 0.85 + 0.1))) * (1 - 0.25 * t); for (let j = 0; j < W; j++) { const a = i * st + j / W * TAU, l = R * (0.3 + 0.62 * p.fSpread) * e; B.push([Math.cos(a), Math.sin(a), U * (i + 0.52), l * 0.5, l * 0.58, U * 0.42, U * 0.32, 0.45 * (r() * p.fVar)]); } }
    return (x, y, z) => { const q = z / U, b = 1 + 0.2 * Math.cos(q * TAU); let d = (hyp(x, y) - c * b * (1 - 0.25 * z / H)) * 0.9; d = smax(d, z - H * 0.985, c * 0.8); for (const w of B) { if (Math.abs(z - w[2]) > U * 1.6) continue; const u = x * w[0] + y * w[1], v = -x * w[1] + y * w[0]; d = smin(d, ellip(u - w[3], v, z - w[2] - (u - w[3]) * w[7], w[4], w[5], w[6]), k); } return d; };
  },
  cage(p, R, H, r) {
    const n = Math.round(p.fN), s = Math.min(R, H * 0.5), T = s * (0.13 + 0.26 * p.fThick) * (n > 4 ? 0.8 : 1), k = T * (0.6 + 2.2 * p.fBlend), F = [], e = 1.15 - 0.55 * p.fSpread; for (let i = 0; i < n; i++) { const a = i / n * TAU + p.fVar * 0.5 * (r() - 0.5), bz = 0.5 + 0.22 * p.fVar * (r() - 0.5), tt = 1 + 0.5 * p.fVar * (r() - 0.5); F.push(tube(u => { const v = Math.pow(u, Math.log(0.5) / Math.log(bz)), q = (R - T) * Math.pow(Math.sin(Math.PI * clamp(v, 0, 1)), e); return [Math.cos(a) * q, Math.sin(a) * q, T * 0.5 + u * (H - T * 1.7), T * tt * (1 + 0.25 * Math.cos(TAU * u))]; }, 40, false, k * 0.5)); }
    return (x, y, z) => { let d = FAR; for (const f of F) { const v = f(x, y, z, Math.min(d, 1e3) + k); d = d > 1e8 ? v : smin(d, v, k); } return d; };
  },
  // two valves standing on their hinge; ribs open from the beak to the rim, growth lines cross them
  fan(p, R, H, r) {
    const n = Math.round(p.fN), T = Math.min(R, H * 0.5) * (0.3 + 0.36 * p.fThick), v = p.fVar, Z0 = H * 0.055, A = 1.16, h = v * 0.16 * (r() < 0.5 ? -1 : 1), am = T * (0.03 + 0.13 * p.fSpread), sq = 1.7 - 1.05 * p.fBlend, L = []; let z = 0.32; while (z < 0.99) { L.push([z, 0.4 + 0.6 * r()]); z += (0.05 + 0.1 * (1 - z)) * (0.7 + 0.8 * r()); }
    const W = Array.from({ length: n + 1 }, (_, i) => i / n + (i && i < n ? 0.35 * v * (r() - 0.5) / n : 0)); // ribs of slightly different width
    const val = (x, y, z) => {
      const X = x / R - h * sstep(0.1, 1, z / H) * 0.5, Zz = (z - Z0) / (H - Z0), rho = hyp(X, Zz * 1.9), th = Math.atan2(X, Math.max(-0.35, Zz) * 1.9), u = clamp((th + A) / (2 * A), 0, 1); let i = Math.min(n - 1, Math.floor(u * n)); while (i > 0 && u < W[i]) i--; while (i < n - 1 && u > W[i + 1]) i++; const f = clamp((u - W[i]) / (W[i + 1] - W[i]), 0, 1), rb = Math.pow(Math.max(0, Math.sin(Math.PI * f)), sq);
      const fl = sstep(0.02, 0.09, u) * sstep(0.98, 0.91, u), a = clamp(th / A, -1.2, 1.2), rim = (1.9 - 0.75 * a * a * Math.abs(a)) * (1 - 0.13 * sstep(0.75, 1, Math.abs(a))) * (1 + 0.02 * fl * (rb - 0.5) * (0.5 + p.fSpread)), q = rho / rim, qq = Math.min(q, 1.4); let gr = 0; for (const [e, w] of L) gr += w * sstep(e - 0.012, e, qq) * sstep(e + 0.055, e + 0.004, qq);
      const beak = 1 + 0.12 * Math.exp(-(((qq - 0.22) / 0.2) ** 2)), t = T * beak * (0.45 + 0.55 * sstep(0, 0.42, qq)) + am * fl * (rb - 0.45) * sstep(0.05, 0.5, qq) + T * 0.018 * gr * fl; return Math.pow(Math.pow(q, 2.7) + Math.pow(Math.abs(y) / t, 2.1), 1 / 2.35) - 1; };
    const e = 0.8, ear = (x, y, z) => ellip(x, y, z - H * 0.1, R * 0.52, T * 0.42, H * 0.1);
    return (x, y, z) => { if (Math.abs(y) > T * 2.4 || z < -H * 0.25) return Math.max(Math.abs(y) - T * 1.6, -z - H * 0.2, 4); const c = val(x, y, z), g = hyp(val(x + e, y, z) - c, val(x, y + e, z) - c, val(x, y, z + e) - c) / e, d = clamp(c * 0.8 / Math.max(g, 0.45 / Math.max(R, H)), -T, Math.max(4, Math.abs(y) - T * 0.8, c * R * 0.35)); return smin(d, ear(x, y, z), T * 0.35); };
  },
  // a flat underside and heaps of billows: big ones first, smaller ones grow out of their upper sides
  cloud(p, R, H, r) {
    const n = Math.round(p.fN), v = p.fVar, k0 = Math.min(R, H * 0.6), k = k0 * (0.03 + 0.3 * p.fBlend * p.fBlend + 0.05 * p.fBlend), B = [], top = 0.25 + 0.6 * p.fSpread, pk = (r() - 0.5) * 0.7 * (0.4 + v);
    for (let i = 0; i < n; i++) { const u = n < 2 ? 0 : Math.sin(Math.PI / 2 * (2 * i / (n - 1) - 1) * 0.86) / Math.sin(Math.PI * 0.43), e = Math.sqrt(Math.max(0, 1 - ((u - pk) / (1 + Math.abs(pk))) ** 2)), q = k0 * (0.3 + 0.26 * p.fThick) * (0.5 + 0.65 * e) * (1 + 0.5 * v * (r() - 0.5)), y = (i % 2 ? 1 : -1) * R * 0.12 * (0.5 + 0.8 * r()) * (0.4 + e); B.push([u * (R - q * 0.7), y, q * 0.62, q, 0]); const up = Math.round(2.6 * e * top * (0.7 + 0.5 * r()) + 0.2); let a = B[B.length - 1]; for (let j = 0; j < up; j++) { const s = a[3] * (0.97 - 0.16 * j - 0.2 * v * r()); a = [a[0] + (pk * R - a[0]) * 0.2 + a[3] * 0.7 * (r() - 0.5), a[1] * 0.4 + a[3] * 0.2 * (r() - 0.5), a[2] + a[3] * (0.75 + 0.35 * p.fSpread), s, 0]; B.push(a); } }
    const M = B.length; for (let i = 0; i < M; i++) { const b = B[i], m = 3 + Math.round(1.5 * r() + 2 * v); for (let j = 0; j < m; j++) { const el = lerp(-0.15, Math.PI + 0.15, (j + 0.25 + 0.5 * r()) / m), q = b[3] * (0.42 + 0.26 * r()), d = b[3] * 0.72; B.push([b[0] + Math.cos(el) * d, b[1] * 0.6 + b[3] * 0.24 * (r() - 0.5), b[2] + Math.sin(el) * d, q, 1]); } for (const f of [-1, 1]) if (r() < 0.75) { const a = r() * TAU, d = b[3] * 0.34, q = b[3] * (0.5 + 0.2 * r()); B.push([b[0] + Math.cos(a) * d, b[1] + f * b[3] * 0.6, b[2] + Math.sin(a) * d + b[3] * 0.12, q, 1]); } }
    const zt = Math.max(...B.map(b => b[2] + b[3])), sz = H / zt; return (x, y, z0) => { const z = z0 / sz; let d = FAR; for (const b of B) { const w = hyp(x - b[0], y - b[1], z - b[2]) - b[3], q = b[4] ? k * 0.6 : k; if (d > 1e8) d = w; else if (w < d + q) d = smin(d, w, q); } return d * Math.min(1, sz); };
  },
  coral(p, R, H, r) { if (p.fTaper > 0) return branches(p, R, H, r);
    const n = Math.round(p.fN), s = Math.min(R, H * 0.5), T = s * (0.07 + 0.17 * p.fThick) * Math.pow(8 / Math.max(5, n), 0.45), k = T * (0.25 + 1.3 * p.fBlend), F = [], tips = []; for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, a = i * GOLD + 0.7 * r(), o = Math.sqrt(t) * (R - T) * (0.55 + 0.5 * p.fSpread); tips.push([Math.cos(a) * o, Math.sin(a) * o, (H - T) * (1 - 0.4 * t * t - 0.4 * p.fVar * r()), T * (0.72 + 0.35 * r())]); }
    tips.forEach((q, i) => { const j = r(), m = [q[0] * (0.75 + 0.6 * j), q[1] * (0.75 + 0.6 * j), q[2] * (0.22 + 0.2 * r())], w = r() * TAU; F.push(tube(u => { const a = (1 - u) * (1 - u), b = 2 * u * (1 - u), c = u * u, l = Math.sin(Math.PI * u) * T * 0.7 * p.fVar; return [b * m[0] + c * q[0] + l * Math.cos(w + u * 5), b * m[1] + c * q[1] + l * Math.sin(w + u * 5), T * 0.6 + b * m[2] + c * q[2] - T * 0.6 * c, T * (1.4 - 1.05 * Math.min(1, u * 1.5)) * (1 - 0) + q[3] * Math.min(1, u * 1.5) * (0.85 + 0.25 * u)]; }, 22, false, 3)); });
    return (x, y, z) => { let d = FAR; for (const f of F) { const v = f(x, y, z, Math.min(d, 1e3) + k); d = d > 1e8 ? v : smin(d, v, k); } return d; };
  },
  flame(p, R, H, r) {
    const n = Math.round(p.fN), s = Math.min(R, H * 0.45), T = s * (0.14 + 0.36 * p.fThick) * Math.pow(5 / Math.max(3, n), 0.45), k = T * (0.06 + 0.8 * p.fBlend), F = [], sw = r() < 0.5 ? -1.1 : 1.1; for (let i = 0; i < n; i++) { const t = i / Math.max(1, n - 1), a = i / n * TAU * (n > 6 ? 2.38 : 1) + 0.5 * p.fVar * (r() - 0.5), h = H * (1 - 0.5 * p.fVar * r() - 0.22 * t), o = (R - T * 0.6) * (0.45 + 0.35 * r()), fl = (R - T * 0.5) * p.fSpread * (0.6 + 0.4 * r()), w = r() * TAU, cu = sw * (0.5 + 0.9 * p.fVar * r()); F.push(tube(u => { const q = o * Math.sin(Math.PI * Math.min(1, u * 1.1 + 0.08)) + fl * u * u, b = a + cu * u * u + 0.25 * Math.sin(u * 5 + w), tp = 1 - Math.pow(u, 2); return [Math.cos(b) * q, Math.sin(b) * q, T * 0.5 + u * (h - T * 0.55), T * (0.17 + 0.83 * tp)]; }, 40, false, 3)); }
    return (x, y, z) => { let d = FAR; for (const f of F) { const v = f(x, y, z, Math.min(d, 1e3) + k); d = d > 1e8 ? v : smin(d, v, k); } return d; };
  },
  ribbon(p, R, H, r) {
    const n = Math.round(p.fN), T = R * (0.08 + 0.2 * p.fThick) * (n > 4 ? 0.8 : 1), A = R * (0.15 + 0.75 * p.fSpread), k = T * (0.4 + 1.5 * p.fBlend), ph = r() * TAU, p1 = r() * TAU, f = tube(u => { const v = 2 * u - 1; return [v * (R - T), A * Math.sin(Math.PI * n * v * 0.5 + (n % 2 ? 0 : Math.PI / 2) + 0) * (1 + 0.35 * p.fVar * Math.sin(3 * v + ph)), 0, T * (1 + 0.25 * p.fVar * Math.sin(4 * v + p1))]; }, 90, false, 4), hv = 0.45 * p.fVar, tn = (0.35 + 0.9 * p.fVar) * (r() < 0.5 ? -1 : 1);
    return (x, y, z) => { const h = H * (1 - hv * (0.5 + 0.5 * Math.sin(x / R * 2.6 + p1)) * (0.6 + 0.4 * Math.sin(x / R * 5 + ph))), t = clamp(z / H, 0, 1); { const a = tn * (t - 0.4), c = Math.cos(a), s = Math.sin(a), q = x * c - y * s; y = x * s + y * c - R * 0.3 * p.fVar * Math.sin(t * 2.6 + ph) * (0.4 + 0.6 * t); x = q; } return smax(f(x, y, 0, 1e3) * 0.85 + T * 0.16 * Math.sin(Math.PI * t), (z - h) * 0.85, k); };
  },
};
// branches the way they grow: a thick foot that thins on the way up, side shoots, uneven swellings, and no two ends alike
function branches(p, R, H, r) {
  const n = Math.round(p.fN), w = p.fTaper, v = p.fVar, s = Math.min(R, H * 0.5), T = s * (0.07 + 0.17 * p.fThick) * Math.pow(8 / Math.max(5, n), 0.4), k = T * (0.2 + 1.2 * p.fBlend), F = [], N = Math.max(3, Math.ceil(n * 0.5)), gust = r() * TAU, M = [];
  const grow = (A, D, len, r0, r1, bend, kind) => { const ph = r() * TAU, u1 = Math.abs(D[2]) < 0.9 ? unit3([-D[1], D[0], 0]) : [1, 0, 0], u2 = [D[1] * u1[2] - D[2] * u1[1], D[2] * u1[0] - D[0] * u1[2], D[0] * u1[1] - D[1] * u1[0]], sw = 0.24 * v * (0.5 + r()), pw = 0.75 + 0.5 * r();
    const at = u => { const a = len * u, b = len * bend * u * u, c = len * sw * 0.45 * Math.sin(2.2 * u * Math.PI + ph) * sstep(0, 0.35, u); return [0, 1, 2].map(e => A[e] + D[e] * a + u1[e] * c + (e === 0 ? Math.cos(gust) * b * 0.5 : e === 1 ? Math.sin(gust) * b * 0.5 : Math.abs(b) * 0.35)); };
    const rad = u => { let q = lerp(r0, r1, Math.pow(u, pw)) * (1 + 0.13 * v * Math.sin(u * 9 + ph * 2)); if (kind === 1) q *= 1 + 0.5 * w * Math.exp(-(((u - 1) / 0.13) ** 2)); if (kind === 2) q *= 1 - 0.55 * w * sstep(0.6, 1, u); return q; }; F.push(tube(u => [...at(u), rad(u)], 26, false, 3)); return { at, rad }; };
  for (let i = 0; i < N; i++) { const t = (i + 0.35) / N, a = i * GOLD + 0.8 * v * r(), o = Math.sqrt(t) * (R - T) * (0.6 + 0.5 * p.fSpread), hh = (H - T) * (1 - 0.32 * t * t - 0.5 * v * r() * (i ? 1 : 0)), A = [Math.cos(a) * T * 0.5 * Math.sqrt(t), Math.sin(a) * T * 0.5 * Math.sqrt(t), T * 0.7], q = [Math.cos(a) * o - A[0], Math.sin(a) * o - A[1], hh - A[2]], len = hyp(...q), m = 1.15 - 0.45 * t + 0.35 * v * (r() - 0.5), kd = [0, 2, 1, 0, 2][Math.floor(r() * 5)]; M.push({ ...grow(A, q.map(e => e / len), len, T * (1 + 0.45 * w) * m, T * lerp(1, 0.42, w) * m, (i % 2 ? 1 : -1) * (0.18 + 0.3 * r()) * (0.4 + v), kd), len, a, m }); }
  for (let i = 0; i < n - N; i++) { const b = M[i % M.length], u = 0.38 + 0.3 * r(), A = b.at(u), B = b.at(u + 0.05), D = unit3([0, 1, 2].map(e => B[e] - A[e])), sd = b.a + (r() < 0.5 ? -1 : 1) * (0.5 + 0.9 * r()), c = 0.55 + 0.35 * p.fSpread, d = unit3([D[0] + Math.cos(sd) * c, D[1] + Math.sin(sd) * c, D[2] + 0.35]), r0 = b.rad(u) * 0.86, len = Math.min(b.len * (1 - u) * (0.65 + 0.5 * r()), (H - A[2]) * 0.95); grow(A, d, len, r0, r0 * lerp(0.95, 0.5, w), 0.3 * (r() - 0.3), Math.floor(r() * 3)); }
  return (x, y, z) => { let d = FAR; for (const f of F) { const e = f(x, y, z, Math.min(d, 1e3) + k); d = d > 1e8 ? e : smin(d, e, k); } return d; };
}
// one more body: the outline of a lamp made in Lucerna. Not listed among the families, it only arrives over the bridge
Object.defineProperty(FAMS, 'lamp', { value: { label: 'Lamp', n: ['Parts', 0, 60], thick: 'Thickness', spread: 'Spread', blend: 'Softness' }, enumerable: false });
BODY.lamp = (p, R, H) => BRIDGE.body(p, R, H);
// a turned form (the silhouette editor) as a distance field, used when it is pierced
function turnedBody(p) {
  const prof = FC.makeProfile(p), H = p.height, R = p.width / 2, M = 400, T = new Float64Array(M + 1); for (let i = 0; i <= M; i++) T[i] = prof(i / M) * R; const fld = FC.fieldOf(p), sec = sectionOf(p), dr = p.depthRatio, L = p.lean * H * 0.25, ld = p.leanDir * Math.PI / 180, ax = axisOf(p, H);
  return (x, y, z) => { if (ax) { const q = ax.inv(x, y, z); x = q[0]; y = q[1]; z = q[2]; } const t = clamp(z / H, 0, 1), i = Math.min(M - 1, Math.floor(t * M)), f = t * M - i, a = T[Math.max(0, i - 1)], b = T[i], c = T[i + 1], d = T[Math.min(M, i + 2)], rb = Math.max(0, cubic(a, b, c, d, f)), sl = (c - b) * M / H, X = x - L * t * t * Math.cos(ld), Y = (y - L * t * t * Math.sin(ld)) / dr, th = Math.atan2(Y, X), Rr = rb * Math.exp(fld(th < 0 ? th + TAU : th, t)) * (sec ? sec(th, t) : 1); const q = (hyp(X, Y) - Rr) * Math.max(0.18, 1 / hyp(1, sl)) * Math.min(1, dr); return z > H ? Math.max(q, z - H) : q; };
}
// the finished body field, fired mm: fitted to the size asked for, foot wide enough for the light fitting, tunnels, flat ground
let FLD = { k: '', v: null };
const FREE_KEYS = ['lamp', 'kind', 'fam', 'fN', 'fThick', 'fSpread', 'fBlend', 'fVar', 'fTwist', 'wander', 'holes', 'holeMm', 'holeTall', 'holeSoft', 'holeDir', 'seed', 'height', 'width', 'depthRatio', 'opening', 'lean', 'leanDir', 'spareHeight', 'shrink', 'rel'];
const bodyKey = p => (p.kind === 'free' ? '' : JSON.stringify(Object.keys(FC.DEFAULTS).concat(['secA', 'secM', 'secB', 'secAmt', 'bend', 'sway', 'swayN', 'axisDir']).filter(k => !['name', 'clay', 'finish', 'moldMode', 'moldParts', 'moldMax', 'seamMode', 'seamRotation', 'draft', 'plasterWall', 'adapt', 'seamMarks'].includes(k)).map(k => p[k]))) + JSON.stringify(FREE_KEYS.map(k => p[k])) + (p.fTaper ? 'T' + p.fTaper : '') + JSON.stringify(touchesOf(p).filter(t => t.t === 'pierce'));
function freeField(p) {
  const key = bodyKey(p); if (FLD.k === key) return FLD.v;
  const H = p.height, R = p.width / 2, k = 1 / (1 - p.shrink / 100), seed = p.seed || 1, rO = p.opening / 2, sd = seed * 17; let g, S = [1, 1, 1], C = [0, 0], area = 0;
  if (p.kind === 'free') {
    const r = rng(seed * 57 + 13); for (let i = 0; i < 4; i++) r(); const b = (BODY[p.fam] || BODY.stone)(p, R, H, r), tw = p.fTwist * Math.PI / 180 / H, w = p.wander * Math.min(R, H * 0.5) * 0.5, L = Math.min(R, H * 0.5) * 1.25, ln = (p.lean || 0) * H * 0.3, ld = (p.leanDir || 0) * Math.PI / 180, lx = ln * Math.cos(ld), ly = ln * Math.sin(ld), sc = 1 / hyp(1, tw * R * 0.7) / (1 + 1.6 * w / L);
    const g0 = !tw && !w && !ln ? b : (x, y, z) => { const t = clamp(z / H, 0, 1.3); x -= lx * t * t; y -= ly * t * t; if (w) { const X = x / L, Y = y / L, Z = z / L, f = sstep(0, 0.3, t); x += w * f * vnoise(X, Y, Z, sd); y += w * f * vnoise(X, Y + 7, Z, sd + 1); z += w * 0.7 * f * vnoise(X + 5, Y, Z, sd + 2); } if (tw) { const a = -tw * z, c = Math.cos(a), s = Math.sin(a), q = x * c - y * s; y = x * s + y * c; x = q; } return b(x, y, z) * sc; };
    // measure, then scale so the piece has the height and width asked for
    const e = Math.max(R, H / 2) * 0.5 + 10, m = RZ.polygonize((x, y, z) => Math.max(g0(x, y, z), -z - H * 0.4), { mn: [-R - e, -R - e, -H * 0.4 - 1], mx: [R + e, R + e, H + e] }, Math.max(4.5, Math.max(H, 2 * R) / 30), { project: 2 }), B = RZ.bounds(m), zd = Math.max(0, B.mn[2] + 0.055 * H), sx = B.mx[0] - B.mn[0], sy = B.mx[1] - B.mn[1], s = clamp(2 * R / Math.max(20, Math.max(sx, sy)), 0.4, 2.5); S = [s, s * (p.depthRatio || 1), clamp(H / Math.max(20, B.mx[2] - zd), 0.4, 2.5)];
    // stand it over the pour hole: where the foot is
    let fx = 0, fy = 0, fa = 0; const P = m.positions; for (let i = 0; i < P.length; i += 3) if (P[i + 2] > zd && P[i + 2] < zd + H * 0.07) { fx += P[i]; fy += P[i + 1]; fa++; } C = fa ? [fx / fa, fy / fa] : [0, 0]; area = areaOf(m) * S[2] * (S[0] + S[1]) / 2; const ms = Math.min(S[0], S[1], S[2]); g = (x, y, z) => g0(x / S[0] + C[0], y / S[1] + C[1], z / S[2] + zd) * ms;
  } else g = turnedBody(p);
  const rf = Math.min(rO, R * 0.62) + 9, fk = p.kind === 'free' ? clamp(R * 0.35, 12, 45) : 14, foot = (x, y, z) => ellip(x, y, z - rf * 0.12, rf * 1.12, rf * 1.12, rf * 0.75);
  // tunnels
  const HL = [], rh = rng(seed * 91 + 7), n = Math.round(p.holes || 0), rm = p.holeMm / 2; for (let i = 0; i < n; i++) { const a = (p.holeDir || 0) * Math.PI / 180 + (p.rel ? (i % 2) * Math.PI / 2 + 0 * rh() : i ? i * 1.05 + 0.5 * (rh() - 0.5) : 0), t = n === 1 ? 0.56 : 0.32 + 0.44 * ((i * 0.618 + 0.3) % 1), tl = i ? 0.35 * (rh() - 0.5) * (p.rel ? 0 : 1) : 0, q = rm * (i ? 0.62 + 0.45 * rh() : 1); HL.push({ c: [n > 1 ? R * 0.18 * (rh() - 0.5) : 0, n > 1 ? R * 0.18 * (rh() - 0.5) : 0, Math.max(H * t, q * p.holeTall + 16)], d: [Math.cos(a) * Math.cos(tl), Math.sin(a) * Math.cos(tl), Math.sin(tl)], r: q, tall: p.holeTall, soft: p.holeSoft }); }
  for (const t of touchesOf(p)) if (t.t === 'pierce') { const q = t.pts[0]; HL.push({ c: [q[0] * R, q[1] * R, q[2] * H], d: unit3([q[3], q[4], q[5] * 0.6]), r: t.r, tall: 1, soft: Math.max(3, t.m) }); }
  const tun = HL.map(h => { const d = h.d, u = unit3([-d[1], d[0], 0]), v = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]], a = h.r, b = h.r * h.tall, m = Math.min(1, b / a); return (x, y, z) => { const X = x - h.c[0], Y = y - h.c[1], Z = z - h.c[2], s = X * d[0] + Y * d[1] + Z * d[2], fl = 1 + 0.16 * Math.min(4, (s / R) ** 2), U = (X * u[0] + Y * u[1] + Z * u[2]) / fl, V = (X * v[0] + Y * v[1] + Z * v[2]) / fl, e = Math.sqrt((U / a) ** 2 + (V / b) ** 2); return (e - 1) * a * m * (e < 0.3 ? 1 : 1); }; });
  const f0 = (x, y, z) => { let d = smin(g(x, y, z), foot(x, y, z), fk); if (tun.length) { let t = tun[0](x, y, z), k = HL[0].soft; for (let i = 1; i < tun.length; i++) { t = smin(t, tun[i](x, y, z), Math.max(8, Math.min(k, HL[i].soft))); } d = smax(d, -t, k); } return d; }, f = (x, y, z) => smax(f0(x, y, z), -z, 5.5);
  const inHole = tun.length ? (x, y, z) => { let w = 1; for (const t of tun) w = Math.min(w, sstep(-1, 11, t(x, y, z) - 3)); return w; } : null;
  // widest circle the ground allows for the pour hole
  let room = 1e9; for (let i = 0; i < 24; i++) { const a = i / 24 * TAU; let q = 4; while (q < R * 2 && f(Math.cos(a) * q, Math.sin(a) * q, 1.2) < 0) q += 1; room = Math.min(room, q); }
  const e = 14 + Math.max(0, R * 0.12), ex = p.kind === 'free' ? [R + e + Math.abs(C[0]) * S[0], R * Math.max(1, p.depthRatio) + e + Math.abs(C[1]) * S[1]] : (() => { const q = R * (1.25 + (p.lobes ? 2.4 * p.lobeDepth : 0) + p.irregular * 0.8 + (p.bumps ? p.bumpHeight * 1.3 : 0) + Math.max(0, p.push)) + H * (0.25 * p.lean + Math.abs(p.sway) * 0.4 + Math.abs(p.bend) / 100) + e; return [q, q * Math.max(1, p.depthRatio)]; })();
  const sr = Math.min(rO, room * 0.9), v = { f, f0, inHole, spareR: sr, clamped: rO > sr + 0.3, box: { mn: [-ex[0], -ex[1], 0], mx: [ex[0], ex[1], H * 1.08 + 10] }, key, k, area };
  if (p.rel && p.kind !== 'free') { const b = bounds(roundForm({ ...p, t1: 'none', t2: 'none', grainMm: 0, touches: [] }, 120, 140)); for (let e = 0; e < 3; e++) { if (e < 2) v.box.mn[e] = b.mn[e] / k - R * 0.06 - 4; v.box.mx[e] = b.mx[e] / k + R * 0.06 + 6; } }
  const G = smoothField(f0, v.box, clamp(Math.max(H, 2 * R) / 105, 1.7, 4)); v.fine = (x, y, z) => smax(G(x, y, z), -z, 5.5); v.mid = (() => { let q = null; return (x, y, z) => (q = q || smoothField(f0, v.box, clamp(Math.max(H, 2 * R) / 55, 3, 7)))(x, y, z) ; })();
  FLD = { k: key, v }; return v;
}
// the field kept on a lattice and read back through cubic B-splines: as smooth as the original (no kink in its curvature) and many times quicker
function smoothField(f, box, h) {
  const o = [0, 1, 2].map(i => box.mn[i] - 4 * h - (i === 2 ? 6 : 0)), n = [0, 1, 2].map(i => Math.ceil((box.mx[i] - o[i]) / h) + 6), nx = n[0], nxy = n[0] * n[1], V = new Float32Array(nxy * n[2]).fill(1e30), ih = 1 / h;
  return (x, y, z) => {
    const X = (x - o[0]) * ih, Y = (y - o[1]) * ih, Z = (z - o[2]) * ih, i = Math.floor(X), j = Math.floor(Y), k = Math.floor(Z); if (i < 1 || j < 1 || k < 1 || i > n[0] - 3 || j > n[1] - 3 || k > n[2] - 3) return f(x, y, z);
    const a = X - i, b = Y - j, c = Z - k, a1 = 1 - a, b1 = 1 - b, c1 = 1 - c, u0 = a1 * a1 * a1 / 6, u3 = a * a * a / 6, u1 = 2 / 3 - a * a + a * a * a / 2, u2 = 1 - u0 - u1 - u3, v0 = b1 * b1 * b1 / 6, v3 = b * b * b / 6, v1 = 2 / 3 - b * b + b * b * b / 2, v2 = 1 - v0 - v1 - v3, w0 = c1 * c1 * c1 / 6, w3 = c * c * c / 6, w1 = 2 / 3 - c * c + c * c * c / 2, w2 = 1 - w0 - w1 - w3; let s = 0;
    for (let e = 0; e < 4; e++) { const we = e === 0 ? w0 : e === 1 ? w1 : e === 2 ? w2 : w3; for (let d = 0; d < 4; d++) { const q = (k - 1 + e) * nxy + (j - 1 + d) * nx + i - 1; let p0 = V[q], p1 = V[q + 1], p2 = V[q + 2], p3 = V[q + 3]; if (p0 > 1e29) p0 = V[q] = f(o[0] + (i - 1) * h, o[1] + (j - 1 + d) * h, o[2] + (k - 1 + e) * h); if (p1 > 1e29) p1 = V[q + 1] = f(o[0] + i * h, o[1] + (j - 1 + d) * h, o[2] + (k - 1 + e) * h); if (p2 > 1e29) p2 = V[q + 2] = f(o[0] + (i + 1) * h, o[1] + (j - 1 + d) * h, o[2] + (k - 1 + e) * h); if (p3 > 1e29) p3 = V[q + 3] = f(o[0] + (i + 2) * h, o[1] + (j - 1 + d) * h, o[2] + (k - 1 + e) * h); s += we * (d === 0 ? v0 : d === 1 ? v1 : d === 2 ? v2 : v3) * (u0 * p0 + u1 * p1 + u2 * p2 + u3 * p3); } }
    return s; };
}
// a mesh of the body with its smooth normals: a coarse skin, then every edge halved and set back onto the true surface
let BMC = [];
function oneBody(m) { // a cut or an opening can leave crumbs hanging in the air: only the piece that stands on the pour spare stays
  const P = m.positions, I = m.indices, n = P.length / 3, up = new Int32Array(n), root = a => { while (up[a] !== a) { up[a] = up[up[a]]; a = up[a]; } return a; }; for (let i = 0; i < n; i++) up[i] = i; for (let t = 0; t < I.length; t += 3) { const a = root(I[t]); up[root(I[t + 1])] = a; up[root(I[t + 2])] = root(a); }
  let lo = 0; for (let i = 0; i < n; i++) if (P[3 * i + 2] < P[3 * lo + 2]) lo = i; const keep = root(lo); let gone = false; for (let i = 0; i < n && !gone; i++) gone = root(i) !== keep; if (!gone) return m;
  const id = new Int32Array(n).fill(-1), Q = [], J = []; let c = 0; for (let i = 0; i < n; i++) if (root(i) === keep) { id[i] = c++; Q.push(P[3 * i], P[3 * i + 1], P[3 * i + 2]); } for (let t = 0; t < I.length; t += 3) if (id[I[t]] >= 0) J.push(id[I[t]], id[I[t + 1]], id[I[t + 2]]); return { ...m, positions: Float32Array.from(Q), indices: Uint32Array.from(J) };
}
function bodyMesh(p, n, raw) {
  const F = raw || !p.rel ? freeField(p) : relField(p), id = F.key + '|' + n; const hit = BMC.find(q => q.id === id); if (hit) return hit.m;
  const sp = p.spareHeight / F.k, body = n < 30000 ? (x, y, z) => smax(F.mid(x, y, z), -z, 5.5) : F.fine, all = (x, y, z) => { const c = hyp(x, y) - F.spareR, s = smax(c, -z - sp, 3), t = smax(s, z - 7, 1); return Math.min(body(x, y, z), t); };
  const box = { mn: [F.box.mn[0], F.box.mn[1], -sp - 1], mx: F.box.mx }, D = Math.max(p.height, p.width), area = F.area || (F.area = areaOf(RZ.polygonize(all, box, Math.max(4.5, D / 30), { project: 1 })));
  let lv = 0; while (Math.sqrt(area * 4 ** lv / n) < (F.walls ? clamp(D / 110, 2, 3.4) : clamp(D / 60, 3, 6)) && lv < 5) lv++; const h = Math.max(F.walls ? 1 : 1.3, Math.sqrt(area * 4 ** lv / n)) , m0 = oneBody(RZ.sound(q => RZ.polygonize(all, box, q, { project: 3 }), h)); let P = m0.positions, I = m0.indices;
  const grad = (x, y, z, e, o) => { const a = all(x, y, z); o[0] = (all(x + e, y, z) - a) / e; o[1] = (all(x, y + e, z) - a) / e; o[2] = (all(x, y, z + e) - a) / e; return a; }, G = [0, 0, 0];
  for (let l = 0; l < lv; l++) {
    const nv = P.length / 3, E = new Map(), nt = I.length / 3, J = new Uint32Array(nt * 12), Q = new Float32Array((nv + nt * 1.5 + 10 | 0) * 3); Q.set(P); let c = nv, hh = h / 2 ** (l + 1);
    const mid = (a, b) => { const q = a < b ? a * 8388608 + b : b * 8388608 + a; let m = E.get(q); if (m === undefined) { m = c++; E.set(q, m); let x = (P[3 * a] + P[3 * b]) / 2, y = (P[3 * a + 1] + P[3 * b + 1]) / 2, z = (P[3 * a + 2] + P[3 * b + 2]) / 2; for (let it = 0; it < 2; it++) { const d = grad(x, y, z, 0.02, G), g2 = G[0] ** 2 + G[1] ** 2 + G[2] ** 2; if (g2 > 1e-4) { const s = clamp(d / g2, -hh * 0.5 / Math.sqrt(g2), hh * 0.5 / Math.sqrt(g2)); x -= G[0] * s; y -= G[1] * s; z -= G[2] * s; } if (Math.abs(d) < 0.004) break; } Q[3 * m] = x; Q[3 * m + 1] = y; Q[3 * m + 2] = z; } return m; };
    for (let t = 0, o = 0; t < nt; t++) { const a = I[3 * t], b = I[3 * t + 1], d = I[3 * t + 2], x = mid(a, b), y = mid(b, d), z = mid(d, a); J[o++] = a; J[o++] = x; J[o++] = z; J[o++] = x; J[o++] = b; J[o++] = y; J[o++] = z; J[o++] = y; J[o++] = d; J[o++] = x; J[o++] = y; J[o++] = z; }
    P = Q.slice(0, c * 3); I = J;
  }
  if (F.walls) for (let r = 0; r < 3; r++) { // near added clay the skin has creases: bring every corner fully onto it, then onto the creases
    const o = []; for (let i = 0; i < P.length; i += 3) { if (!F.walls(P[i], P[i + 1], P[i + 2], o)) continue; for (let it = 0; it < 10; it++) { const d = grad(P[i], P[i + 1], P[i + 2], 0.03, G); if (Math.abs(d) < 0.01) break; const g2 = Math.max(0.2, G[0] ** 2 + G[1] ** 2 + G[2] ** 2), s = clamp(d / g2, -1.2, 1.2) * (it > 4 ? 0.6 : 1); P[i] -= G[0] * s; P[i + 1] -= G[1] * s; P[i + 2] -= G[2] * s; } }
    setRidges(P, I, F);
  }
  const N = new Float32Array(P.length); for (let i = 0; i < P.length; i += 3) { grad(P[i], P[i + 1], P[i + 2], 0.05, G); const l = hyp(...G) || 1; N[i] = G[0] / l; N[i + 1] = G[1] / l; N[i + 2] = G[2] / l; }
  const m = { P, I, N, F, all, box }; BMC.unshift({ id, m }); BMC.length = Math.min(BMC.length, n > 4e5 ? 1 : 3); return m;
}
const areaOf = m => { let a = 0; const P = m.positions, I = m.indices; for (let t = 0; t < I.length; t += 3) { const i = I[t] * 3, j = I[t + 1] * 3, k = I[t + 2] * 3, u = [P[j] - P[i], P[j + 1] - P[i + 1], P[j + 2] - P[i + 2]], v = [P[k] - P[i], P[k + 1] - P[i + 1], P[k + 2] - P[i + 2]]; a += hyp(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2; } return a; };
// pull directions, chosen on the smooth body so the plan does not depend on the pattern
let PLN = { k: '', v: null };
function pullsOf(p) {
  const fx = p.moldMode === 'fixed', key = bodyKey(p) + [!!p.rel, p.moldMode, fx ? p.moldParts : p.moldMax, fx ? p.seamRotation : 0]; if (PLN.k === key) return PLN.v; let dirs, table;
  if (p.rel) { PLN = { k: key, v: softPlan(p) }; return PLN.v; }
  const m = bodyMesh(p, 6000, true), M = { positions: m.P, indices: m.I };
  const even = (n, a0) => Array.from({ length: n }, (_, i) => { const a = a0 + (i + 0.5) / n * TAU; return [Math.cos(a), Math.sin(a), 0]; });
  if (fx) { const n = clamp(Math.round(p.moldParts), 2, 8); dirs = even(n, p.seamRotation * Math.PI / 180); table = [{ N: n, phi0: 0, lock: 0 }]; }
  else { const mx = clamp(Math.round(p.moldMax), 2, 8), T = []; for (let n = 2; n <= mx; n++) { const q = RZ.planMold(M, { axis: [0, 0, -1], dirs: 18, draft: 0, cell: 2.4, maxParts: n }); if (T.length && q.dirs.length <= T[T.length - 1].dirs.length) break; T.push(q); if (q.lockPct < (p.rel ? 1 : 0.05)) break; } dirs = T[T.length - 1].dirs; for (const q of T) if (q.lockPct <= T[T.length - 1].lockPct + (p.rel ? 2.5 : 0.05)) { dirs = q.dirs; break; } table = T.map(q => ({ N: q.dirs.length, phi0: 0, lock: q.lockPct })); }
  dirs = dirs.slice().sort((a, b) => (a[2] > 0.9) - (b[2] > 0.9) || Math.atan2(a[1], a[0]) - Math.atan2(b[1], b[0])); PLN = { k: key, v: { dirs, table } }; return PLN.v;
}
const freeW = p => { const m = bodyMesh(p, 9000), P = [], I = []; for (let t = 0; t < m.I.length; t += 3) { const a = m.I[t], b = m.I[t + 1], c = m.I[t + 2]; if (Math.min(m.P[3 * a + 2], m.P[3 * b + 2], m.P[3 * c + 2]) > 0.3) I.push(a, b, c); } return sampler(m.P, I, 'F' + m.F.key); };
let FWC = { k: '', v: null };
function freeForm(p, n) {
  const m = bodyMesh(p, n), F = m.F, k = F.k, { I, N } = m, nv = m.P.length / 3, P = Float32Array.from(m.P), sk = p.t1 !== 'none' || p.t2 !== 'none' || p.grainMm > 0 || touchesOf(p).some(t => t.t === 'patch'); let D = null, C = null;
  if (sk) { if (FWC.k !== F.key) FWC = { k: F.key, v: freeW(p) }; C = { W: FWC.v, R: p.width / 2, H: p.height }; const f = skinOf(p, C); if (f) { D = new Float32Array(nv); for (let i = 0; i < nv; i++) { const x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2]; if (z < 0.6) continue; const w = sstep(0.8, 8, z) * (F.inHole ? F.inHole(x, y, z) : 1); if (w > 0.003) D[i] = w * f(x, y, z, N[3 * i], N[3 * i + 1], N[3 * i + 2]); } } }
  const f = { eng: 2, asked: n, p, kind: 'free', branch: true, k, F, I, N, P0: m.P, D, C, H: 0, Wh: 0, spareR: F.spareR * k, spareClamped: F.clamped, spareH: Math.max(8, p.spareHeight), seat: false, tilt: 0, baseMinR: F.spareR * k * 1.1, rho: [], phi: [], cx: [0], cy: [0], z: [0], NC: 0, NR: 0 };
  return f;
}
// neighbours of every vertex, as one flat list
function links(I, nv) { const c = new Uint32Array(nv + 1); for (let i = 0; i < I.length; i++) c[I[i] + 1]++; for (let i = 0; i < nv; i++) c[i + 1] += c[i]; const at = c.slice(), L = new Uint32Array(I.length); for (let t = 0; t < I.length; t += 3) { L[at[I[t]]++] = I[t + 1]; L[at[I[t + 1]]++] = I[t + 2]; L[at[I[t + 2]]++] = I[t]; } return { c, L }; }
function vnormals(P, I, N) { N.fill(0); for (let t = 0; t < I.length; t += 3) { const a = 3 * I[t], b = 3 * I[t + 1], c = 3 * I[t + 2], ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; N[a] += x; N[a + 1] += y; N[a + 2] += z; N[b] += x; N[b + 1] += y; N[b + 2] += z; N[c] += x; N[c + 1] += y; N[c + 2] += z; } for (let i = 0; i < N.length; i += 3) { const l = hyp(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; } return N; }
// relief that would catch in the plaster is relaxed, a little at a time; everything else stays as drawn
function easeFree(f, dirs, mm) {
  const { D, I, N, P0 } = f, nv = D.length, P = new Float32Array(P0.length), Nn = new Float32Array(P0.length), { c, L } = links(I, nv), own = new Uint8Array(nv), mk = new Float32Array(nv), t = new Float32Array(nv);
  const lb = f.lab0; if (lb) for (let t = 0; t < lb.length; t++) if (lb[t] >= 0) for (let e = 0; e < 3; e++) own[I[3 * t + e]] = lb[t] + 1;
  for (let i = 0; i < nv; i++) { let b = -2; if (own[i]) { const d = dirs[--own[i]]; t[i] = N[3 * i] * d[0] + N[3 * i + 1] * d[1] + N[3 * i + 2] * d[2]; continue; } for (let q = 0; q < dirs.length; q++) { const v = N[3 * i] * dirs[q][0] + N[3 * i + 1] * dirs[q][1] + N[3 * i + 2] * dirs[q][2]; if (v > b) { b = v; own[i] = q; } } t[i] = b; } const free0 = Float32Array.from(t), h = Math.sqrt(f.F.area / nv), sw = clamp(Math.round((mm / h) ** 2), 2, 14); let first = -1, left = 0;
  for (let it = 0; it < 9; it++) {
    for (let i = 0; i < P.length; i++) P[i] = P0[i] + N[i] * D[i / 3 | 0]; vnormals(P, I, Nn); left = 0; for (let i = 0; i < nv; i++) { const d = dirs[own[i]], v = Nn[3 * i] * d[0] + Nn[3 * i + 1] * d[1] + Nn[3 * i + 2] * d[2]; mk[i] = v < 0.01 && free0[i] > -0.02 && D[i] !== 0 ? 1 : 0; left += mk[i]; } if (first < 0) first = left; if (left < nv * 2e-4) break;
    for (let s = 0; s < 2; s++) { t.set(mk); for (let i = 0; i < nv; i++) if (!mk[i]) { let v = 0; for (let e = c[i]; e < c[i + 1]; e++) v = Math.max(v, mk[L[e]]); if (v) t[i] = v * 0.6; } mk.set(t); }
    for (let s = 0; s < sw + it; s++) { for (let i = 0; i < nv; i++) if (mk[i]) { let v = 0; const m = c[i + 1] - c[i]; for (let e = c[i]; e < c[i + 1]; e++) v += D[L[e]]; t[i] = D[i] + (v / m - D[i]) * 0.7 * mk[i]; } for (let i = 0; i < nv; i++) if (mk[i]) D[i] = t[i]; }
  }
  return { first: first / nv * 100, left: left / nv * 100 };
}
function finishFree(f, dirs) { // pattern, hand work and guide ridges onto the mesh, in print mm
  const { P0, N, D, k, p, I } = f, nv = P0.length / 3, P = new Float32Array(P0.length); for (let i = 0; i < nv; i++) { const d = D ? D[i] : 0; for (let c = 0; c < 3; c++) P[3 * i + c] = (P0[3 * i + c] + N[3 * i + c] * d) * k; }
  if (f.B) for (let i = 0; i < P.length; i++) P[i] += f.B[i] - P0[i] * k;
  touchMesh(f, P);
  if (dirs && p.seamMarks !== false) { const a = dirs.filter(d => d[2] < 0.9).map(d => Math.atan2(d[1], d[0])).sort((x, y) => x - y), M = a.map((v, i) => i + 1 < a.length ? (v + a[i + 1]) / 2 : (v + a[0] + TAU) / 2), hw = 2.2 / f.spareR; f.marks = M; for (let i = 0; i < nv; i++) { const z = P[3 * i + 2]; if (z > -1.5 || z < -f.spareH + 1.5) continue; const x = P[3 * i], y = P[3 * i + 1], r = hyp(x, y); if (r < f.spareR * 0.97) continue; let b = 9; for (const s of M) b = Math.min(b, Math.abs(wrapPi(Math.atan2(y, x) - s))); const e = 1.6 * Math.max(0, 1 - b / Math.max(hw, 1.4 * Math.sqrt(f.F.area / nv) * k / f.spareR)); P[3 * i] *= (r + e) / r; P[3 * i + 1] *= (r + e) / r; } }
  let zt = 0, wh = 0; for (let i = 0; i < P.length; i += 3) { if (P[i + 2] > zt) zt = P[i + 2]; const r = Math.max(Math.abs(P[i]), Math.abs(P[i + 1])); if (r > wh) wh = r; } f.H = zt; f.Wh = wh; f.pole = [0, 0, zt]; f.mesh = { positions: P, indices: I, vStart: 0 }; return f;
}
// a patterned form is shared out by its smooth body, so the parting lines run calmly through the pattern
function shareOut(f, dirs) { const c = classifyFree({ positions: f.P0.map(v => v * f.k), indices: f.I }, dirs, { draft: 0, cell: Math.max(1.2, Math.sqrt(f.F.area / (f.P0.length / 3)) * f.k * 1.3), minSpot: 9 }).cls; return Int8Array.from(c, v => v >= 200 ? -1 : v % 100); }
function analyzeFree(f) {
  if (f.rel) return f.rel;
  const p = f.p, plan = f.plan, dirs = plan.dirs, an = classifyFree(f.mesh, dirs, { draft: p.draft, cell: Math.max(1.2, Math.sqrt(f.F.area / (f.P0.length / 3)) * f.k * 1.3), minSpot: 9, pref: f.lab0 }), nV = f.mesh.positions.length / 3, state = new Uint8Array(nV), I = f.mesh.indices, P = f.mesh.positions;
  for (let t = 0; t < an.cls.length; t++) { const s = an.cls[t] >= 200 ? 2 : an.cls[t] >= 100 ? 1 : 0; if (s) for (let e = 0; e < 3; e++) state[I[3 * t + e]] = Math.max(state[I[3 * t + e]], s); }
  const n = dirs.length, caps = dirs.filter(d => d[2] > 0.9).length; f.dirs = dirs;
  return { table: plan.table, seams: { N: n, phi0: 0, psi: dirs.map(d => Math.atan2(d[1], d[0])), sig: [dirs.map((_, i) => i / n * TAU)] }, state, lockPct: an.lockPct, lowPct: an.flatPct, before: Math.max(an.lockPct, f.eased ? f.eased.first : 0), eased: !!f.eased, added: 0, parts: n, cls: an.cls, dirs, lines: an.lines.map(([a, b]) => [[P[3 * a], P[3 * a + 1], P[3 * a + 2]], [P[3 * b], P[3 * b + 1], P[3 * b + 2]]]), hasTop: false, hasBot: false, caps, branch: true };
}
// which part each triangle comes out with: free along its pull, calm borders, small specks ignored
function classifyFree(mesh, dirs, opt) {
  const T = RZ.triInfo(mesh), I = mesh.indices, nt = T.nt, nd = dirs.length, sd = Math.sin(opt.draft * Math.PI / 180), masks = opt.masks || dirs.map(d => RZ.freeAlong(mesh, T, d, opt.cell, 0.02)), adj = new Int32Array(nt * 3).fill(-1), E = new Map();
  for (let t = 0; t < nt; t++) for (let e = 0; e < 3; e++) { const a = I[3 * t + e], b = I[3 * t + (e + 1) % 3], k = a < b ? a * 8388608 + b : b * 8388608 + a, o = E.get(k); if (o === undefined) E.set(k, 3 * t + e); else { adj[3 * t + e] = o / 3 | 0; adj[o] = t; E.delete(k); } }
  const fm = new Uint8Array(nt), lab = new Int8Array(nt).fill(-1), dot = (t, i) => T.N[3 * t] * dirs[i][0] + T.N[3 * t + 1] * dirs[i][1] + T.N[3 * t + 2] * dirs[i][2];
  for (let t = 0; t < nt; t++) { let bv = -2; for (let i = 0; i < nd; i++) { const v = dot(t, i); if (masks[i][t] || !opt.masks && (v > -0.06 && v <= 0.02)) { fm[t] |= 1 << i; if (v > bv) { bv = v; lab[t] = i; } } } }
  const cnt = new Int32Array(nd); for (let pass = 0; pass < 14; pass++) { let ch = 0; for (let t = 0; t < nt; t++) { if (lab[t] < 0 || !(fm[t] & (fm[t] - 1))) continue; cnt.fill(0); for (let e = 0; e < 3; e++) { const o = adj[3 * t + e]; if (o >= 0 && lab[o] >= 0) cnt[lab[o]]++; } let b = lab[t]; for (let i = 0; i < nd; i++) if ((fm[t] >> i & 1) && cnt[i] > cnt[b]) b = i; if (b !== lab[t]) { lab[t] = b; ch++; } } if (!ch) break; }
  const pr = opt.pref, hold = pr && new Uint8Array(nt); if (pr) for (let t = 0; t < nt; t++) if (pr[t] >= 0) { lab[t] = pr[t]; hold[t] = fm[t] >> pr[t] & 1 ? 0 : 1; }
  const seen = new Uint8Array(nt), cls = new Uint8Array(nt); let locked = 0, flat = 0;
  const flood = (t0, same) => { const q = [t0]; seen[t0] = 1; let a = 0; for (let i = 0; i < q.length; i++) { a += T.A[q[i]]; for (let e = 0; e < 3; e++) { const o = adj[3 * q[i] + e]; if (o >= 0 && !seen[o] && lab[o] === same) { seen[o] = 1; q.push(o); } } } return [q, a]; };
  for (const lk of [true, false]) { seen.fill(0); for (let t0 = 0; t0 < nt; t0++) { if (seen[t0] || (lab[t0] < 0) !== lk) continue; const was = lab[t0], [q, a] = flood(t0, was); if (a >= (lk ? opt.minSpot : opt.minSpot * 5)) continue; cnt.fill(0); for (const t of q) for (let e = 0; e < 3; e++) { const o = adj[3 * t + e]; if (o >= 0 && lab[o] >= 0 && lab[o] !== was) cnt[lab[o]]++; } let b = 0; for (let i = 1; i < nd; i++) if (cnt[i] > cnt[b]) b = i; if (cnt[b]) for (const t of q) lab[t] = b; } }
  if (pr) { seen.fill(0); for (let t0 = 0; t0 < nt; t0++) if (hold[t0] && !seen[t0]) { const q = [t0]; seen[t0] = 1; let a = 0; for (let i = 0; i < q.length; i++) { a += T.A[q[i]]; for (let e = 0; e < 3; e++) { const o = adj[3 * q[i] + e]; if (o >= 0 && hold[o] && !seen[o]) { seen[o] = 1; q.push(o); } } } if (a < opt.minSpot) for (const t of q) hold[t] = 0; } }
  for (let t = 0; t < nt; t++) { if (lab[t] < 0 || hold && hold[t]) { cls[t] = 200; locked += T.A[t]; continue; } const f = dot(t, lab[t]) < sd; cls[t] = lab[t] + (f ? 100 : 0); if (f) flat += T.A[t]; }
  const lines = []; for (let t = 0; t < nt; t++) for (let e = 0; e < 3; e++) { const o = adj[3 * t + e]; if (o > t && lab[o] >= 0 && lab[t] >= 0 && lab[o] !== lab[t]) lines.push([I[3 * t + e], I[3 * t + (e + 1) % 3]]); }
  return { cls, lines, adj, lockPct: 100 * locked / T.area, flatPct: 100 * flat / T.area };
}
// how far a point is from the finished skin (print mm), for cutting the plaster parts
function skinField(f) {
  const P = f.mesh.positions, N = vnormals(P, f.mesh.indices, new Float32Array(P.length)), c = 5, B = new Map(), K = (a, b, d) => ((a + 512) * 1024 + b + 512) * 1024 + d + 512, step = Math.max(1, Math.floor(P.length / 3 / 140000)); for (let i = 0; i < P.length / 3; i += step) { const q = K(Math.floor(P[3 * i] / c), Math.floor(P[3 * i + 1] / c), Math.floor(P[3 * i + 2] / c)); let l = B.get(q); if (!l) B.set(q, l = []); l.push(i); }
  const body = bodyMesh(f.p, 9000).all, k = f.k; const at = (x, y, z) => { const X = Math.floor(x / c), Y = Math.floor(y / c), Z = Math.floor(z / c); let b = 1e9, m = -1; for (let a = X - 1; a <= X + 1; a++) for (let d = Y - 1; d <= Y + 1; d++) for (let e = Z - 1; e <= Z + 1; e++) { const l = B.get(K(a, d, e)); if (l) for (const i of l) { const q = (x - P[3 * i]) ** 2 + (y - P[3 * i + 1]) ** 2 + (z - P[3 * i + 2]) ** 2; if (q < b) { b = q; m = i; } } } if (m < 0 && at.side) return at.side(x, y, z); if (m < 0) { const v = body(x / k, y / k, z / k) * k; return v < 0 ? Math.min(v, -4) : Math.max(v, 4); } return (x - P[3 * m]) * N[3 * m] + (y - P[3 * m + 1]) * N[3 * m + 1] + (z - P[3 * m + 2]) * N[3 * m + 2]; }; return at;
}
function branchInfo(f) { const b = RZ.bounds(f.mesh), w = f.p.plasterWall, sx = b.mx[0] - b.mn[0] + 2 * w, sy = b.mx[1] - b.mn[1] + 2 * w; return { Rc: Math.max(sx, sy) / 2, Hm: f.H + f.spareH + w, zBot: -f.spareH, zTop: f.H + w, box: [sx, sy] }; }
function branchMold(f, an) { if (an.shares) return releasedMold(f, an); const h = Math.max(2.4, f.H / 130), r = RZ.moldBlocks(skinField(f), f.mesh, an.cls, an.dirs, f.p.plasterWall, h, { P: [0, 0, 0], A: [0, 0, -1], R: f.spareR, H: f.spareH }); return r.blocks.map((m, i) => ({ positions: m.positions, indices: m.indices, pull: Math.atan2(an.dirs[i][1], an.dirs[i][0]), dir: an.dirs[i], name: an.dirs[i][2] > 0.9 ? 'top cap' : 'part ' + (i + 1) })); }

// ---------- meshes ----------
function spareRing(f, z, P, o) { const a = FF.spareAngles(f), c = [f.cx[0], f.cy[0]]; for (let i = 0; i < f.NC; i++) { const r = FF.spareRad(f, a[i]); P[o++] = c[0] + r * Math.cos(a[i]); P[o++] = c[1] + r * Math.sin(a[i]); P[o++] = z; } return o; }
function formMesh(f) {
  if (f.mesh) return f.mesh;
  const { NC, NR, rho, phi, zo, cx, cy, z } = f, P = new Float32Array((NC * NR + 2 * NC + 2) * 3), I = new Uint32Array(NC * 6 * (NR + 2)); let o = 0, c = 0;
  P[o++] = cx[0]; P[o++] = cy[0]; P[o++] = -f.spareH; o = spareRing(f, -f.spareH, P, o); o = spareRing(f, z[0], P, o); const vStart = o / 3;
  for (let j = 0; j < NR; j++) for (let i = 0; i < NC; i++) { const id = j * NC + i; P[o++] = cx[j] + rho[id] * Math.cos(phi[id]); P[o++] = cy[j] + rho[id] * Math.sin(phi[id]); P[o++] = z[j] + zo[id]; }
  const pole = o / 3; P[o++] = f.pole[0]; P[o++] = f.pole[1]; P[o++] = f.pole[2];
  const quad = (a, b, d, e) => { I[c++] = a; I[c++] = b; I[c++] = d; I[c++] = a; I[c++] = d; I[c++] = e; }, A = 1, Bq = 1 + NC;
  for (let i = 0; i < NC; i++) { const n = (i + 1) % NC; I[c++] = 0; I[c++] = A + n; I[c++] = A + i; quad(A + i, A + n, Bq + n, Bq + i); quad(Bq + i, Bq + n, vStart + n, vStart + i); }
  for (let j = 0; j < NR - 1; j++) for (let i = 0; i < NC; i++) { const n = (i + 1) % NC, a = vStart + j * NC; quad(a + i, a + n, a + NC + n, a + NC + i); }
  const lt = vStart + (NR - 1) * NC; for (let i = 0; i < NC; i++) { I[c++] = lt + i; I[c++] = lt + (i + 1) % NC; I[c++] = pole; }
  return { positions: P, indices: I.slice(0, c), vStart };
}

// ---------- mold plan: side parts between the lowest ring and the crest, a cap that lifts off, a base part that drops away ----------
function normals(f, base) { // unit normals of the rings (base: without skin)
  const { NC, NR, cx, cy, z, phi } = f, rho = base ? f.rho0 : f.rho, zo = base ? f.zo0 : f.zo, N = new Float32Array(NC * NR * 3), w = new Float32Array(NC * NR), X = new Float32Array(NC * NR), Y = new Float32Array(NC * NR), Z = new Float32Array(NC * NR);
  for (let j = 0; j < NR; j++) for (let i = 0; i < NC; i++) { const id = j * NC + i; X[id] = cx[j] + rho[id] * Math.cos(phi[id]); Y[id] = cy[j] + rho[id] * Math.sin(phi[id]); Z[id] = z[j] + zo[id]; }
  for (let j = 0; j < NR; j++) for (let i = 0; i < NC; i++) { const id = j * NC + i, a = j * NC + (i + 1) % NC, b = j * NC + (i + NC - 1) % NC, c = Math.min(NR - 1, j + 1) * NC + i, d = Math.max(0, j - 1) * NC + i, ux = X[a] - X[b], uy = Y[a] - Y[b], uz = Z[a] - Z[b], vx = X[c] - X[d], vy = Y[c] - Y[d], vz = Z[c] - Z[d], x = uy * vz - uz * vy, y = uz * vx - ux * vz, q = ux * vy - uy * vx, l = hyp(x, y, q) || 1e-9; N[id * 3] = x / l; N[id * 3 + 1] = y / l; N[id * 3 + 2] = q / l; w[id] = l; }
  return { N, w };
}
function analyze(f) {
  if (f.mesh) return analyzeFree(f);
  if (f.rel) return f.rel;
  if (!f._cap) { // a top cap only where it earns its place
    f._cap = 'no'; const a = analyze(f); if (f.plain) { f._cap = null; return a; } f._cap = 'yes'; const b = analyze(f); f._cap = null; const pick = b.lockPct < a.lockPct - 0.4 ? b : a; f.marks = f.p.seamMarks === false ? null : pick.seams.sig[0].slice(); return pick; }
  const { NC, NR, phi } = f, p = f.p, B = normals(f, true), F = normals(f, false), sd = Math.sin(p.draft * Math.PI / 180);
  const jc = f.S.findIndex(s => s >= f.sCrest), jC = jc < 0 ? NR : jc, jl = f.S.findIndex(s => s >= f.sLow), m = new Float64Array(NR); for (let j = 0; j < NR; j++) { let s = 0; for (let i = 0; i < NC; i++) s += B.N[(j * NC + i) * 3 + 2]; m[j] = s / NC; }
  let jTop = Math.min(NR, jC); while (jTop > NR * 0.4 && m[jTop - 1] > 0.62) jTop--; if (jTop > NR - 3 || f._cap === 'no') jTop = NR;
  let jBot = Math.max(0, jl); while (jBot < NR * 0.4 && m[jBot + 1] < -0.62) jBot++; if (jBot < 3 || f._cap === 'no') jBot = 0;
  const al = new Float32Array(NC * NR), hz = new Float32Array(NC * NR); for (let i = 0; i < al.length; i++) { al[i] = Math.atan2(B.N[i * 3 + 1], B.N[i * 3]); hz[i] = hyp(B.N[i * 3], B.N[i * 3 + 1]); }
  const sj = Math.max(1, Math.round((jTop - jBot) / 70)), si = Math.max(1, Math.round(NC / 120)), cost = (n, a0) => { const sl = TAU / n; let l = 0, t = 0; for (let j = jBot; j < jTop; j += sj) for (let i = 0; i < NC; i += si) { const id = j * NC + i, c = Math.cos(al[id] - (a0 + (Math.floor(mod(phi[id] - a0, TAU) / sl) + 0.5) * sl)); t += B.w[id]; if (c < 0.02) l += B.w[id]; } return l / Math.max(1e-9, t) * 100; };
  const share = (() => { let a = 0, t = 0; for (let j = 0; j < NR; j++) for (let i = 0; i < NC; i++) { t += B.w[j * NC + i]; if (j >= jBot && j < jTop) a += B.w[j * NC + i]; } return a / t; })();
  const best = n => { if (p.moldMode === 'fixed') { const a = p.seamRotation * Math.PI / 180; return { N: n, phi0: a, lock: cost(n, a) * share }; } let b = null; const sl = TAU / n, st = Math.max(6, Math.round(48 / n)); for (let i = 0; i < st; i++) { const a = i / st * sl, l = cost(n, a); if (!b || l < b.lock - 1e-9) b = { N: n, phi0: a, lock: l }; } for (let i = -2; i <= 2; i++) { const a = b.phi0 + i * sl / st / 3, l = cost(n, a); if (l < b.lock - 1e-9) b = { N: n, phi0: a, lock: l }; } b.lock *= share; return b; };
  const table = []; for (let n = 2; n <= clamp(Math.round(p.moldMax), 2, 8); n++) table.push(best(n));
  let pk; if (p.moldMode === 'fixed') pk = table.find(t => t.N === Math.round(p.moldParts)) || best(clamp(Math.round(p.moldParts), 2, 8)); else { const mn = Math.min(...table.map(t => t.lock)), rough = 2; pk = table.find(t => t.N >= rough && t.lock <= (p.rel ? Math.max(1, mn + 2.5) : Math.max(0.1, mn + 0.15))) || table[table.length - 1]; }
  // parting lines: straight, or sliding along the form to where the surface turns away
  const n = pk.N, sl = TAU / n, psi = [], sig = Array.from({ length: NR }, () => new Array(n)); for (let q = 0; q < n; q++) psi.push(pk.phi0 + (q + 0.5) * sl);
  for (let q = 0; q < n; q++) {
    const a0 = pk.phi0 + q * sl, off = new Float64Array(NR);
    if (p.seamMode === 'curved') {
      const A = psi[(q + n - 1) % n], C = psi[q], win = Math.min(sl * 0.3, 0.43), K = 24;
      for (let j = jBot; j < Math.min(NR, jTop); j++) { const e = new Float64Array(K + 1), ee = new Float64Array(K + 1); for (let t = 0; t <= K; t++) { const id = j * NC + mod(Math.round((a0 + (t / K * 2 - 1) * win) / TAU * NC), NC); const c1 = Math.cos(al[id] - A), c2 = Math.cos(al[id] - C); e[t] = c1 < 0.03 ? 1 : c1 < 0.08 ? 0.1 : 0; ee[t] = c2 < 0.03 ? 1 : c2 < 0.08 ? 0.1 : 0; } let R = 0; for (let t = 0; t <= K; t++) R += ee[t]; let Lc = 0, b = 1e9, bo = 0; for (let t = 0; t <= K; t++) { R -= ee[t]; Lc += e[t]; const o = ((t + 0.5) / K * 2 - 1) * win, c = Lc + R + 0.02 * Math.abs(o / win); if (c < b) { b = c; bo = o; } } off[j] = clamp(bo, -win, win); }
      for (let j = 0; j < jBot; j++) off[j] = off[jBot]; for (let j = jTop; j < NR; j++) off[j] = off[jTop - 1];
      const rad = Math.max(3, Math.round(NR * 0.035)), t = new Float64Array(NR); for (let it = 0; it < 3; it++) { let s = 0; for (let e = -rad; e <= rad; e++) s += off[clamp(e, 0, NR - 1)]; for (let j = 0; j < NR; j++) { t[j] = s / (2 * rad + 1); s += off[clamp(j + rad + 1, 0, NR - 1)] - off[clamp(j - rad, 0, NR - 1)]; } off.set(t); }
    }
    for (let j = 0; j < NR; j++) sig[j][q] = a0 + off[j];
  }
  const an = { table, seams: { N: n, phi0: pk.phi0, psi, sig }, jTop, jBot, hasTop: jTop < NR, hasBot: jBot > 0 }; an.parts = n + (an.hasTop ? 1 : 0) + (an.hasBot ? 1 : 0);
  f.marks = p.seamMarks === false ? null : sig[0].slice(); classify(f, an, F); an.before = an.lockPct; an.added = 0; return an;
}
function classify(f, an, F) {
  F = F || normals(f, false); const { NC, NR, phi } = f, { jTop, jBot, hasTop, hasBot } = an, { sig, psi, N: n, sc } = an.seams, sd = Math.sin(f.p.draft * Math.PI / 180);
  const state = new Uint8Array(NC * NR); let lock = 0, low = 0, tot = 0, fl = 0;
  for (let j = 0; j < NR; j++) for (let i = 0; i < NC; i++) {
    const id = j * NC + i, x = F.N[id * 3], y = F.N[id * 3 + 1], zz = F.N[id * 3 + 2]; let c; const zn = an.zone ? an.zone(j, i) : 2;
    if (zn < 2) { if (zn) c = zn * zz; else { const q = partOf(sc[j], i, NC, n); c = x * Math.cos(psi[q]) + y * Math.sin(psi[q]); } } else if (hasTop && j >= jTop) c = zz; else if (hasBot && j <= jBot) c = -zz; else { let a = mod(phi[id] - sig[j][0], TAU) + sig[j][0], q = n - 1; for (let e = 1; e < n; e++) if (a < sig[j][e]) { q = e - 1; break; } c = x * Math.cos(psi[q]) + y * Math.sin(psi[q]); }
    const w = F.w[id]; tot += w; if (c < -0.03) { state[id] = 2; lock += w; } else if (c < sd) { state[id] = 1; low += w; }
  }
  an.state = state; an.lockPct = lock / tot * 100; an.lowPct = low / tot * 100; return an;
}
// ease undercuts: where the skin would catch in the plaster its relief is relaxed into a slope, a little at a time; everything else stays as drawn
function ease(f, an) {
  if (f.mesh || an.lockPct < 0.02) return an;
  const { NC, NR } = f, N = NC * NR, m = new Float32Array(N), t = new Float32Array(N), V = [0, 1, 2].map(() => new Float32Array(N)), B = new Float32Array(N), hi = TAU * f.Wh / NC, hj = f.La / NR, bx = new Float32Array(N), by = new Float32Array(N);
  for (let i = 0; i < N; i++) { bx[i] = f.rho0[i] * Math.cos(f.phi0[i]); by[i] = f.rho0[i] * Math.sin(f.phi0[i]); V[0][i] = f.rho[i] * Math.cos(f.phi[i]) - bx[i]; V[1][i] = f.rho[i] * Math.sin(f.phi[i]) - by[i]; V[2][i] = f.zo[i] - f.zo0[i]; }
  const box = (A, C, mm) => { const r = clamp(Math.round(mm * f.k / hi), 1, NC >> 3), q = Math.max(1, Math.round(mm * f.k / hj)); for (let j = 0; j < NR; j++) { let s = 0; const o = j * NC; for (let i = -r; i <= r; i++) s += A[o + mod(i, NC)]; for (let i = 0; i < NC; i++) { t[o + i] = s / (2 * r + 1); s += A[o + (i + r + 1) % NC] - A[o + (i - r + NC) % NC]; } } for (let i = 0; i < NC; i++) { let s = 0; for (let j = -q; j <= q; j++) s += t[clamp(j, 0, NR - 1) * NC + i]; for (let j = 0; j < NR; j++) { C[j * NC + i] = s / (2 * q + 1); s += t[Math.min(NR - 1, j + q + 1) * NC + i] - t[Math.max(0, j - q) * NC + i]; } } };
  for (let it = 0; it < 8 && an.lockPct > 0.05; it++) {
    const mm = 0.8 + it * 0.35; for (let i = 0; i < N; i++) m[i] = an.state[i] === 2 ? 1 : 0; box(m, m, mm);
    for (const A of V) { box(A, B, mm); for (let i = 0; i < N; i++) if (m[i] > 0.01) A[i] += (B[i] - A[i]) * Math.min(1, m[i] * 2.5); }
    for (let i = 0; i < N; i++) if (m[i] > 0.01) { const x = bx[i] + V[0][i], y = by[i] + V[1][i]; f.rho[i] = hyp(x, y); f.phi[i] = f.phi0[i] + wrapPi(Math.atan2(y, x) - f.phi0[i]); f.zo[i] = f.zo0[i] + V[2][i]; }
    classify(f, an);
  }
  an.eased = true; return an;
}
// rows with increasing angles, for walking around a ring
function ring(f, j) { const { NC } = f, a = new Float64Array(NC + 1), r = new Float64Array(NC + 1), z = new Float64Array(NC + 1); let st = 0, m = 1e9; for (let i = 0; i < NC; i++) if (f.phi[j * NC + i] < m) { m = f.phi[j * NC + i]; st = i; } let last = -1e9; for (let i = 0; i <= NC; i++) { const id = j * NC + (st + i) % NC; a[i] = Math.max(last + 1e-7, i === NC ? a[0] + TAU : f.phi[id] + (st + i >= NC && i < NC ? TAU : 0)); last = a[i]; r[i] = f.rho[id]; z[i] = f.z[j] + f.zo[id]; }
  return t => { let x = mod(t - a[0], TAU) + a[0], lo = 0, hi = NC; while (hi - lo > 1) { const q = lo + hi >> 1; a[q] <= x ? lo = q : hi = q; } const g = clamp((x - a[lo]) / Math.max(1e-9, a[hi] - a[lo]), 0, 1); return [r[lo] + (r[hi] - r[lo]) * g, z[lo] + (z[hi] - z[lo]) * g]; }; }
function moldInfo(f, an) { const wall = f.p.plasterWall; if (f.mesh) return branchInfo(f, an); let R = 0; for (let j = 0; j < f.NR; j++) { const c = hyp(f.cx[j], f.cy[j]); for (let i = 0; i < f.NC; i++) R = Math.max(R, c + f.rho[j * f.NC + i]); } return { Rc: R + wall, Hm: f.H + wall + f.spareH, zBot: -f.spareH, zTop: f.H + wall }; }
function moldPieces(f, an, A = 48, step = 1) {
  if (f.mesh) return branchMold(f, an);
  const { Rc, zBot, zTop } = moldInfo(f, an), n = an.seams.N, jB = an.hasBot ? an.jBot : 0, jT = an.hasTop ? an.jTop : f.NR - 1, out = [], TA = A * n;
  const js = [jB]; for (let j = jB + step; j < jT; j += step) js.push(j); if (jT > jB) js.push(jT);
  const angs = j => { const s = an.seams.sig[Math.min(j, f.NR - 1)], o = []; for (let q = 0; q < n; q++) { const a = s[q], b = q + 1 < n ? s[q + 1] : s[0] + TAU; for (let i = 0; i < A; i++) o.push(a + (b - a) * i / A); } o.push(s[0] + TAU); return o; };
  const sc = an.seams.sc, cols = j => { const s = sc[Math.min(j, f.NR - 1)], o = []; for (let q = 0; q < n; q++) { const a = s[q], b = q + 1 < n ? s[q + 1] : s[0] + f.NC; for (let i = 0; i < A; i++) o.push(a + (b - a) * i / A); } o.push(s[0] + f.NC); return o; };
  const lam = (c, a) => { const ce = c[0] * Math.cos(a) + c[1] * Math.sin(a); return -ce + Math.sqrt(Math.max(0, ce * ce - c[0] ** 2 - c[1] ** 2 + Rc * Rc)); };
  // each row: inner points on the form, outer points on the cottle at a height that only rises
  const mk = (j, zo) => { if (sc) { const c = [f.cx[j], f.cy[j]], a = angs(j); return { I: cols(j).map(t => vAt(f, j, t, an)), O: a.map(t => { const l = lam(c, t); return [c[0] + l * Math.cos(t), c[1] + l * Math.sin(t), zo]; }) }; } const R = ring(f, j), c = [f.cx[j], f.cy[j]], a = angs(j), I = [], O = []; for (const t of a) { const q = R(t); I.push([c[0] + q[0] * Math.cos(t), c[1] + q[0] * Math.sin(t), q[1]]); const l = lam(c, t); O.push([c[0] + l * Math.cos(t), c[1] + l * Math.sin(t), zo]); } return { I, O }; };
  let zl = -1e9; const rows = js.map(j => { const q = f.z[j]; zl = Math.max(zl + 1e-3, clamp(q, zBot + 0.5, zTop - 1)); return mk(j, zl); });
  const c0 = [f.cx[0], f.cy[0]], a0 = angs(0), sp = z => ({ I: a0.map(a => { const r = FF.spareRad(f, a); return [c0[0] + r * Math.cos(a), c0[1] + r * Math.sin(a), z]; }), O: a0.map(a => { const l = lam(c0, a); return [c0[0] + l * Math.cos(a), c0[1] + l * Math.sin(a), Math.min(z, rows[0].O[0][2] - 0.2)]; }) });
  const cj = [f.pole[0], f.pole[1]], sT = an.seams.sig[f.NR - 1];
  if (!an.hasBot) rows.unshift(sp(zBot), sp(f.z[0] - 0.01));
  if (!an.hasTop) { const at = angs(f.NR - 1), pr = (z, zo) => ({ I: at.map(a => [cj[0] + 0.05 * Math.cos(a), cj[1] + 0.05 * Math.sin(a), z]), O: at.map(a => { const l = lam(cj, a); return [cj[0] + l * Math.cos(a), cj[1] + l * Math.sin(a), zo]; }) }); const zo = rows[rows.length - 1].O[0][2]; rows.push(pr(f.pole[2], zo + (zTop - zo) * 0.5), pr(zTop, zTop)); }
  for (let q = 0; q < n; q++) {
    const P = [], I = [], L = 2 * (A + 1), i0 = q * A;
    for (const r of rows) { for (let i = 0; i <= A; i++) P.push(...r.I[i0 + i]); for (let i = A; i >= 0; i--) P.push(...r.O[i0 + i]); }
    for (let r = 0; r < rows.length - 1; r++) for (let e = 0; e < L; e++) { const m = (e + 1) % L, a = r * L + e, b = r * L + m, c = (r + 1) * L + m, d = (r + 1) * L + e; I.push(a, c, b, a, d, c); }
    const cap = (o, flip) => { for (let s = 0; s < A; s++) { const x = o + s, y = o + s + 1, u = o + L - 1 - s, v = o + L - 2 - s; flip ? I.push(x, y, v, x, v, u) : I.push(x, v, y, x, u, v); } }; cap(0, true); cap((rows.length - 1) * L, false);
    out.push({ positions: new Float32Array(P), indices: new Uint32Array(I), pull: an.seams.psi[q], dir: [Math.cos(an.seams.psi[q]), Math.sin(an.seams.psi[q]), 0], name: 'side ' + (q + 1) });
  }
  const strip = (P, I, a, b) => { for (let i = 0; i < TA; i++) { const m = (i + 1) % TA; I.push(a + i, a + m, b + m, a + i, b + m, b + i); } };
  const add = (P, pts) => { const o = P.length / 3; for (let i = 0; i < TA; i++) P.push(...pts[i]); return o; };
  if (an.hasTop) { // from the cottle inwards along the parting face, down into the hollow, and closed over the top
    const P = [], I = [], r0 = rows[rows.length - 1], js2 = []; for (let j = jT + step; j < f.NR; j += step) js2.push(j); if (js2[js2.length - 1] !== f.NR - 1) js2.push(f.NR - 1);
    const oT = add(P, r0.O.map(q => [q[0], q[1], zTop])), oB = add(P, r0.O); let pr = add(P, r0.I); strip(P, I, oB, oT); strip(P, I, pr, oB);
    for (const j of js2) { const b = add(P, mk(j, 0).I); strip(P, I, b, pr); pr = b; }
    const c = P.length / 3; P.push(...f.pole); const t = c + 1; P.push(0, 0, zTop); for (let i = 0; i < TA; i++) { const m = (i + 1) % TA; I.push(pr + m, pr + i, c); I.push(oT + i, oT + m, t); }
    out.push({ positions: new Float32Array(P), indices: new Uint32Array(I), pull: 'up', dir: [0, 0, 1], name: 'top cap' });
  }
  if (an.hasBot) { // base part: carries the pour hole
    const P = [], I = [], r0 = rows[0], js2 = []; for (let j = jB - step; j > 0; j -= step) js2.push(j); js2.push(0);
    const oB = add(P, r0.O.map(q => [q[0], q[1], zBot])), oT = add(P, r0.O); let pr = add(P, r0.I); strip(P, I, oB, oT); strip(P, I, oT, pr);
    for (const j of js2) { const b = add(P, mk(j, 0).I); strip(P, I, pr, b); pr = b; }
    const sA = add(P, sp(f.z[0]).I.map(q => [q[0], q[1], f.z[0]])), sB = add(P, sp(zBot).I); strip(P, I, pr, sA); strip(P, I, sA, sB); strip(P, I, sB, oB);
    out.push({ positions: new Float32Array(P), indices: new Uint32Array(I), pull: 'down', dir: [0, 0, -1], name: 'base' });
  }
  return out;
}
function seamLines(f, an) {
  if (f.mesh) return an.lines || [];
  const L = [], n = an.seams.N, jB = an.hasBot ? an.jBot : 0, jT = an.hasTop ? an.jTop : f.NR - 1, st = Math.max(1, Math.round(f.NR / 220)), at = (j, a) => { const id = j * f.NC + mod(Math.round(a / TAU * f.NC), f.NC); return [f.cx[j] + f.rho[id] * Math.cos(f.phi[id]), f.cy[j] + f.rho[id] * Math.sin(f.phi[id]), f.z[j] + f.zo[id]]; };
  for (let q = 0; q < n; q++) { const l = []; if (an.seams.sc) { for (let j = jB; j <= jT; j += st) l.push(vAt(f, Math.min(j, f.NR - 1), an.seams.sc[Math.min(j, f.NR - 1)][q], an)); L.push(l); continue; } if (!an.hasBot) { const s = an.seams.sig[0][q], r = FF.spareRad(f, s); l.push([f.cx[0] + r * Math.cos(s), f.cy[0] + r * Math.sin(s), -f.spareH]); } for (let j = jB; j <= jT; j += st) l.push(at(j, an.seams.sig[j][q])); L.push(l); }
  for (const [on, j] of [[an.hasBot, jB], [an.hasTop, jT]]) if (on) { const l = []; for (let i = 0; i <= 180; i++) l.push(an.seams.sc ? vAt(f, Math.min(j, f.NR - 1), i / 180 * f.NC, an) : at(j, i / 180 * TAU)); L.push(l); }
  return L;
}
function bounds(f) { if (f.mesh) { const b = RZ.bounds({ positions: f.mesh.positions }); return b; } const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let j = 0; j < f.NR; j++) for (let i = 0; i < f.NC; i++) { const id = j * f.NC + i, q = [f.cx[j] + f.rho[id] * Math.cos(f.phi[id]), f.cy[j] + f.rho[id] * Math.sin(f.phi[id]), f.z[j] + f.zo[id]]; for (let c = 0; c < 3; c++) { mn[c] = Math.min(mn[c], q[c]); mx[c] = Math.max(mx[c], q[c]); } } return { mn, mx }; }

const SPOTS = {"170mu5i":[[-34.6,-61,204,4]]};

// ---------- nothing ever catches: p.rel ----------
// Seen along its own pull, every spot of the sculpture must have a clear way out. The clay is filled where the smooth body would lock,
// with a little draft, and patterns and hand work are held back only as far as they would hook into the plaster.
const REL_BODY = 0.34, REL_TOL = 0.42; // print mm a spot may sit behind an edge before it counts as catching (below what drying clay gives back)
function pullFrame(d) { const ex = Math.abs(d[2]) > 0.95 ? [1, 0, 0] : unit3([-d[1], d[0], 0]), ey = cross3(d, ex); return [ex, ey]; }
// the height map of a mesh seen against a pull
function tops(P, I, d, cell, owner) {
  const [ex, ey] = pullFrame(d), nv = P.length / 3, U = new Float32Array(nv), V = new Float32Array(nv), W = new Float32Array(nv); let a0 = 1e9, b0 = 1e9, a1 = -1e9, b1 = -1e9;
  for (let i = 0; i < nv; i++) { const x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2], u = x * ex[0] + y * ex[1] + z * ex[2], v = x * ey[0] + y * ey[1] + z * ey[2]; U[i] = u; V[i] = v; W[i] = x * d[0] + y * d[1] + z * d[2]; if (u < a0) a0 = u; if (u > a1) a1 = u; if (v < b0) b0 = v; if (v > b1) b1 = v; }
  a0 = (Math.floor(a0 / cell) - 2) * cell; b0 = (Math.floor(b0 / cell) - 2) * cell; const gx = Math.ceil((a1 - a0) / cell) + 3, gy = Math.ceil((b1 - b0) / cell) + 3, top = new Float32Array(gx * gy).fill(-1e9), own = owner ? new Int32Array(gx * gy).fill(-1) : null, ic = 1 / cell;
  for (let i = 0; i < nv; i++) { U[i] = (U[i] - a0) * ic; V[i] = (V[i] - b0) * ic; }
  const M = { U, V, W, top, own, gx, gy, cell, a0, b0, ex, ey, d }; raster(M, I); return M;
}
function raster(M, I, pick) { const { U, V, W, top, own, gx, gy } = M;
  for (let t = 0; t < I.length; t += 3) { if (pick && !pick[t / 3]) continue;
    const a = I[t], b = I[t + 1], c = I[t + 2], x0 = U[a], y0 = V[a], x1 = U[b], y1 = V[b], x2 = U[c], y2 = V[c], den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2); if (den < 1e-9 && den > -1e-9) continue;
    const i0 = Math.ceil(Math.min(x0, x1, x2) - 1e-6), i1 = Math.floor(Math.max(x0, x1, x2) + 1e-6), j0 = Math.ceil(Math.min(y0, y1, y2) - 1e-6), j1 = Math.floor(Math.max(y0, y1, y2) + 1e-6); if (i0 > i1 || j0 > j1) continue; const q = 1 / den, w0 = W[a], w1 = W[b], w2 = W[c];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const l0 = ((y1 - y2) * (i - x2) + (x2 - x1) * (j - y2)) * q; if (l0 < -1e-5) continue; const l1 = ((y2 - y0) * (i - x2) + (x0 - x2) * (j - y2)) * q; if (l1 < -1e-5 || l0 + l1 > 1.00001) continue; const w = l0 * w0 + l1 * w1 + (1 - l0 - l1) * w2, k = j * gx + i; if (w > top[k]) { top[k] = w; if (own) own[k] = t / 3; } }
  }
}
// corners moved: the map only grows, so it can say blocked where it is not any more, never the other way round
function moved(M, P, I, w) { const { U, V, W, gx, gy, ex, ey, d, a0, b0, cell } = M, nt = I.length / 3, pick = new Uint8Array(nt); for (let i = 0; i < w.length; i++) if (w[i]) { const x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2]; U[i] = clamp((x * ex[0] + y * ex[1] + z * ex[2] - a0) / cell, 1, gx - 2); V[i] = clamp((x * ey[0] + y * ey[1] + z * ey[2] - b0) / cell, 1, gy - 2); W[i] = x * d[0] + y * d[1] + z * d[2]; } for (let t = 0; t < nt; t++) if (w[I[3 * t]] || w[I[3 * t + 1]] || w[I[3 * t + 2]]) pick[t] = 1; raster(M, I, pick); return M; }
const DISC = new Map(); function disc(r) { let l = DISC.get(r); if (!l) { l = []; const n = Math.ceil(r); for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) if (i * i + j * j <= r * r) l.push([i, j]); l.sort((a, b) => a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2); DISC.set(r, l); } return l; }
// can the middle of triangle t leave along this pull, give or take the tolerance
function clearAt(M, I, t, ds) { const a = I[3 * t], b = I[3 * t + 1], c = I[3 * t + 2], u = (M.U[a] + M.U[b] + M.U[c]) / 3, v = (M.V[a] + M.V[b] + M.V[c]) / 3, w = (M.W[a] + M.W[b] + M.W[c]) / 3 + 0.04, i = Math.round(u), j = Math.round(v); if (M.top[j * M.gx + i] <= w) return true; for (let e = 1; e < ds.length; e++) { const x = i + ds[e][0], y = j + ds[e][1]; if (x < 0 || y < 0 || x >= M.gx || y >= M.gy || M.top[y * M.gx + x] <= w) return true; } return false; }
const cellFor = P => { let m = 0; for (let i = 0; i < P.length; i++) { const v = Math.abs(P[i]); if (v > m) m = v; } return clamp(Math.ceil(m / 1400 * 25) / 25, 0.2, 0.32); };
// which triangles catch, each with its own part
function catches(P, I, lab, dirs, owner) { let low = 1e9; for (let i = 2; i < P.length; i += 3) if (P[i] < low) low = P[i]; low += 4.5; const nt = I.length / 3, out = new Uint8Array(nt), cell = cellFor(P), ds = disc(REL_TOL / cell), who = []; let n = 0; dirs.forEach((d, q) => { const M = tops(P, I, d, cell, owner); for (let t = 0; t < nt; t++) if (lab[t] === q && P[3 * I[3 * t] + 2] >= low && !clearAt(M, I, t, ds)) { out[t] = 1; n++; if (owner) { const a = I[3 * t], b = I[3 * t + 1], c = I[3 * t + 2], y = Math.round((M.V[a] + M.V[b] + M.V[c]) / 3), x = Math.round((M.U[a] + M.U[b] + M.U[c]) / 3); for (const [e, g] of ds) { const k = M.own[(y + g) * M.gx + x + e]; if (k >= 0 && who[who.length - 1] !== k) who.push(k); } } } }); return { out, n, who }; }
// the last fraction of a millimetre: spots of the body still behind an edge slide out from under it
function fillOut(P, I, dirs, rounds = 24, lab0) {
  let low = 1e9; for (let i = 2; i < P.length; i += 3) if (P[i] < low) low = P[i]; low += 4.5; // the rim of the spare is open below
  const nt = I.length / 3, nv = P.length / 3, cell = cellFor(P), ds = disc(REL_BODY / cell), wide = disc(9 / cell), mv = new Float32Array(P.length), w = new Uint8Array(nv); let first = -1, left = 0, masks, best = null, bestAt = 0, Ms = null; const trail = [];
  for (let it = 0; ; it++) {
    Ms = it % 3 ? Ms.map(M => moved(M, P, I, w)) : dirs.map(d => tops(P, I, d, cell)); masks = Ms.map((M, q) => { const m = new Uint8Array(nt); for (let t = 0; t < nt; t++) if ((!lab0 || lab0[t] === q) && (P[3 * I[3 * t] + 2] < low || clearAt(M, I, t, ds))) m[t] = 1; return m; });
    const bad = []; for (let t = 0; t < nt; t++) { let ok = false; for (const m of masks) if (m[t]) { ok = true; break; } if (!ok) bad.push(t); } left = bad.length; trail.push(left); if (first < 0) first = left; if (!best || left < best.left) bestAt = it, best = { left, masks, bad, P: P.slice() }; if (!left || it >= rounds || !it && left > 6000 && rounds < 9) break;
    if (it - bestAt > 2) break;
    // vertices behind an edge slide to the nearest way out; a facet that bridges a ridge gives its nearest corner to the ridge
    const room = (M, u, v, z, lim) => { const i = Math.round(u), j = Math.round(v); let bd = 1e9, bx = 0, by = 0; for (const [c, d] of wide) { const r0 = Math.sqrt(c * c + d * d); if (r0 > lim + 1 || r0 > bd + 1) break; const x = i + c, y = j + d, r = hyp(x - u, y - v); if (r < bd && (x < 0 || y < 0 || x >= M.gx || y >= M.gy || M.top[y * M.gx + x] <= z)) { bd = r; bx = x - u; by = y - v; } } return [bd, bx, by]; };
    w.fill(0); mv.fill(0); const st = new Uint8Array(nv), F = Ms.map((_, q) => pullFrame(dirs[q]));
    const put = (v, x, y, z) => { if (w[v]) return; w[v] = 1; mv[3 * v] = x; mv[3 * v + 1] = y; mv[3 * v + 2] = z; };
    for (const t of bad) { let mine = true; for (let e = 0; e < 3; e++) { const v = I[3 * t + e]; if (!st[v]) { let b = [1e9, 0, 0], k = 0; Ms.forEach((M, q) => { const r = room(M, M.U[v], M.V[v], M.W[v] + 0.03, Math.min(9 / cell, b[0])); if (r[0] < b[0]) { b = r; k = q; } }); st[v] = b[0] * cell > REL_BODY * 0.8 ? 2 : 1; if (st[v] === 2 && b[0] < 1e8) put(v, ...[0, 1, 2].map(e2 => (F[k][0][e2] * b[1] + F[k][1][e2] * b[2]) * cell)); } if (st[v] === 2) mine = false; }
      if (!mine) continue; const a = 3 * I[3 * t], b = 3 * I[3 * t + 1], c = 3 * I[3 * t + 2], C = [0, 1, 2].map(e => (P[a + e] + P[b + e] + P[c + e]) / 3), n = unit3(cross3([P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]])); let g = null;
      for (let s = 0.1; s < 5 && !g; s += 0.15) { const X = C.map((v, e) => v + n[e] * s); for (let q = 0; q < dirs.length && !g; q++) { const M = Ms[q], L = (f, o) => (X[0] * f[0] + X[1] * f[1] + X[2] * f[2] - o) / cell; if (room(M, L(F[q][0], M.a0), L(F[q][1], M.b0), X[0] * dirs[q][0] + X[1] * dirs[q][1] + X[2] * dirs[q][2] + 0.03, 0.9)[0] < 0.75) g = X; } }
      if (!g) continue; if (it > 5 && it % 2) { for (const v of [a, b, c]) put(v / 3, g[0] - P[v], g[1] - P[v + 1], g[2] - P[v + 2]); continue; } let bv = -1, bd = 1e9; for (const v of [a, b, c]) { const d = (P[v] - g[0]) ** 2 + (P[v + 1] - g[1]) ** 2 + (P[v + 2] - g[2]) ** 2; if (d < bd && !w[v / 3]) { bd = d; bv = v; } } if (bv >= 0) put(bv / 3, g[0] - P[bv], g[1] - P[bv + 1], g[2] - P[bv + 2]); }
    for (let v = 0; v < nv; v++) if (w[v]) { for (let e = 0; e < 3; e++) P[3 * v + e] += mv[3 * v + e]; if (P[3 * v + 2] < 0 && P[3 * v + 2] > -1) P[3 * v + 2] = 0; }
  }
  P.set(best.P); if (best.left && best.left < 400) { const n = tidy(P, I, dirs, lab0); if (n >= best.left) P.set(best.P); else { const Ms = dirs.map(d => tops(P, I, d, cell)); best.masks = Ms.map((M, q) => { const m = new Uint8Array(nt); for (let t = 0; t < nt; t++) if ((!lab0 || lab0[t] === q) && (P[3 * I[3 * t] + 2] < low || clearAt(M, I, t, ds))) m[t] = 1; return m; }); best.bad = []; for (let t = 0; t < nt; t++) if (!best.masks.some(m => m[t])) best.bad.push(t); best.left = best.bad.length; trail.push(best.left); } }
  return { trail, bad: best.bad, masks: best.masks, first: first / nt * 100, left: best.left / nt * 100 };
}
// the last look at a finished surface, on two different maps. Where something still catches, the skin around it gives way until it is clear.
// relabel: near a parting line a facet may also go over to the neighbouring part
function caught(P, I, lab, dirs, sure) {
  let low = 1e9; for (let i = 2; i < P.length; i += 3) if (P[i] < low) low = P[i]; low += 4.5; const nt = I.length / 3, c0 = cellFor(P), out = new Uint8Array(nt), who = new Map(), clear = []; let n = 0;
  for (const cell of sure ? [c0, c0 * 0.83] : [c0]) { const ds = disc((REL_TOL + (sure ? 0.02 : 0)) / cell); dirs.forEach((d, q) => { const M = tops(P, I, d, cell, true); clear.push([q, t => clearAt(M, I, t, ds)]);
    for (let t = 0; t < nt; t++) if (lab[t] === q && P[3 * I[3 * t] + 2] >= low && !clearAt(M, I, t, ds)) { if (!out[t]) n++; out[t] = 1; const a = I[3 * t], b = I[3 * t + 1], e = I[3 * t + 2], k = M.own[Math.round((M.V[a] + M.V[b] + M.V[e]) / 3) * M.gx + Math.round((M.U[a] + M.U[b] + M.U[e]) / 3)]; if (k >= 0) who.set(t, k); } }); }
  return { n, out, who, low, may: (t, q) => clear.every(([u, f]) => u !== q || f(t)) };
}
// one spot: small changes to the skin around it are tried on a piece of the map, the smallest one that clears it stays
function mender(P, I, lab, dirs, from, L, c) {
  const nt = I.length / 3, cells = [cellFor(P), cellFor(P) * 0.83], fr = dirs.map(pullFrame);
  const near = (seeds, R) => { const D = new Map(seeds.map(v => [v, 0])), Q = seeds.slice(); for (let h = 0; h < Q.length; h++) { const v = Q[h], d = D.get(v); for (let e = c[v]; e < c[v + 1]; e++) { const u = L[e], g = d + hyp(P[3 * u] - P[3 * v], P[3 * u + 1] - P[3 * v + 1], P[3 * u + 2] - P[3 * v + 2]); if (g < R && !(D.get(u) <= g)) { D.set(u, g); Q.push(u); } } } return D; };
  return (spot, low, round) => {
    const RM = 9, m = spot.m, W = RM + 4, wins = dirs.map((d, q) => { const [ex, ey] = fr[q], uc = m[0] * ex[0] + m[1] * ex[1] + m[2] * ex[2], vc = m[0] * ey[0] + m[1] * ey[1] + m[2] * ey[2], F = [], vs = new Set(); for (let t = 0; t < nt; t++) { let a = 1e9, b = -1e9, e = 1e9, g = -1e9; for (let k = 0; k < 3; k++) { const v = 3 * I[3 * t + k], u = P[v] * ex[0] + P[v + 1] * ex[1] + P[v + 2] * ex[2] - uc, w = P[v] * ey[0] + P[v + 1] * ey[1] + P[v + 2] * ey[2] - vc; if (u < a) a = u; if (u > b) b = u; if (w < e) e = w; if (w > g) g = w; } if (b > -W && a < W && g > -W && e < W) { F.push(t); for (let k = 0; k < 3; k++) vs.add(I[3 * t + k]); } } return { d, q, ex, ey, uc, vc, F, vs: [...vs], own: F.filter(t => lab[t] === q) }; }).filter(w => w.own.length);
    const U = new Float32Array(P.length / 3), V = new Float32Array(P.length / 3), Z = new Float32Array(P.length / 3);
    const count = lim => { let n = 0; for (const w of wins) { for (const cell of cells) { const g = Math.ceil(2 * W / cell) + 1, top = new Float32Array(g * g).fill(-1e9), ds = disc((REL_TOL + 0.02) / cell), { d, ex, ey, uc, vc } = w, uo = Math.round((uc - W) / cell), vo = Math.round((vc - W) / cell); // same map points as the whole map
        for (const v of w.vs) { const x = P[3 * v], y = P[3 * v + 1], z = P[3 * v + 2]; U[v] = (x * ex[0] + y * ex[1] + z * ex[2]) / cell - uo; V[v] = (x * ey[0] + y * ey[1] + z * ey[2]) / cell - vo; Z[v] = x * d[0] + y * d[1] + z * d[2]; }
        for (const t of w.F) { const a = I[3 * t], b = I[3 * t + 1], e = I[3 * t + 2], x0 = U[a], y0 = V[a], x1 = U[b], y1 = V[b], x2 = U[e], y2 = V[e], den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2); if (den < 1e-9 && den > -1e-9) continue; const i0 = Math.max(0, Math.ceil(Math.min(x0, x1, x2) - 1e-6)), i1 = Math.min(g - 1, Math.floor(Math.max(x0, x1, x2) + 1e-6)), j0 = Math.max(0, Math.ceil(Math.min(y0, y1, y2) - 1e-6)), j1 = Math.min(g - 1, Math.floor(Math.max(y0, y1, y2) + 1e-6)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const l = ((y1 - y2) * (i - x2) + (x2 - x1) * (j - y2)) / den, k = ((y2 - y0) * (i - x2) + (x0 - x2) * (j - y2)) / den; if (l < -1e-5 || k < -1e-5 || l + k > 1.00001) continue; const h = l * Z[a] + k * Z[b] + (1 - l - k) * Z[e]; if (h > top[j * g + i]) top[j * g + i] = h; } }
        for (const t of w.own) { const a = I[3 * t], b = I[3 * t + 1], e = I[3 * t + 2]; if (P[3 * a + 2] < low) continue; const i = Math.round((U[a] + U[b] + U[e]) / 3), j = Math.round((V[a] + V[b] + V[e]) / 3), h = (Z[a] + Z[b] + Z[e]) / 3 + 0.04; if (i < 3 || j < 3 || i > g - 4 || j > g - 4) continue; let ok = false; for (const [x, y] of ds) if (top[(j + y) * g + i + x] <= h) { ok = true; break; } if (!ok && ++n >= lim) return n; } } } return n; };
    let left = count(1e9); if (!left) return; const T3 = [0, 1, 2].map(e => I[3 * spot.t + e]), B3 = [0, 1, 2].map(e => I[3 * spot.by + e]), seeds = [T3, B3, [T3[0]], [T3[1]], [T3[2]], [B3[0]], [B3[1]], [B3[2]], T3][round], first = [0, 0, 0, 0, 0, 0, 0, 0, 12][round], D = near(seeds, RM), all = [...D.keys()].filter(v => v >= from && P[3 * v + 2] >= low - 1.5), was = new Map(all.map(v => [v, [P[3 * v], P[3 * v + 1], P[3 * v + 2]]])), back = () => { for (const [v, x] of was) { P[3 * v] = x[0]; P[3 * v + 1] = x[1]; P[3 * v + 2] = x[2]; } };
    const a = T3.map(v => [P[3 * v], P[3 * v + 1], P[3 * v + 2]]), N = unit3(cross3([0, 1, 2].map(e => a[1][e] - a[0][e]), [0, 1, 2].map(e => a[2][e] - a[0][e]))), ways = [N, N.map(q => -q), ...dirs, ...fr.flat(), ...fr.flat().map(d => d.map(q => -q))]; let win = null, size = 0;
    const set = (v, x, y, z) => { P[3 * v] = x; P[3 * v + 1] = y; if (was.get(v)[2] > 0.01) P[3 * v + 2] = Math.max(0.01, z); else if (was.get(v)[2] < -0.01) P[3 * v + 2] = Math.min(-0.01, z); };
    const test = () => { const n = count(left + 1); if (n < left || win && n === left) { let s = 0; for (const [v, x] of was) s += hyp(P[3 * v] - x[0], P[3 * v + 1] - x[1], P[3 * v + 2] - x[2]); if (n < left || s < size) { left = n; size = s; win = new Map(all.map(v => [v, [P[3 * v], P[3 * v + 1], P[3 * v + 2]]])); } } };
    for (const R of [1.2, 2, 3.2, 5, RM]) { const at = all.filter(v => D.get(v) < R); if (!at.length) continue;
      for (const n of [3, 12, 50]) { for (let s = 0; s < n; s++) for (const v of at) { const e0 = c[v], e1 = c[v + 1]; let x = 0, y = 0, z = 0; for (let e = e0; e < e1; e++) { const u = 3 * L[e]; x += P[u]; y += P[u + 1]; z += P[u + 2]; } const k = 1 / (e1 - e0); set(v, x * k, y * k, z * k); } test(); back(); }
      let from1 = was; if (first) { for (let s = 0; s < first; s++) for (const v of at) { let x = 0, y = 0, z = 0; const e0 = c[v], e1 = c[v + 1]; for (let e = e0; e < e1; e++) { const u = 3 * L[e]; x += P[u]; y += P[u + 1]; z += P[u + 2]; } const k = 1 / (e1 - e0); set(v, x * k, y * k, z * k); } from1 = new Map(at.map(v => [v, [P[3 * v], P[3 * v + 1], P[3 * v + 2]]])); back(); }
      for (const h of [0.25, 0.5, 0.9, 1.5, 2.4]) if (h < R || seeds.length < 3 && h < 2 * R) for (const d of ways) { for (const v of at) { const x = from1.get(v), q = D.get(v) / R, f = h * (1 - q * q) ** 2; set(v, x[0] + d[0] * f, x[1] + d[1] * f, x[2] + d[2] * f); } test(); back(); } if (!left) break; }
    if (win) for (const [v, x] of win) { P[3 * v] = x[0]; P[3 * v + 1] = x[1]; P[3 * v + 2] = x[2]; }
  };
}
function polish(P, I, lab, dirs, from, relabel) {
  const nv = P.length / 3, nt = I.length / 3, { c, L } = links(I, nv); let best = null, r = null, stall = 0; const trail = [], mend = mender(P, I, lab, dirs, from, L, c);
  const swap = () => { if (!relabel || !r.n) return; for (let t = 0; t < nt; t++) if (r.out[t]) for (let q = 0; q < dirs.length; q++) if (q !== lab[t] && r.may(t, q)) { let by = false; for (let e = 0; e < 3 && !by; e++) for (let g = at[I[3 * t + e]]; g < at[I[3 * t + e] + 1]; g++) if (lab[of[g]] === q) { by = true; break; } if (by) { lab[t] = q; r.out[t] = 0; r.n--; break; } } };
  let at = null, of = null; const fans = () => { at = new Int32Array(nv + 1); for (const v of I) at[v + 1]++; for (let v = 0; v < nv; v++) at[v + 1] += at[v]; const p = at.slice(); of = new Int32Array(I.length); for (let e = 0; e < I.length; e++) of[p[I[e]]++] = e / 3 | 0; };
  for (let it = 0; it < 27; it++) {
    r = caught(P, I, lab, dirs, true); if (r.n && !at) fans(); swap(); trail.push(r.n); if (globalThis.DBG) console.log('round', it, r.n, Date.now() % 1e6); if (!best || r.n < best.n) { best = { n: r.n, P: P.slice(), lab: lab.slice(), out: r.out }; stall = 0; } else if (++stall > 8) break; if (!r.n || r.n > 3000) break;
    const mid = t => [0, 1, 2].map(e => (P[3 * I[3 * t] + e] + P[3 * I[3 * t + 1] + e] + P[3 * I[3 * t + 2] + e]) / 3), spots = []; for (let t = 0; t < nt; t++) if (r.out[t]) { const m = mid(t); if (!spots.some(s => hyp(s.m[0] - m[0], s.m[1] - m[1], s.m[2] - m[2]) < 5)) spots.push({ t, m, by: r.who.has(t) ? r.who.get(t) : t }); if (spots.length > 40) break; }
    for (const s of spots) mend(s, r.low, it % 9);
  }
  P.set(best.P); lab.set(best.lab); if (globalThis.DBG) console.log('polish', trail.join()); return best;
}
// a handful of facets left: each corner tries small steps until every facet around it is clear
function tidy(P, I, dirs, lab, rounds = 6) {
  let low = 1e9; for (let i = 2; i < P.length; i += 3) if (P[i] < low) low = P[i]; low += 4.5; const nt = I.length / 3, cell = cellFor(P), ds = disc((lab ? REL_TOL - 0.06 : REL_BODY) / cell), F = dirs.map(pullFrame); let best = null, first = -1;
  for (let it = 0; it <= rounds; it++) {
    const Ms = dirs.map(d => tops(P, I, d, cell)), ok = (x, y, z, t) => { for (let q = 0; q < Ms.length; q++) { if (lab && lab[t] !== q) continue; const M = Ms[q], [ex, ey] = F[q], d = dirs[q], i = Math.round((x * ex[0] + y * ex[1] + z * ex[2] - M.a0) / cell), j = Math.round((x * ey[0] + y * ey[1] + z * ey[2] - M.b0) / cell), w = x * d[0] + y * d[1] + z * d[2] + 0.03; for (const [a, b] of ds) { const k = i + a, l = j + b; if (k < 0 || l < 0 || k >= M.gx || l >= M.gy || M.top[l * M.gx + k] <= w) return true; } } return false; };
    const clear = t => { const a = 3 * I[3 * t], b = 3 * I[3 * t + 1], c = 3 * I[3 * t + 2]; return P[a + 2] < low || ok((P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3, t); };
    const bad = []; for (let t = 0; t < nt; t++) if (!clear(t)) bad.push(t); if (first < 0) first = bad.length; if (!best || bad.length < best.n) best = { n: bad.length, P: P.slice() }; if (!bad.length || it === rounds || bad.length > 400) break;
    const mark = new Set(); for (const t of bad) for (let e = 0; e < 3; e++) mark.add(I[3 * t + e]); const ring = new Map([...mark].map(v => [v, []])); for (let t = 0; t < nt; t++) for (let e = 0; e < 3; e++) { const l = ring.get(I[3 * t + e]); if (l) l.push(t); }
    for (const [v, T] of ring) { const x0 = [P[3 * v], P[3 * v + 1], P[3 * v + 2]], N = [0, 0, 0], nb = new Set(); let was = 0; if (x0[2] < 0.01) continue; for (const t of T) { if (!clear(t)) was++; const [a, b, c] = [0, 1, 2].map(e => [0, 1, 2].map(g => P[3 * I[3 * t + e] + g])), n = cross3([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]); for (let e = 0; e < 3; e++) { N[e] += n[e]; nb.add(I[3 * t + e]); } } if (!was) continue; const n = unit3(N), tr = [], rnd = 1 + it * 0.35; for (const s of [0.15, 0.3, 0.5, 0.8, 1.2, 1.7]) { tr.push([s * rnd, n]); tr.push([-s * rnd * 0.6, n]); for (const d of dirs) tr.push([s * rnd, d]); for (const [ex, ey] of F) for (const d of [ex, ey, ex.map(q => -q), ey.map(q => -q)]) tr.push([s * rnd, d]); } for (const u of nb) if (u !== v) { const d = [0, 1, 2].map(e => P[3 * u + e] - x0[e]); for (const s of [0.3, 0.6, 0.9]) tr.push([s, d]); }
      let bs = was, bx = x0, bm = 1e9; for (const [s, d] of tr) { const len = Math.abs(s) * hyp(...d); for (let e = 0; e < 3; e++) P[3 * v + e] = x0[e] + d[e] * s; if (P[3 * v + 2] < 0.01) continue; let c = 0; for (const t of T) if (!clear(t) && ++c > bs) break; if (c < bs || c === bs && c < was && len < bm) { bs = c; bm = len; bx = x0.map((q, e) => q + d[e] * s); } } for (let e = 0; e < 3; e++) P[3 * v + e] = bx[e]; }
  }
  P.set(best.P); if (globalThis.DBG) console.log('tidy', first, best.n); return best.n;
}
// base + relief: relief shrinks wherever it hooks; the base alone is clean, so this always ends clean
function holdBack(B, V, I, lab, dirs) {
  const nv = B.length / 3, P = new Float32Array(B.length), { c, L } = links(I, nv), m = new Float32Array(nv), t = new Float32Array(nv); let first = 0, r = null; const nt = I.length / 3;
  for (let it = 0; it < 34; it++) {
    for (let i = 0; i < P.length; i++) P[i] = B[i] + V[i]; r = catches(P, I, lab, dirs, true); if (!it) first = r.n; if (!r.n) break;
    m.fill(0); let live = 0; const mark = q => { for (let e = 0; e < 3; e++) { const v = I[3 * q + e]; if (V[3 * v] || V[3 * v + 1] || V[3 * v + 2]) { m[v] = 1; live++; } } }; for (let q = 0; q < nt; q++) if (r.out[q]) mark(q); for (const q of r.who) mark(q); if (globalThis.DBG) console.log(it, r.n, live); if (!live) break;
    for (let s = 0; s < Math.min(16, 4 + (it >> 1)); s++) { t.set(m); for (let i = 0; i < nv; i++) if (m[i] < 1) { let v = 0; for (let e = c[i]; e < c[i + 1]; e++) { const q = m[L[e]]; if (q > v) v = q; } if (v * 0.8 > t[i]) t[i] = v * 0.8; } m.set(t); }
    const f = it < 31 ? r.n < 300 && r.n < first / 4 ? 0.65 : Math.min(0.6, 0.22 + 0.03 * it) : 1; for (let i = 0; i < nv; i++) if (m[i] > 0.05) { const s = 1 - f * m[i]; V[3 * i] *= s; V[3 * i + 1] *= s; V[3 * i + 2] *= s; }
  }
  return { P, n: r.n, first: first / nt * 100, left: r.n / nt * 100, bad: r.out };
}
// true distances from a lattice of signed values
function distances(V, n, h) {
  const [nx, ny, nz] = n, sx = nx, sz = nx * ny, N = V.length, D = new Float32Array(N).fill(1e6);
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1, q = k * sz + j * sx + 1; i < nx - 1; i++, q++) { const v = V[q], s = v < 0; if ((V[q + 1] < 0) !== s || (V[q - 1] < 0) !== s || (V[q + sx] < 0) !== s || (V[q - sx] < 0) !== s || (V[q + sz] < 0) !== s || (V[q - sz] < 0) !== s) { const g = hyp(V[q + 1] - V[q - 1], V[q + sx] - V[q - sx], V[q + sz] - V[q - sz]) / (2 * h); D[q] = Math.min(h * 1.2, Math.abs(v) / Math.max(g, 0.05)); } }
  const go = (a, b, c) => { for (let k = c > 0 ? 0 : nz - 1; k >= 0 && k < nz; k += c) for (let j = b > 0 ? 0 : ny - 1; j >= 0 && j < ny; j += b) for (let i = a > 0 ? 0 : nx - 1; i >= 0 && i < nx; i += a) {
    const q = k * sz + j * sx + i, d0 = D[q]; let x = Math.min(i ? D[q - 1] : 1e6, i < nx - 1 ? D[q + 1] : 1e6), y = Math.min(j ? D[q - sx] : 1e6, j < ny - 1 ? D[q + sx] : 1e6), z = Math.min(k ? D[q - sz] : 1e6, k < nz - 1 ? D[q + sz] : 1e6), w; if (x > y) { w = x; x = y; y = w; } if (y > z) { w = y; y = z; z = w; } if (x > y) { w = x; x = y; y = w; } if (x + h * 0.05 >= d0) continue;
    let d = x + h; if (d > y) { d = (x + y + Math.sqrt(Math.max(0, 2 * h * h - (x - y) ** 2))) / 2; if (d > z) { const s = x + y + z; d = (s + Math.sqrt(Math.max(0, s * s - 3 * (x * x + y * y + z * z - h * h)))) / 3; } } if (d < d0) D[q] = d; } };
  for (const c of [1, -1]) for (const b of [1, -1]) for (const a of [1, -1]) go(a, b, c); for (let q = 0; q < N; q++) if (V[q] < 0) D[q] = -D[q]; return D;
}
// a field sampled on a lattice, closely near its skin and roughly elsewhere
function onLattice(f, o, n, h) {
  const [nx, ny, nz] = n, sz = nx * ny, V = new Float32Array(sz * nz);
{ const B = 4, cx = Math.ceil(nx / B) + 1, cy = Math.ceil(ny / B) + 1, cz = Math.ceil(nz / B) + 1, C = new Float32Array(cx * cy * cz), band = B * h * 1.3 + 0.5; for (let k = 0, q = 0; k < cz; k++) for (let j = 0; j < cy; j++) for (let i = 0; i < cx; i++) C[q++] = f(o[0] + i * B * h, o[1] + j * B * h, o[2] + k * B * h);
    for (let k = 0; k < cz - 1; k++) for (let j = 0; j < cy - 1; j++) for (let i = 0; i < cx - 1; i++) { const q = (k * cy + j) * cx + i; let near = false, s = 0; for (let c = 0; c < 8; c++) { const v = C[q + (c & 1) + (c >> 1 & 1) * cx + (c >> 2) * cx * cy]; s += v / 8; if (Math.abs(v) < band) near = true; } for (let a = k * B; a < Math.min(nz, k * B + B); a++) for (let b = j * B; b < Math.min(ny, j * B + B); b++) for (let c = i * B; c < Math.min(nx, i * B + B); c++) V[a * sz + b * nx + c] = near ? f(o[0] + c * h, o[1] + b * h, o[2] + a * h) : s; } }
  return V;
}
// along pull d, how much room the tightest place on the way out leaves; the way opens a little as it goes (draft)
function wayOut(D, n, h, d, sd, firm) { // firm (0..1 per cell): opens faster, for walls inside pockets
  const [nx, ny, nz] = n, sz = nx * ny, N = D.length, span = hyp(nx, ny, nz), floor = -5 * h; let g = Float32Array.from(D), t = new Float32Array(N); for (let q = 0; q < N; q++) if (g[q] < floor) g[q] = floor;
  for (let s = 1; s < span; s *= 2) {
    const dx = d[0] * s, dy = d[1] * s, dz = d[2] * s, ix = Math.floor(dx), iy = Math.floor(dy), iz = Math.floor(dz), a = dx - ix, b = dy - iy, c = dz - iz, dn = s * h * sd, df = (s > 1 ? 0.08 * s * h : 0) + (s > 2 ? 0.12 * h : 0), W = []; for (let e = 0; e < 8; e++) { const w = (e & 1 ? a : 1 - a) * (e & 2 ? b : 1 - b) * (e & 4 ? c : 1 - c); if (w > 1e-6) W.push([w, (iz + (e >> 2)) * sz + (iy + (e >> 1 & 1)) * nx + ix + (e & 1)]); }
    const x0 = Math.max(0, -ix), x1 = Math.min(nx, nx - ix - 1), y0 = Math.max(0, -iy), y1 = Math.min(ny, ny - iy - 1), z0 = Math.max(0, -iz), z1 = Math.min(nz, nz - iz - (c > 1e-6 ? 1 : 0)), f8 = W.length > 4; while (W.length < 8) W.push([0, 0]); const [[w0, o0], [w1, o1], [w2, o2], [w3, o3], [w4, o4], [w5, o5], [w6, o6], [w7, o7]] = W; t.set(g);
    for (let k = z0; k < z1; k++) for (let j = y0; j < y1; j++) for (let q = k * sz + j * nx + x0, e = q + x1 - x0; q < e; q++) { const was = g[q]; if (was <= floor) continue; let v = w0 * g[q + o0] + w1 * g[q + o1] + w2 * g[q + o2] + w3 * g[q + o3] - dn; if (f8) v += w4 * g[q + o4] + w5 * g[q + o5] + w6 * g[q + o6] + w7 * g[q + o7]; if (firm) v -= df * firm[q]; if (v < was) t[q] = v < floor ? floor : v; }
    const w = g; g = t; t = w; }
  return g;
}
// the fewest pulls that leave little clay to add: measured as clay, on a coarse lattice of the body
function softPlan(p) {
  const F = freeField(p), fx = p.moldMode === 'fixed', deg = Math.PI / 180, even = (n, a0) => Array.from({ length: n }, (_, i) => { const a = a0 + (i + 0.5) / n * TAU; return [Math.cos(a), Math.sin(a), 0]; }), h = clamp(Math.max(p.height, p.width) / 52, 3, 9), o = [0, 1, 2].map(i => F.box.mn[i] - 2.5 * h), n = [0, 1, 2].map(i => Math.ceil((F.box.mx[i] - o[i]) / h) + 3), N = n[0] * n[1] * n[2], D = distances(onLattice(F.f0, o, n, h), n, h), sd = Math.sin(clamp(p.draft, 0.5, 6) * deg), z0 = Math.ceil((1 - o[2]) / h) * n[0] * n[1];
  let body = 0; const at = [], far = []; for (let q = z0; q < N; q++) if (D[q] < 0) body++; else if (D[q] < 1e5) { at.push(q); far.push(0.6 + Math.min(4, D[q] / 7)); } // clay in the open shows more than clay in a corner
  const see = d => { const g = wayOut(D, n, h, d, sd), m = new Uint8Array(at.length); for (let i = 0; i < m.length; i++) if (g[at[i]] >= -0.35 * h) m[i] = 1; return m; };
  if (fx) { const k = clamp(Math.round(p.moldParts), 2, 8), dirs = even(k, p.seamRotation * deg), ms = dirs.map(see); let c = 0; for (let i = 0; i < at.length; i++) if (!ms.some(m => m[i])) c += far[i]; return { dirs, table: [{ N: k, phi0: 0, lock: c / (body || 1) * 100 }] }; }
  const K = 36, C = []; for (let i = 0; i < K; i++) C.push([Math.cos(i / K * TAU), Math.sin(i / K * TAU), 0]); for (const e of [30, 55]) for (let i = 0; i < 12; i++) C.push([Math.cos(i / 12 * TAU) * Math.cos(e * deg), Math.sin(i / 12 * TAU) * Math.cos(e * deg), Math.sin(e * deg)]); C.push([0, 0, 1]);
  const M = C.map(see), mx = clamp(Math.round(p.moldMax), 2, 8), left = S => { let c = 0; for (let i = 0; i < at.length; i++) { let ok = 0; for (const s of S) if (M[s][i]) { ok = 1; break; } if (!ok) c += far[i]; } return c / (body || 1) * 100; };
  // the pocket nothing sees is only looked at once
  let S = null, b = 1e9; for (let i = 0; i < K / 2; i++) { const v = left([i, i + K / 2]); if (v < b - 1e-6) { b = v; S = [i, i + K / 2]; } } const T = [{ N: 2, phi0: 0, lock: b, S }], dot = (i, j) => C[i][0] * C[j][0] + C[i][1] * C[j][1] + C[i][2] * C[j][2];
  const grounded = S => { const a = S.filter(i => C[i][2] === 0).map(i => i / K * TAU).sort((x, y) => x - y); return a.length > 1 && a.every((v, i) => (i + 1 < a.length ? a[i + 1] : a[0] + TAU) - v < 185 * deg); };
  for (let k = 3; k <= mx && T[T.length - 1].lock > 0.15; k++) { // add the best pull, then let every pull look for a better place
    let best = 1e9, bi = -1; const P = T[T.length - 1].S; for (let i = 0; i < C.length; i++) { if (P.some(j => dot(i, j) > 0.6)) continue; const v = left([...P, i]); if (v < best) { best = v; bi = i; } } if (bi < 0) break; let Q = [...P, bi];
    for (let r = 0; r < 2; r++) for (let e = 0; e < Q.length; e++) { let v0 = best, w = Q[e]; for (let i = 0; i < C.length; i += i < K && k > 3 ? 2 : 1) { if (Q.some((j, x) => x !== e && dot(i, j) > 0.6)) continue; const R = Q.slice(); R[e] = i; if (!grounded(R)) continue; const v = left(R); if (v < v0 - 1e-6) { v0 = v; w = i; } } Q[e] = w; best = v0; }
    T.push({ N: k, phi0: 0, lock: best, S: Q });
  }
  let pick = T[T.length - 1]; for (const q of T) if (q.lock < 0.3 || q.lock <= pick.lock + 0.4) { pick = q; break; } // softening comes before more parts
  const dirs = pick.S.map(i => C[i]).sort((a, b) => (a[2] > 0.9) - (b[2] > 0.9) || Math.atan2(a[1], a[0]) - Math.atan2(b[1], b[0])); return { dirs, table: T.map(({ N, phi0, lock }) => ({ N, phi0, lock })) };
}
// inside pockets, notches and ragged crests fill up to their surroundings: only ever adds clay
function melt(D, w, n, r, times) {
  const N = D.length, B = new Float32Array(N), T = new Float32Array(N), st = [1, n[0], n[0] * n[1]], k = 1 / (2 * r + 1);
  for (let it = 0; it < times; it++) { B.set(D); for (let a = 0; a < 3; a++) { const s = st[a], m = n[a]; T.set(B); for (let q = 0; q < N; q++) { const i = Math.floor(q / s) % m; if (i) continue; let v = 0; for (let e = 0; e < 2 * r + 1 && e < m; e++) v += T[q + e * s]; for (let e = r; e < m - r; e++) { B[q + e * s] = v * k; if (e + r + 1 < m) v += T[q + (e + r + 1) * s] - T[q + (e - r) * s]; } } } for (let q = 0; q < N; q++) if (w[q] > 0 && B[q] < D[q]) D[q] += (B[q] - D[q]) * w[q]; }
}
// the lattice leaves a faint ripple on added walls: even it out, only there
function calm(g, D0, n, h) { const [nx, ny, nz] = n, sz = nx * ny, N = g.length, w = new Uint8Array(N); for (let q = sz + nx + 1; q < N - sz - nx - 1; q++) if (g[q] < D0[q] - 0.25 * h && g[q] > -3 * h && g[q] < 3 * h) w[q] = 1; const t = g.slice(); for (let it = 0; it < 2; it++) { t.set(g); for (let q = 0; q < N; q++) if (w[q]) g[q] = t[q] * 0.4 + 0.1 * (t[q - 1] + t[q + 1] + t[q - nx] + t[q + nx] + t[q - sz] + t[q + sz]); } }
// the smallest body around f that a mold with these pulls lets go: a point stays plaster only if one part can carry it straight out through a slightly opening cone
const PLUG = [4, 7, 12, 19, 28, 40], LVL = new Map(); // spots where a pocket still catches swell softly, a little more each time
const hashOf = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };
const spotsOf = k => LVL.get(k) || SPOTS[hashOf(k)] || []; // the starting forms bring their softened places along
let RFC = { k: '', v: null }; const SEAM = 0.5; // how far the walls of two mold parts melt into each other: no visible line on a smooth skin
const lvKey = p => bodyKey(p) + [p.moldMode, p.moldParts, p.moldMax, p.seamRotation, p.draft].join();
function relField(p) {
  const spots = spotsOf(lvKey(p)), raw = freeField(p), dirs = pullsOf(p).dirs, dr = clamp(p.draft, 0.5, 6), key = raw.key + 'R' + JSON.stringify(dirs) + dr + 'S' + spots.length + (spots.length ? spots[spots.length - 1].map(v => v.toFixed(2)) : ''); if (RFC.k === key) return RFC.v;
  const box = raw.box, h = clamp(Math.max(p.height, p.width) / 110, 1.6, 5.2), o = [0, 1, 2].map(i => box.mn[i] - 4 * h - (i === 2 ? 6 : 0)), n = [0, 1, 2].map(i => Math.ceil((box.mx[i] - o[i]) / h) + 6), [nx, ny, nz] = n, sz = nx * ny, N = sz * nz, f = raw.f0, V = onLattice(f, o, n, h);
  const sd = Math.sin(dr * Math.PI / 180), G = new Float32Array(N), D0 = distances(V, n, h), Gs = []; let D = D0, pocket = null;
  if (spots.length) { const sw = new Float32Array(N); for (const [x, y, z, a] of spots) { const R = 3.2 * a + 9, lo = [x, y, z].map((v, e) => clamp(Math.floor((v - R - o[e]) / h), 0, n[e] - 1)), hi = [x, y, z].map((v, e) => clamp(Math.ceil((v + R - o[e]) / h), 0, n[e] - 1)); for (let c = lo[2]; c <= hi[2]; c++) for (let b = lo[1]; b <= hi[1]; b++) for (let e = lo[0]; e <= hi[0]; e++) { const u = hyp(o[0] + e * h - x, o[1] + b * h - y, o[2] + c * h - z) / R; if (u < 1) { const q = c * sz + b * nx + e, v = a * (1 - u * u) ** 2; if (v > sw[q]) sw[q] = v; } } } D = D0.slice(); for (let q = 0; q < N; q++) D[q] -= sw[q]; }
  const r3 = clamp(Math.max(p.height, p.width) * 0.04, 6, 18); let last = false; for (let pass = 0; ; pass++) { // again and again: the lattice blurs an answer a little, and softened clay wants looking at anew
    G.fill(-1e9); Gs.length = 0; for (const d of dirs) { const g = wayOut(D, n, h, d, sd, pass ? pocket : null); Gs.push(g); for (let q = 0; q < N; q++) if (g[q] > G[q]) G[q] = g[q]; }
    if (last) break; if (!pass) { // soften: the added clay flows into its neighbours with a rounded hollow instead of thin webs
      D = distances(G, n, h); const m = new Float32Array(N).fill(1); let any = 0; for (let q = 0; q < N; q++) if (D0[q] > 0.8 * h && D[q] < 0) { m[q] = -1; any++; }
      if (any) { const r = clamp(Math.max(p.height, p.width) * 0.04, 6, 18), Q = distances(m, n, h); pocket = new Float32Array(N); const E = new Float32Array(N); for (let q = 0; q < N; q++) E[q] = r - D[q]; const X = distances(E, n, h); for (let q = 0; q < N; q++) { const w = sstep(3.2 * r, 1.4 * r, Q[q]); if (w > 0) { const c = r - X[q]; if (c < D[q]) D[q] += (c - D[q]) * w; } pocket[q] = w; } melt(D, pocket, n, Math.max(1, Math.round(r / 2.5 / h)), 6); } else last = true;
    } else { D = distances(G, n, h); melt(D, pocket, n, Math.max(1, Math.round(r3 / 2.5 / h)), 5); last = pass > 1; }
  }
  // where nothing was filled the drawn body stays as it is; elsewhere every pull keeps its own smooth wall, and the walls meet in a clean line
  let add = 0; const on = new Uint8Array(N), Vs = Gs.map(g => { calm(g, D0, n, h); for (let q = 0; q < N; q++) { const e = g[q] - D0[q]; g[q] = e < -0.008 * h ? lerp(V[q], g[q] + (V[q] - D0[q]) * sstep(3.5 * h, 1.2 * h, Math.abs(D0[q])), sstep(0.008 * h, 0.04 * h, -e)) : V[q]; } return g; });
  for (let k = 3; k < nz - 3; k++) for (let j = 3; j < ny - 3; j++) for (let i = 3, q = k * sz + j * nx + 3; i < nx - 3; i++, q++) if (G[q] < D0[q] - 0.008 * h && G[q] < 3 * h && D0[q] > -3 * h) { if (V[q] > 0 && G[q] < 0 && k * h + o[2] > 0) add++; for (let c = -2; c <= 1; c++) for (let b = -2; b <= 1; b++) for (let a = -2; a <= 1; a++) on[q + c * sz + b * nx + a] = 1; }
  // also where no single part finds the drawn body untouched: one wall is filled on this side, the other on that side
  if (Vs.length < 9) { const c0 = new Uint8Array(N); for (const g of Vs) { const hit = new Uint8Array(N); for (let k = 3; k < nz - 3; k++) for (let j = 3; j < ny - 3; j++) for (let i = 3, q = k * sz + j * nx + 3; i < nx - 3; i++, q++) if (g[q] !== V[q] && Math.abs(D0[q]) < 3 * h) for (let c = -2; c <= 1; c++) for (let b = -2; b <= 1; b++) for (let a = -2; a <= 1; a++) hit[q + c * sz + b * nx + a] = 1; for (let q = 0; q < N; q++) c0[q] += hit[q]; } for (let q = 0; q < N; q++) if (c0[q] === Vs.length) on[q] = 1; }
  const who = new Uint8Array(N); for (let q = 0; q < N; q++) if (on[q]) { const lim = Math.min(G[q], 5 * h) - 4 * h; let m = 0; for (let e = 0; e < Vs.length; e++) if (Vs[e][q] >= lim) m |= 1 << e; who[q] = m || 255; }
  const S0 = splineOf(V, o, n, h, f), Ss = Vs.map(v => splineOf(v, o, n, h, f)), S = (x, y, z) => { const i = Math.floor((x - o[0]) / h), j = Math.floor((y - o[1]) / h), k = Math.floor((z - o[2]) / h); if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz || !on[k * sz + j * nx + i]) return S0(x, y, z); const w = who[k * sz + j * nx + i]; let m = -1e9, m2 = -1e9; for (let e = 0; e < Ss.length; e++) if (w >> e & 1) { const v = Ss[e](x, y, z); if (v > m) { m2 = m; m = v; } else if (v > m2) m2 = v; } if (m - m2 >= SEAM) return m; const d = m - m2, F0 = S0(x, y, z) - m; if (F0 < 1e-5) return m; const sk = SEAM * Math.tanh((6 * F0 + 3 * d / (1 + (d / (3 * F0)) ** 2)) / SEAM); return d < sk ? smax(m, m2, sk) : m; };
  // which walls stand at a point, for setting mesh corners exactly on the line where two of them meet
  const walls = (x, y, z, out) => { const i = Math.floor((x - o[0]) / h), j = Math.floor((y - o[1]) / h), k = Math.floor((z - o[2]) / h); if (z < 7 || i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz || !on[k * sz + j * nx + i]) return false; for (let e = 0; e < Ss.length; e++) out[e] = Ss[e](x, y, z); return true; };
  const fine = (x, y, z) => smax(S(x, y, z), -z, 5.5), v = { ...raw, f: fine, fine, mid: S, key, walls, area: 0, filled: add * h ** 3, dirs }; RFC = { k: key, v }; return v;
}
// corners of a mesh nearest to a ridge between two walls move onto it, so no facet cuts the ridge off
function setRidges(P, I, F, k0) {
  const nd = F.dirs.length, nv = P.length / 3, W = new Int8Array(nv).fill(-1), v0 = new Float64Array(nd), done = new Uint8Array(nv); for (let i = 0; i < nv; i++) if (F.walls(P[3 * i], P[3 * i + 1], P[3 * i + 2], v0)) { let b = 0, s = -1e9; for (let e = 0; e < nd; e++) if (v0[e] > v0[b]) b = e; for (let e = 0; e < nd; e++) if (e !== b && v0[e] > s) s = v0[e]; W[i] = v0[b] - s < 1e-4 ? -1 : b; }
  const A = new Float64Array(nd), B = [0, 1, 2].map(() => new Float64Array(nd)), hit = []; const E = [];
  for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const a = I[t + e], b = I[t + (e + 1) % 3]; if (a < b && W[a] >= 0 && W[b] >= 0 && W[a] !== W[b]) E.push([a, b]); }
  for (const [a, b] of E) { if (done[a] || done[b]) continue; const q = W[a], r = W[b], L = hyp(P[3 * a] - P[3 * b], P[3 * a + 1] - P[3 * b + 1], P[3 * a + 2] - P[3 * b + 2]); const X = [0, 1, 2].map(e => (P[3 * a + e] + P[3 * b + e]) / 2), X0 = X.slice(); let ok = true;
    for (let it = 0; it < 6 && ok; it++) { if (!F.walls(...X, A)) { ok = false; break; } for (let e = 0; e < 3; e++) { const Y = X.slice(); Y[e] += 0.05; if (!F.walls(...Y, B[e])) ok = false; } if (!ok) break; const g = B.map(v => (v[q] - A[q]) / 0.05), h = B.map(v => (v[r] - A[r]) / 0.05), gg = g[0] ** 2 + g[1] ** 2 + g[2] ** 2, hh = h[0] ** 2 + h[1] ** 2 + h[2] ** 2, gh = g[0] * h[0] + g[1] * h[1] + g[2] * h[2], D = gg * hh - gh * gh; if (gh > 0 && D < 0.06 * gg * hh) { ok = null; break; } if (D < 1e-3 * gg * hh) { ok = 'thin'; break; } const l = (A[q] * hh - A[r] * gh) / D, m = (A[r] * gg - A[q] * gh) / D; for (let e = 0; e < 3; e++) X[e] -= l * g[e] + m * h[e]; }
    if (ok === null) continue; if (ok !== true || hyp(X[0] - X0[0], X[1] - X0[1], X[2] - X0[2]) > 2.5 * L) { // a thin fin: climb to its crest instead
      ok = F.walls(...X0, A); for (let e = 0; e < 3; e++) { const Y = X0.slice(); Y[e] += 0.05; if (!F.walls(...Y, B[e])) ok = false; } if (ok) { const u = unit3(B.map(v => (v[q] - A[q]) / 0.05)), w = unit3(B.map(v => (v[r] - A[r]) / 0.05)), c = [0, 1, 2].map(e => u[e] + w[e]); if (hyp(...c) < 0.02) ok = false; else { const d = unit3(c); let s = 0; ok = false; for (; s < 6; s += 0.15) { for (let e = 0; e < 3; e++) X[e] = X0[e] + d[e] * s; if (!F.walls(...X, A)) break; if (Math.max(...A) >= 0) { ok = true; break; } } } } }
    if (!ok) continue; for (let it = 0; it < 4; it++) { const c = F.mid(...X); if (Math.abs(c) < 0.002) break; const G = [0, 1, 2].map(e => { const Y = X.slice(); Y[e] += 0.05; return (F.mid(...Y) - c) / 0.05; }), l = G[0] ** 2 + G[1] ** 2 + G[2] ** 2; if (l < 0.02) break; const s = clamp(c / l, -0.5, 0.5); for (let e = 0; e < 3; e++) X[e] -= s * G[e]; } const da = hyp(X[0] - P[3 * a], X[1] - P[3 * a + 1], X[2] - P[3 * a + 2]), db = hyp(X[0] - P[3 * b], X[1] - P[3 * b + 1], X[2] - P[3 * b + 2]), v = da < db ? a : b; done[v] = 1; for (let e = 0; e < 3; e++) P[3 * v + e] = X[e]; }
}
function splineOf(V, o, n, h, far) {
  const nx = n[0], nxy = n[0] * n[1], ih = 1 / h; return (x, y, z) => {
    const X = (x - o[0]) * ih, Y = (y - o[1]) * ih, Z = (z - o[2]) * ih, i = Math.floor(X), j = Math.floor(Y), k = Math.floor(Z); if (i < 1 || j < 1 || k < 1 || i > n[0] - 3 || j > n[1] - 3 || k > n[2] - 3) return far(x, y, z);
    const a = X - i, b = Y - j, c = Z - k, a1 = 1 - a, b1 = 1 - b, c1 = 1 - c, u0 = a1 * a1 * a1 / 6, u3 = a * a * a / 6, u1 = 2 / 3 - a * a + a * a * a / 2, u2 = 1 - u0 - u1 - u3, v0 = b1 * b1 * b1 / 6, v3 = b * b * b / 6, v1 = 2 / 3 - b * b + b * b * b / 2, v2 = 1 - v0 - v1 - v3, w0 = c1 * c1 * c1 / 6, w3 = c * c * c / 6, w1 = 2 / 3 - c * c + c * c * c / 2, w2 = 1 - w0 - w1 - w3; let s = 0;
    for (let e = 0; e < 4; e++) { const we = e === 0 ? w0 : e === 1 ? w1 : e === 2 ? w2 : w3; for (let d = 0; d < 4; d++) { const q = (k - 1 + e) * nxy + (j - 1 + d) * nx + i - 1; s += we * (d === 0 ? v0 : d === 1 ? v1 : d === 2 ? v2 : v3) * (u0 * V[q] + u1 * V[q + 1] + u2 * V[q + 2] + u3 * V[q + 3]); } } return s; };
}

// labels of the planned form handed to a finer mesh of the same body
function handDown(g, P, I) { const c = 4, B = new Map(), K = (x, y, z) => ((x + 512) * 1024 + y + 512) * 1024 + z + 512, G = g.B, J = g.I; for (let t = 0; t < J.length; t += 3) { const q = [0, 1, 2].map(e => (G[3 * J[t] + e] + G[3 * J[t + 1] + e] + G[3 * J[t + 2] + e]) / 3), k = K(...q.map(v => Math.floor(v / c))); let l = B.get(k); if (!l) B.set(k, l = []); l.push(q[0], q[1], q[2], g.lab[t / 3]); }
  const out = new Int8Array(I.length / 3).fill(-1); for (let t = 0; t < I.length; t += 3) { const x = (P[3 * I[t]] + P[3 * I[t + 1]] + P[3 * I[t + 2]]) / 3, y = (P[3 * I[t] + 1] + P[3 * I[t + 1] + 1] + P[3 * I[t + 2] + 1]) / 3, z = (P[3 * I[t] + 2] + P[3 * I[t + 1] + 2] + P[3 * I[t + 2] + 2]) / 3, X = Math.floor(x / c), Y = Math.floor(y / c), Z = Math.floor(z / c); let b = 1e9; for (let i = X - 1; i <= X + 1; i++) for (let j = Y - 1; j <= Y + 1; j++) for (let k = Z - 1; k <= Z + 1; k++) { const l = B.get(K(i, j, k)); if (l) for (let e = 0; e < l.length; e += 4) { const d = (l[e] - x) ** 2 + (l[e + 1] - y) ** 2 + (l[e + 2] - z) ** 2; if (d < b) { b = d; out[t / 3] = l[e + 3]; } } } } return out; }
function relReport(f, P, I, lab, dirs, bad) { const T = RZ.triInfo({ positions: P, indices: I }), sd = Math.sin(f.p.draft * Math.PI / 180); let lock = 0, low = 0; const cls = new Uint8Array(T.nt); for (let t = 0; t < T.nt; t++) { const d = dirs[lab[t]]; if (bad[t]) { cls[t] = 200; lock += T.A[t]; } else { const q = T.N[3 * t] * d[0] + T.N[3 * t + 1] * d[1] + T.N[3 * t + 2] * d[2] < sd; cls[t] = lab[t] + (q ? 100 : 0); if (q) low += T.A[t]; } } return { cls, lockPct: 100 * lock / T.area, lowPct: 100 * low / T.area }; }
function settleRel(f, guide) {
  const k = lvKey(f.p), t0 = Date.now(); let best = null, spots = spotsOf(k);
  for (let lv = 0; lv <= PLUG.length; lv++) {
    f.B = f.P0.map(v => v * f.k); const r = fillOut(f.B, f.I, f.F.dirs, guide ? 10 : 7); if (!best || r.left < best.r.left) best = { f, r, spots }; if (r.bad.length <= f.I.length / 3 * (lv < 2 ? 0 : lv < 3 ? 1e-5 : 2e-5) || lv === PLUG.length || Date.now() - t0 > 40000 && r.bad.length <= f.I.length / 3 * 4e-5) break;
    if (globalThis.DBG) console.log('swell', lv, JSON.stringify(globalThis.CT), r.trail.join()); const add = [], g = PLUG[lv]; for (const t of r.bad) { const v = [0, 1, 2].map(e => 3 * f.I[3 * t + e]), n = [0, 1, 2].map(e => f.N[v[0] + e]), c = [0, 1, 2].map(e => (f.P0[v[0] + e] + f.P0[v[1] + e] + f.P0[v[2] + e]) / 3); if (c[2] > 2 && !add.some(q => hyp(q[0] - c[0], q[1] - c[1], q[2] - c[2]) < g * 1.2)) add.push([...c, g]); if (add.length > 80) break; }
    if (!add.length) break; spots = spots.concat(add); LVL.set(k, spots); f = freeForm(f.p, f.asked);
  }
  if (LVL.size > 40) LVL.clear(); LVL.set(k, best.spots); settleOnce(best.f, best.r, guide); best.f.rel.level = best.spots.length; return best.f;
}
// a patch of one part in the middle of another would need plaster reaching through: it joins its surroundings wherever they can carry it too
function whole(lab, masks, adj, P, I) {
  const nt = lab.length, A = new Float32Array(nt); for (let t = 0; t < nt; t++) { const a = 3 * I[3 * t], b = 3 * I[3 * t + 1], c = 3 * I[3 * t + 2], x = cross3([P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]]); A[t] = hyp(x[0], x[1], x[2]) / 2; }
  for (let pass = 0; pass < 6; pass++) {
    const seen = new Uint8Array(nt), L = [], big = new Map(); for (let t0 = 0; t0 < nt; t0++) if (!seen[t0]) { const l = lab[t0], q = [t0], edge = new Map(); let a = 0; seen[t0] = 1; for (let i = 0; i < q.length; i++) { const t = q[i]; a += A[t]; for (let e = 0; e < 3; e++) { const o = adj[3 * t + e]; if (o < 0) continue; if (lab[o] !== l) edge.set(lab[o], (edge.get(lab[o]) || 0) + 1); else if (!seen[o]) { seen[o] = 1; q.push(o); } } } L.push({ l, q, a, edge }); if (!(big.get(l) > a)) big.set(l, a); }
    let ch = 0; for (const c of L.sort((x, y) => x.a - y.a)) { if (c.a >= big.get(c.l)) continue; let bu = -1, bn = 0; for (const [u, n] of c.edge) { if (n <= bn) continue; let miss = 0; for (const t of c.q) if (!masks[u][t]) miss += A[t]; if (miss <= c.a * 0.25) { bu = u; bn = n; } } if (bu < 0) continue; for (const t of c.q) if (masks[bu][t] && lab[t] === c.l) { lab[t] = bu; ch++; } }
    if (!ch) break;
  }
}
function settleOnce(f, r, guide) {
  const p = f.p, { I, N, P0, k } = f, dirs = f.F.dirs, nt = I.length / 3; f.plan = pullsOf(p);
  const masks = r.masks; let C;
  if (guide) { const g = handDown(guide, f.B, I); for (let t = 0; t < nt; t++) if (g[t] < 0 || !masks[g[t]][t]) { let b = 0, bv = -9; for (let q = 0; q < dirs.length; q++) if (masks[q][t]) { const v = N[3 * I[3 * t]] * dirs[q][0] + N[3 * I[3 * t] + 1] * dirs[q][1] + N[3 * I[3 * t] + 2] * dirs[q][2]; if (v > bv) { bv = v; b = q; } } g[t] = b; } f.lab = g; C = { lines: [] }; }
  else { C = classifyFree({ positions: f.B, indices: I }, dirs, { draft: 0, cell: 1, minSpot: 9, masks }); f.lab = Int8Array.from(C.cls, v => v >= 200 ? 0 : v % 100); for (let t = 0; t < nt; t++) if (!masks[f.lab[t]][t]) for (let q = 0; q < dirs.length; q++) if (masks[q][t]) { f.lab[t] = q; break; } }
  if (C.adj) whole(f.lab, masks, C.adj, f.B, I); const Sh = shares(f, f.lab); for (let t = 0; t < nt; t++) { const a = 3 * I[3 * t], b = 3 * I[3 * t + 1], c = 3 * I[3 * t + 2], B = f.B, e = 0.5 / 3, q = Sh.part((B[a] + B[b] + B[c]) / 3 + e * (N[a] + N[b] + N[c]), (B[a + 1] + B[b + 1] + B[c + 1]) / 3 + e * (N[a + 1] + N[b + 1] + N[c + 1]), (B[a + 2] + B[b + 2] + B[c + 2]) / 3 + e * (N[a + 2] + N[b + 2] + N[c + 2])); if (globalThis.DBG && !masks[q][t]) globalThis.DBG++; if (masks[q][t]) f.lab[t] = q; }
  const LINES = () => { if (!C.adj) return; C.lines = []; for (let t = 0; t < nt; t++) for (let e = 0; e < 3; e++) { const o = C.adj[3 * t + e]; if (o > t && f.lab[o] !== f.lab[t]) C.lines.push([I[3 * t + e], I[3 * t + (e + 1) % 3]]); } }; LINES();
  f.lab0 = f.lab; if (f.D) f.eased = easeFree(f, dirs, Math.max(1, Math.min(p.t1 === 'none' ? 99 : p.t1gap, p.t2 === 'none' ? 99 : p.t2gap) * 0.12));
  finishFree(f, dirs); const V = f.mesh.positions.map((v, i) => v - f.B[i]), H = holdBack(f.B, V, I, f.lab, dirs), P = H.P; if (H.n) fillOut(P, I, dirs, 6, f.lab); H.bad = polish(P, I, f.lab, dirs, 0, true).out; LINES(); f.mesh.positions = P; let zt = 0; for (let i = 2; i < P.length; i += 3) if (P[i] > zt) zt = P[i]; f.H = zt; f.pole = [0, 0, zt];
  const R = relReport(f, P, I, f.lab, dirs, H.bad), state = new Uint8Array(P.length / 3); for (let t = 0; t < nt; t++) { const s = R.cls[t] >= 200 ? 2 : R.cls[t] >= 100 ? 1 : 0; if (s) for (let e = 0; e < 3; e++) { const v = I[3 * t + e]; if (state[v] < s) state[v] = s; } }
  const n = dirs.length, raw = (f.plan.table.find(q => q.N === n) || { lock: 0 }).lock; f.dirs = dirs;
  f.rel = { table: f.plan.table, seams: { N: n, phi0: 0, psi: dirs.map(d => Math.atan2(d[1], d[0])), sig: [dirs.map((_, i) => i / n * TAU)] }, state, lockPct: R.lockPct, lowPct: R.lowPct, before: Math.max(raw, H.first, f.eased ? f.eased.first : 0), eased: true, added: 0, filled: f.F.filled, parts: n, cls: R.cls, dirs, lines: C.lines.map(([a, b]) => [[P[3 * a], P[3 * a + 1], P[3 * a + 2]], [P[3 * b], P[3 * b + 1], P[3 * b + 2]]]), hasTop: false, hasBot: false, caps: dirs.filter(d => d[2] > 0.9).length, branch: true, shares: Sh, trail: r.trail, body: r.first.toFixed(2) + '>' + r.left.toFixed(3) };
  return f;
}

// turned forms: the same promise on the rings. Hollows between the parting lines are filled by the ring, then relief is held back
function turnedLabels(f, an) { // which part every facet of formMesh belongs to
  const { NC, NR, phi0 } = f, { sig, psi, N: n } = an.seams, capQ = an.hasTop ? n : -1, botQ = an.hasBot ? n + (an.hasTop ? 1 : 0) : -1, L = [], part = (j, a) => { const s = sig[Math.min(j, NR - 1)], x = mod(a - s[0], TAU) + s[0]; let q = n - 1; for (let e = 1; e < n; e++) if (x < s[e]) { q = e - 1; break; } return q; };
  const at = i => phi0[i] + TAU / NC / 2; for (let i = 0; i < NC; i++) { const q = botQ >= 0 ? botQ : part(0, at(i)); L.push(q, q, q, q, q); }
  for (let j = 0; j < NR - 1; j++) for (let i = 0; i < NC; i++) { const q = capQ >= 0 && j >= an.jTop ? capQ : botQ >= 0 && j < an.jBot ? botQ : part(j, at(j * NC + i)); L.push(q, q); } for (let i = 0; i < NC; i++) L.push(capQ >= 0 ? capQ : part(NR - 1, at((NR - 1) * NC + i)));
  const dirs = psi.map(a => [Math.cos(a), Math.sin(a), 0]); if (an.hasTop) dirs.push([0, 0, 1]); if (an.hasBot) dirs.push([0, 0, -1]); return { lab: Int8Array.from(L), dirs };
}
const onlyBase = f => ({ ...f, rho: f.rho0, phi: f.phi0, zo: f.zo0, rel: null, pole: f.pole0 || f.pole });
function releaseTurned(f, probe) {
  const ax = !!axisOf(f.p, f.p.height), rho0 = f.rho0.slice(), rho1 = f.rho.slice(); let best = null; f.rel = null;
  for (const cap of [null, 'no', 'yes']) {
    f.rho0.set(rho0); f.rho.set(rho1); f._cap = cap; const an = analyze(f); f._cap = null; if (cap === 'yes' && !an.hasTop && !an.hasBot) continue; let added = 0;
    if (!ax) { const g = { NC: f.NC, NR: f.NR, phi: f.phi0, rho: f.rho0 }; added = FF.adaptForm(g, an.seams); for (let i = 0; i < rho0.length; i++) f.rho[i] = rho1[i] * f.rho0[i] / Math.max(1e-6, rho0[i]); }
    const T = turnedLabels(f, an), m = formMesh(onlyBase(f)), r = catches(m.positions, m.indices, T.lab, T.dirs); if (!best || r.n < best.n) best = { an, T, B: m.positions, I: m.indices, n: r.n, added, rho0: f.rho0.slice(), rho: f.rho.slice() }; if (r.n < m.indices.length / 3 * 2e-5) break;
  }
  f.rho0.set(best.rho0); f.rho.set(best.rho); if (probe) return best.n / (best.I.length / 3) < 4e-4; const { an, T, B, I } = best; f.marks = f.p.seamMarks === false ? null : an.seams.sig[0].slice();
  classify(f, an); const before = an.lockPct; ease(f, an); const m = formMesh(f), v0 = m.vStart, V = m.positions.map((v, i) => i < 3 * v0 ? 0 : v - B[i]), B2 = B.slice(); for (let i = 0; i < 3 * v0; i++) B2[i] = m.positions[i];
  if (best.n) fillOut(B2, I, T.dirs, 8, T.lab); const H = holdBack(B2, V, I, T.lab, T.dirs), P = H.P; if (H.n) fillOut(P, I, T.dirs, 8, T.lab); H.bad = polish(P, I, T.lab, T.dirs, v0, false).out;
  let zt = 0; for (let j = 0; j < f.NR; j++) for (let i = 0; i < f.NC; i++) { const id = j * f.NC + i, q = 3 * (v0 + id), x = P[q] - f.cx[j], y = P[q + 1] - f.cy[j]; f.rho[id] = hyp(x, y); f.phi[id] += wrapPi(Math.atan2(y, x) - f.phi[id]); f.zo[id] = P[q + 2] - f.z[j]; if (P[q + 2] > zt) zt = P[q + 2]; }
  const pq = 3 * (v0 + f.NR * f.NC); f.pole = [P[pq], P[pq + 1], P[pq + 2]]; f.H = Math.max(zt, f.pole[2]);
  const R = relReport(f, P, I, T.lab, T.dirs, H.bad), st = new Uint8Array(f.NC * f.NR); for (let t = 0; t < T.lab.length; t++) { const s = R.cls[t] >= 200 ? 2 : R.cls[t] >= 100 ? 1 : 0; if (s) for (let e = 0; e < 3; e++) { const v = I[3 * t + e] - v0; if (v >= 0 && v < st.length && st[v] < s) st[v] = s; } }
  an.state = st; an.lockPct = R.lockPct; an.lowPct = R.lowPct; an.before = Math.max(before, H.first); an.eased = true; an.added = Math.max(best.added, 0) / f.k; an.body = 'turned ' + best.n + ' ' + H.n; f.rel = an; f.tris = { lab: T.lab, dirs: T.dirs }; return an;
}
// bent turned forms are tried on coarse rings first
const PROBED = new Map(); function probeTurned(p) { if (!p.rel || isFree(p) || !axisOf(p, p.height)) return; const k = lvKey(p); if (!PROBED.has(k)) { const f = roundForm({ ...p, t1: 'none', t2: 'none', grainMm: 0, touches: [] }, 160, 200); PROBED.set(k, releaseTurned(f, true)); } if (!PROBED.get(k)) VIAF.add(k); }

// how the plaster is shared out. Parts leave one after another; everything a part meets on its way out is its own or already gone, and nothing it holds sits behind the form
function triOn(V, o, n, h) { const nx = n[0], sz = nx * n[1]; return (x, y, z) => { const a = clamp((x - o[0]) / h, 0, n[0] - 1.001), b = clamp((y - o[1]) / h, 0, n[1] - 1.001), c = clamp((z - o[2]) / h, 0, n[2] - 1.001), i = a | 0, j = b | 0, k = c | 0, u = a - i, v = b - j, w = c - k, q = k * sz + j * nx + i; return ((V[q] * (1 - u) + V[q + 1] * u) * (1 - v) + (V[q + nx] * (1 - u) + V[q + nx + 1] * u) * v) * (1 - w) + ((V[q + sz] * (1 - u) + V[q + sz + 1] * u) * (1 - v) + (V[q + sz + nx] * (1 - u) + V[q + sz + nx + 1] * u) * v) * w; }; }
let SHC = { k: '', v: null };
// inside or outside of a finished mesh on a lattice, by the crossings along each column
function insideOf(P, I, o, n, h) {
  const [nx, ny, nz] = n, C = Array.from({ length: nx * ny }, () => null), ox = o[0] + 0.00137, oy = o[1] + 0.00211; for (let t = 0; t < I.length; t += 3) { const a = 3 * I[t], b = 3 * I[t + 1], c = 3 * I[t + 2], x0 = (P[a] - ox) / h, y0 = (P[a + 1] - oy) / h, x1 = (P[b] - ox) / h, y1 = (P[b + 1] - oy) / h, x2 = (P[c] - ox) / h, y2 = (P[c + 1] - oy) / h, i0 = Math.ceil(Math.min(x0, x1, x2)), i1 = Math.floor(Math.max(x0, x1, x2)), j0 = Math.ceil(Math.min(y0, y1, y2)), j1 = Math.floor(Math.max(y0, y1, y2)); if (i0 > i1 || j0 > j1) continue; const D = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2); if (Math.abs(D) < 1e-12) continue; for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const l = ((y1 - y2) * (i - x2) + (x2 - x1) * (j - y2)) / D, m = ((y2 - y0) * (i - x2) + (x0 - x2) * (j - y2)) / D; if (l < 0 || m < 0 || l + m >= 1) continue; const q = j * nx + i; (C[q] = C[q] || []).push(l * P[a + 2] + m * P[b + 2] + (1 - l - m) * P[c + 2]); } }
  const V = new Float32Array(nx * ny * nz).fill(8); for (let q = 0; q < nx * ny; q++) if (C[q]) { const l = C[q].sort((x, y) => x - y); for (let e = 0; e + 1 < l.length; e += 2) for (let k = Math.max(0, Math.ceil((l[e] - o[2]) / h)); k < nz && o[2] + k * h < l[e + 1]; k++) V[k * nx * ny + q] = -8; } return V;
}
function shares(f, lab, skin) { // skin: the finished surface, where relief is deep enough to matter
  const p = f.p, key = f.F.key + p.plasterWall + JSON.stringify(f.F.dirs); if (!skin && SHC.k === key) return SHC.v;
  const k = f.k, dirs = f.F.dirs, nd = dirs.length, wall = p.plasterWall, body = bodyMesh(p, 9000).all, B = skin ? f.mesh.positions : f.B, I = f.I, mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < B.length; i++) { const e = i % 3; if (B[i] < mn[e]) mn[e] = B[i]; if (B[i] > mx[e]) mx[e] = B[i]; }
  const h = clamp(Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) / 110, 2, 4.5), o = mn.map(v => v - wall - 3 * h), n = [0, 1, 2].map(e => Math.ceil((mx[e] + wall + 3 * h - o[e]) / h) + 1), [nx, ny, nz] = n, sz = nx * ny, N = sz * nz;
  let field = (x, y, z) => body(x / k, y / k, z / k) * k; if (skin) { const S = insideOf(B, I, o, n, h); skin.side = (x, y, z) => { const i = clamp(Math.round((x - o[0]) / h), 0, nx - 1), j = clamp(Math.round((y - o[1]) / h), 0, ny - 1), e = clamp(Math.round((z - o[2]) / h), 0, nz - 1); return S[e * sz + j * nx + i]; }; field = skin; }
  const D = distances(onLattice(field, o, n, h), n, h), DL = 0.35, DM = 1.1, RM = 3, // DM: a thin curtain nobody can quite hold goes to the part that stays, and is trimmed
    sweep = (V, d) => { const W = V.map(v => -v), g = wayOut(W, n, h, d.map(v => -v), 0, null); for (let q = 0; q < N; q++) g[q] = -g[q]; return g; };
  // how far a point stands from the shadow the form throws along a pull: plus where the way out is open, minus behind the form
  const near3 = disc(RM / 0.5).map(([a, b]) => [a, b, hyp(a, b) * 0.5]), open = dirs.map(d => { const T = tops(B, I, d, 0.5), { gx, gy, a0, b0, top } = T, [ex, ey] = pullFrame(d), b8 = 8, cx = Math.ceil(gx / b8), cy = Math.ceil(gy / b8), lo = new Float32Array(cx * cy).fill(1e9), hi = new Float32Array(cx * cy).fill(-1e9), L = new Float32Array(cx * cy), H = new Float32Array(cx * cy);
    for (let j = 0, q = 0; j < gy; j++) for (let i = 0; i < gx; i++, q++) { const c = (j >> 3) * cx + (i >> 3), v = top[q]; if (v < lo[c]) lo[c] = v; if (v > hi[c]) hi[c] = v; } for (let j = 0; j < cy; j++) for (let i = 0; i < cx; i++) { let a = 1e9, b = -1e9; for (let y = j - 1; y <= j + 1; y++) for (let x = i - 1; x <= i + 1; x++) { const out = x < 0 || y < 0 || x >= cx || y >= cy, c = y * cx + x; a = Math.min(a, out ? -1e9 : lo[c]); b = Math.max(b, out ? -1e9 : hi[c]); } L[j * cx + i] = a; H[j * cx + i] = b; }
    return (x, y, z) => { const i = Math.round((x * ex[0] + y * ex[1] + z * ex[2] - a0) * 2), j = Math.round((x * ey[0] + y * ey[1] + z * ey[2] - b0) * 2); if (i < 0 || j < 0 || i >= gx || j >= gy) return RM; const w = x * d[0] + y * d[1] + z * d[2] + 0.04, c = (j >> 3) * cx + (i >> 3); if (w >= H[c]) return RM; if (w < L[c]) return -RM; const s = top[j * gx + i] <= w; for (const [a, b, r] of near3) { const u = i + a, v = j + b; if ((u < 0 || v < 0 || u >= gx || v >= gy || top[v * gx + u] <= w) !== s) return s ? r : -r; } return s ? RM : -RM; }; });
  const G = open.map(g => { const V = new Float32Array(N); for (let q = 0; q < N; q++) V[q] = D[q] < -h ? -RM : g(o[0] + q % nx * h, o[1] + (q / nx | 0) % ny * h, o[2] + (q / sz | 0) * h); return V; });
  // near the skin a part keeps what the parting lines give it, further away the plaster goes by side
  const near = new Int8Array(N).fill(-1), far = new Uint8Array(N), Q = new Int32Array(N); let qt = 0; for (let t = 0; t < lab.length; t++) { const a = 3 * I[3 * t], b = 3 * I[3 * t + 1], c = 3 * I[3 * t + 2], q = Math.round(((B[a + 2] + B[b + 2] + B[c + 2]) / 3 - o[2]) / h) * sz + Math.round(((B[a + 1] + B[b + 1] + B[c + 1]) / 3 - o[1]) / h) * nx + Math.round(((B[a] + B[b] + B[c]) / 3 - o[0]) / h); if (near[q] < 0) { near[q] = lab[t]; Q[qt++] = q; } }
  for (let qh = 0; qh < qt; qh++) { const q = Q[qh], i = q % nx, j = (q / nx | 0) % ny, e = q / sz | 0; for (let s = 0; s < 6; s++) { if (s === 0 && i === nx - 1 || s === 1 && !i || s === 2 && j === ny - 1 || s === 3 && !j || s === 4 && e === nz - 1 || s === 5 && !e) continue; const m = q + [1, -1, nx, -nx, sz, -sz][s]; if (near[m] < 0) { near[m] = near[q]; far[m] = Math.min(250, far[q] + 1); Q[qt++] = m; } } }
  const C = [0, 1, 2].map(e => (mn[e] + mx[e]) / 2), Rb = Math.max(mx[0] - mn[0], mx[1] - mn[1]) / 2 + wall, Hf = mx[2], Sc = dirs.map(() => new Float32Array(N)); for (let q = 0; q < N; q++) { const x = o[0] + q % nx * h - C[0], y = o[1] + (q / nx | 0) % ny * h - C[1], z = o[2] + (q / sz | 0) * h; for (let e = 0; e < nd; e++) { const d = dirs[e]; Sc[e][q] = (d[2] > 0.9 ? 4 * (z - 0.9 * Hf) / Hf : (x * d[0] + y * d[1]) / Rb + d[2] * (z - 0.7 * Hf) / Hf) + (near[q] === e ? 2.6 * Math.exp(-far[q] * h / 9) : 0) + (D[q] > 0 && G[e][q] < -DL ? -3 - Math.min(3, -G[e][q] / h) : 0); } }
  const mine = (e, R) => { const m = new Float32Array(N), a = Sc[e]; for (let q = 0; q < N; q++) { let w = 1; for (const u of R) if (u !== e && Sc[u][q] > a[q]) { w = 0; break; } m[q] = w; } return m; };
  // tilted parts leave first, then whichever meets the least on its way
  const order = [], rest = dirs.map((_, i) => i).sort((a, b) => dirs[b][2] - dirs[a][2]); const phi = [];
  // plaster cut off from the outside by a part that leaves earlier would be a loose lump
  const gone = new Uint8Array(N), loose = (g, c) => { const sn = new Uint8Array(N), st = []; const ok = q => !sn[q] && D[q] > 0.2 * h && !gone[q] && !(g[q] > 0.5 && c[q] > -DL); for (let q = 0; q < N; q++) { const i = q % nx, j = (q / nx | 0) % ny, e = q / sz | 0; if ((i < 4 || j < 4 || i > nx - 5 || j > ny - 5 || e > nz - 5) && ok(q)) { sn[q] = 1; st.push(q); } } while (st.length) { const q = st.pop(), i = q % nx, j = (q / nx | 0) % ny, e = q / sz | 0; for (let s = 0; s < 6; s++) { if (s === 0 && i === nx - 1 || s === 1 && !i || s === 2 && j === ny - 1 || s === 3 && !j || s === 4 && e === nz - 1 || s === 5 && !e) continue; const m = q + [1, -1, nx, -nx, sz, -sz][s]; if (ok(m)) { sn[m] = 1; st.push(m); } } } const at = []; for (let q = 0; q < N; q++) if (ok(q)) at.push(q); return { at, n: at.length }; };
  while (rest.length > 1) {
    let e, S; const one = c => { const m = mine(c, rest); let g = sweep(m, dirs[c]), v = 0, cut = 0; for (let q = 0; q < N; q++) if (g[q] > 0.5 && m[q] < 1 && D[q] > 0) v++;
      for (let t = 0; t < 2; t++) { const L = loose(g, G[c]); if (!L.n) break; cut = 0; let got = 0; for (const q of L.at) if (G[c][q] >= -DL) { m[q] = 1; got++; } else cut++; if (!got) break; g = sweep(m, dirs[c]); } return { e: c, S: g, v: v + 40 * cut }; };
    if (dirs[rest[0]][2] > 0.05 || rest.length < 3) ({ e, S } = one(rest[0])); else { let bc = 1e18; for (const c of rest) { const w = one(c); if (w.v < bc) { bc = w.v; ({ e, S } = w); } } }
    rest.splice(rest.indexOf(e), 1); order.push(e);
    let K = new Float32Array(N); for (let q = 0; q < N; q++) { let g = -1e9; for (const u of rest) if (G[u][q] > g) g = G[u][q]; K[q] = D[q] > 0 ? Math.max(-h, -g - DM) : -h; } K = sweep(K, dirs[e]);
    for (let it = 0; it < 3; it++) for (const st of [1, nx, sz]) { const T = S.slice(); for (let q = st; q < N - st; q++) S[q] = (T[q - st] + T[q] + T[q + st]) / 3; }
    const F = S; for (let q = 0; q < N; q++) if (F[q] > 0.5 && G[e][q] > -DL || K[q] > 0) gone[q] = 1; for (let q = 0; q < N; q++) F[q] = Math.max((S[q] - 0.5) * 4 * h, K[q]); const far0 = triOn(F, o, n, h), others = rest.slice();
    phi.push((x, y, z) => { const a = open[e](x, y, z); if (a <= -RM) return -RM; let m = -RM; for (const u of others) { const v = open[u](x, y, z); if (v > m) m = v; if (m >= RM) break; } return Math.min(Math.max(a + DL, a - m), Math.max(far0(x, y, z), Math.min(-m - DM, a - m))); });
  }
  order.push(rest[0]); const v = { order, phi, dirs, part: (x, y, z) => { for (let i = 0; i < phi.length; i++) if (phi[i](x, y, z) > 0) return order[i]; return order[phi.length]; } }; if (!skin) SHC = { k: key, v }; return v;
}
// crumbs of plaster smaller than a pea are left out
function crumbs(m) {
  const P = m.positions, I = m.indices, u = Int32Array.from({ length: P.length / 3 }, (_, i) => i), at = x => { while (u[x] !== x) x = u[x] = u[u[x]]; return x; }; for (let t = 0; t < I.length; t += 3) { u[at(I[t])] = at(I[t + 1]); u[at(I[t + 1])] = at(I[t + 2]); }
  const V = new Map(); for (let t = 0; t < I.length; t += 3) { const [a, b, c] = [3 * I[t], 3 * I[t + 1], 3 * I[t + 2]], r = at(I[t]); V.set(r, (V.get(r) || 0) + (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6); } if (V.size < 2) return m;
  const J = [], id = new Map(), Q = []; for (let t = 0; t < I.length; t += 3) if (Math.abs(V.get(at(I[t]))) > 300) for (let e = 0; e < 3; e++) { const v = I[t + e]; let k = id.get(v); if (k === undefined) { k = Q.length / 3; id.set(v, k); Q.push(P[3 * v], P[3 * v + 1], P[3 * v + 2]); } J.push(k); } return { ...m, positions: Float32Array.from(Q), indices: Uint32Array.from(J) };
}
// a second try where a cut comes out with pinched edges
function fewest(make, h) { let best = null, bc = 1e9; for (const q of [1, 0.97]) { const m = make(h * q), c = FC.checkClosed(m); if (c < bc) { best = m; bc = c; } if (c <= 8) break; } return best; }
// corners of a plaster part still behind the form, or behind a part that leaves later, step out from there or up, a few mm at most. left: mm2 that would still catch
function stepOut(m, M, d) {
  const P = m.positions, I = m.indices, nv = P.length / 3, { ex, ey, a0, b0, cell, gx, gy, top } = M, free = (i, j, w) => i < 0 || j < 0 || i >= gx || j >= gy || top[j * gx + i] <= w, wide = disc(7 / cell), tight = disc(0.45 / cell), rim = 0.5 / cell;
  const at = (x, y, z) => [(x * ex[0] + y * ex[1] + z * ex[2] - a0) / cell, (x * ey[0] + y * ey[1] + z * ey[2] - b0) / cell, x * d[0] + y * d[1] + z * d[2] + 0.3], go = (x, y, z, more) => { const [u, v, w] = at(x, y, z), i = Math.round(u), j = Math.round(v); if (tight.some(([a, b]) => free(i + a, j + b, w))) return null; const up = top[j * gx + i] - w + 0.35, lift = up < 4.5 && up > 0; for (const [a, b] of wide) if (lift && hyp(a, b) * cell > up) break; else if (free(i + a, j + b, w)) { const l = hyp(a, b) || 1, s = (l + more) / l * cell; return [0, 1, 2].map(e => (ex[e] * a + ey[e] * b) * s); } return lift ? d.map(v => v * up) : 0; };
  const mid = t => [0, 1, 2].map(e => (P[3 * I[t] + e] + P[3 * I[t + 1] + e] + P[3 * I[t + 2] + e]) / 3), moved = new Float32Array(nv); let left = 0;
  for (let it = 0; it < 16; it++) { const mv = new Map(), push = (v, q) => { const o = mv.get(v); if (!o || hyp(...q) > hyp(...o)) mv.set(v, q); };
    if (!it) for (let v = 0; v < nv; v++) { const q = go(P[3 * v], P[3 * v + 1], P[3 * v + 2], 0); if (q) push(v, q); }
    left = 0; for (let t = 0; t < I.length; t += 3) { const c = mid(t), q = go(...c, rim); if (q === null) continue; const a = 3 * I[t], b = 3 * I[t + 1], e = 3 * I[t + 2], n = cross3([P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], [P[e] - P[a], P[e + 1] - P[a + 1], P[e + 2] - P[a + 2]]); left += hyp(...n) / 2; if (q) for (let g = 0; g < 3; g++) push(I[t + g], q); }
    if (!left || it === 15) break; for (const [v, q] of mv) { const l = hyp(...q); if (moved[v] + l > 9) continue; moved[v] += l; for (let e = 0; e < 3; e++) P[3 * v + e] += q[e]; } }
  return left;
}
// the parts, cut from a box around the form
function releasedMold(f, an) {
  const w = f.p.plasterWall, b = RZ.bounds(f.mesh), lo = b.mn.map(v => v - w), hi = b.mx.map(v => v + w), h = RZ.moldBlocks.exact ? clamp(f.H / 160, 2.4, 3.8) : Math.max(3, f.H / 95), skin = skinField(f), P = f.mesh.positions, out = []; let mv = 0; for (let i = 0; i < P.length; i++) if (P[i - i % 3 + 2] > 0) mv = Math.max(mv, Math.abs(P[i] - f.B[i])); if (mv > 0.4) an.shares = shares(f, f.lab, skin); const S = an.shares; lo[2] = -f.spareH + 0.01;
  S.order.forEach((e, i) => { const g = (x, y, z) => { const box = Math.max(lo[0] - x, x - hi[0], lo[1] - y, y - hi[1], lo[2] - z, z - hi[2]); if (box > 6) return box; let v = box; const s = skin(x, y, z); if (s < -8) return Math.max(v, -s); for (let q = 0; q < i; q++) { const u = S.phi[q](x, y, z); if (u > v) v = u; } if (i < S.phi.length) v = Math.max(v, -S.phi[i](x, y, z)); return Math.max(v, -s); }, cut = q => RZ.polygonize(g, { mn: lo, mx: hi }, q, { project: 1 }), m = RZ.moldBlocks.exact ? fewest(q => crumbs(cut(q)), h) : crumbs(cut(h)), d = S.dirs[e];
    out[e] = { left: 0, positions: m.positions, indices: m.indices, pull: Math.atan2(d[1], d[0]), dir: d, name: (d[2] > 0.9 ? 'top cap' : 'part ' + (e + 1)), step: i + 1 }; });
  S.order.forEach((e, i) => { const L = [f.mesh, ...S.order.slice(i + 1).map(u => out[u])], Q = new Float32Array(L.reduce((n, m) => n + m.positions.length, 0)), J = new Uint32Array(L.reduce((n, m) => n + m.indices.length, 0)); let a = 0, b = 0; for (const m of L) { Q.set(m.positions, a); for (let q = 0; q < m.indices.length; q++) J[b + q] = m.indices[q] + a / 3; a += m.positions.length; b += m.indices.length; } out[e].left = stepOut(out[e], tops(Q, J, S.dirs[e], 0.4), S.dirs[e]); }); return out;
}

// ---------- one call for both kinds ----------
const full = p0 => Object.assign({}, FC.DEFAULTS, DEF, p0);
function buildForm(p0, a, b) { // turned: columns, rows; free: number of points
  const p = full(p0); if (!isFree(p)) return roundForm(p, a, b); const f = freeForm(p, b ? a * b : a); f.plan = null; return f; }
function settle(f, quick, guide) { // free forms: plan the pulls, relax what would catch, put everything on the mesh
  const p = f.p; if (!quick && p.rel) return settleRel(f, guide); if (!quick) { f.plan = pullsOf(p); if (f.D) f.lab0 = shareOut(f, f.plan.dirs); if (f.D && p.ease !== false) f.eased = easeFree(f, f.plan.dirs, Math.max(1, Math.min(p.t1 === 'none' ? 99 : p.t1gap, p.t2 === 'none' ? 99 : p.t2gap) * 0.12)); } return finishFree(f, quick ? null : f.plan.dirs); }
const STR = { subtle: 0.35, medium: 0.7, bold: 1.2 }, OLDVARY = FC.vary;
function vary(parent, opt) {
  const p = OLDVARY(parent, opt), a = STR[opt.strength] || 0.7, vs = opt.vary || {}, r = rng(opt.series * 1013 + opt.index * 7919 + 17), J = Array.from({ length: 40 }, () => r() * 2 - 1), mv = (k, x, lo, hi) => { p[k] = +clamp((p[k] === undefined ? DEF[k] : p[k]) + x * a, lo, hi).toFixed(3); };
  p.touches = JSON.parse(JSON.stringify(parent.touches || [])); const free = parent.kind === 'free';
  if (free) for (const k of ['lean', 'leanDir']) p[k] = parent[k];
  if (free) p.seed = vs.silhouette ? p.seed : parent.seed; if (vs.silhouette && free) { const F = FAMS[p.fam].n; p.fN = clamp(Math.round(p.fN + J[0] * a * 1.8), F[1], F[2]); mv('fThick', J[1] * 0.28, 0, 1); mv('fSpread', J[2] * 0.3, 0, 1); mv('fBlend', J[3] * 0.25, 0, 1); mv('wander', J[4] * 0.15, 0, 1); if (p.fTaper) mv('fTaper', J[23] * 0.25, 0.1, 1); if (p.holes) { p.holes = clamp(Math.round(p.holes + J[5] * a), 1, 7); mv('holeMm', J[6] * 0.3 * p.holeMm, 10, 200); p.holeDir = Math.round(mod((p.holeDir || 0) + J[7] * 90 * a, 360)); } }
  if (vs.silhouette && !free) { if (p.bend) mv('bend', J[8] * 25, -80, 80); if (p.sway) mv('sway', J[9] * 0.2, 0, 0.8); }
  if (vs.twist && free && p.fTwist) p.fTwist = Math.round(clamp(p.fTwist + J[10] * 90 * a, -360, 360)); if (vs.lean && free) { p.lean = clamp((p.lean || 0) + 0.12 * a * J[11], 0, 0.6); p.leanDir = Math.round(mod((p.leanDir || 0) + 120 * a * J[12], 360)); }
  if (vs.surface) for (const [q, o] of [['t1', 13], ['t2', 18]]) if (p[q] && p[q] !== 'none') { p[q + 'gap'] = +clamp(p[q + 'gap'] * (1 + 0.35 * a * J[o]), 2, 120).toFixed(1); p[q + 'mm'] = +clamp(p[q + 'mm'] * (1 + 0.35 * a * J[o + 1]), -30, 30).toFixed(2); mv(q + 'char', 0.25 * J[o + 2], 0, 1); mv(q + 'var', 0.25 * J[o + 3], 0, 1); }
  p.rel = 1; return p; // every variation lets go of its mold, also when the design it comes from was saved before that rule
}
return { spots: p => { const k = lvKey(full(p)); return [hashOf(k), LVL.get(k) || []]; }, releaseTurned, probeTurned, asFree: p => { if (!isFree(p)) VIAF.add(lvKey(p)); return p; }, DEF, FAMS, SECS, SKINS, TOUCH, touchesOf, isFree, isPierced, freeField, sampler, layer, full, buildForm, settle, formMesh, analyze, ease, moldInfo, moldPieces, seamLines, bounds, gridFor, vary, rng };
})();

// ===== one front door: FC.* keeps working for designs saved before (no eng), and serves the new builder (eng 2) =====
const ENG = (() => {
const L = Object.assign({}, FC), is2 = x => !!x && x.eng === 2;
const RES = { std: [0.8, 300000], fine: [0.5, 700000], ultra: [0.35, 1500000] }; // vertex spacing in fired mm, most points
const PLAN = 150000; // points used to plan the mold of a free form
const built = (p, n, h, quick, guide) => { if (FS.isFree(FS.full(p))) { const f = FS.buildForm(p, n); return FS.settle(f, quick, guide); } return FS.buildForm(p, ...FS.gridFor(FS.full(p), h, n)); };
const plan = f => { if (f.p.rel && f.kind === 'round') { const a = FS.releaseTurned(f); a.added = a.added || 0; return a; } const an = FS.analyze(f); if (f.kind === 'free' || f.p.ease === false) return an; const b = an.lockPct; if (!f.plain) FS.ease(f, an); an.before = Math.max(b, f.p.adapt ? f.before0 : 0); an.added = f.added; return an; };
const catching = (f, an) => f.kind === 'round' && !!f.p.rel && an.lockPct > 0.002; // then it is built again as a free form
const partNames = an => { const o = []; for (let i = 0; i < an.seams.N; i++) o.push(an.dirs && an.dirs[i][2] > 0.9 ? 'top cap' : 'side'); if (an.hasTop) o.push('top cap'); if (an.hasBot) o.push('base part'); return o; };
const slimF = (f, m) => ({ eng: 2, p: f.p, kind: f.kind, branch: f.kind === 'free', k: f.k, H: f.H, Wh: f.Wh, pole: f.pole, spareR: f.spareR, spareClamped: f.spareClamped, spareH: f.spareH, _mesh: m || FS.formMesh(f), _b: FS.bounds(f) });
const slimA = (f, an, m) => ({ table: an.table, seams: { N: an.seams.N, psi: an.seams.psi.slice() }, parts: an.parts, caps: an.caps || 0, state: an.state.slice(), lockPct: an.lockPct, before: an.before, added: an.added || 0, eased: !!an.eased, hasTop: !!an.hasTop, hasBot: !!an.hasBot, branch: !!an.branch, body: an.body, filled: an.filled || 0, dirs: an.dirs || null, _lines: FS.seamLines(f, an), _info: FS.moldInfo(f, an), _vol: L.volume(m) });
let last = null;
const piecesOf = (f, an, A, step) => FS.moldPieces(f, an, A, step).map((q, i) => ({ positions: Float32Array.from(q.positions), indices: Uint32Array.from(q.indices), dir: q.dir, name: q.name || partNames(an)[i], left: q.left || 0 }));
const own = m => ({ ...m, positions: m.positions.slice(), indices: m.indices.slice() });
const jobs = {
  quick({ p, n, cap = 16000 }) { const f = built(p, FS.isFree(FS.full(p)) ? Math.min(n, cap) : n, 0.3, true); return { f: slimF(f, own(FS.formMesh(f))) }; },
  full({ p, n }) { FS.probeTurned(FS.full(p)); const free = FS.isFree(FS.full(p)), f = built(p, free ? PLAN : n, 0.3), an = plan(f); if (catching(f, an)) { FS.asFree(FS.full(p)); return jobs.full({ p, n }); } const m = own(FS.formMesh(f)); last = { f, an }; return { f: slimF(f, m), an: slimA(f, an, m) }; },
  pieces({ A, step }) { return last ? piecesOf(last.f, last.an, A, step) : []; },
  make({ p, res, mold }) {
    RZ.moldBlocks.exact = true; try { return jobs.make2({ p, res, mold }); } finally { RZ.moldBlocks.exact = false; }
  },
  make2({ p, res, mold }) {
    const r = RES[res] || RES.std; FS.probeTurned(FS.full(p)); if (!FS.isFree(FS.full(p))) { const f = built(p, r[1], r[0]), an = plan(f); if (catching(f, an)) { FS.asFree(FS.full(p)); return jobs.make2({ p, res, mold }); } const m = FS.formMesh(f); return { f: slimF(f, m), an: slimA(f, an, m), pieces: mold ? piecesOf(f, an, Math.max(24, Math.ceil(f.NC / an.seams.N) + 4), 1) : null }; }
    let g = built(p, PLAN, 0.3), an = plan(g); const f = built(p, r[1], r[0], false, g), m = own(FS.formMesh(f)); if (f.rel && f.rel.level !== an.level) { g = built(p, PLAN, 0.3); an = plan(g); } // the fine skin asked for more softening: the mold follows
    const a = slimA(g, an, g.mesh), pieces = mold ? piecesOf(g, an, 0, 1) : null; if (f.rel) { a.lockPct = f.rel.lockPct; if (an.shares) a.order = an.shares.order.slice(); } return { f: slimF(f, m), an: a, pieces };
  },
};
const pack = p => { const q = {}; for (const k in p) if (p[k] !== undefined) q[k] = p[k]; return JSON.parse(JSON.stringify(q)); };
const buffers = (o, out = new Set()) => { if (ArrayBuffer.isView(o)) out.add(o.buffer); else if (o && typeof o === 'object') for (const k in o) buffers(o[k], out); return out; };
// lanes: one worker each for quick previews, settled forms and exports, thumbnails; without workers the same jobs run in the page
const lanes = {}; let src = null, broken = false, no = 0;
function lane(name) {
  if (lanes[name]) return lanes[name]; const w = { wait: new Map(), wk: null };
  if (!broken) try {
    src = src || URL.createObjectURL(new Blob([document.getElementById('engine').textContent, '\n;onmessage = e => { const { id, job, args } = e.data; try { const r = ENG.jobs[job](args); postMessage({ id, r }, [...ENG.buffers(r)]); } catch (x) { postMessage({ id, err: String(x && x.message || x) }); } };'], { type: 'text/javascript' }));
    w.wk = new Worker(src);
    w.wk.onmessage = e => { const t = w.wait.get(e.data.id); w.wait.delete(e.data.id); w.ok = true; if (t) e.data.err ? t.no(new Error(e.data.err)) : t.yes(e.data.r); };
    w.wk.onerror = () => { if (w.ok) { for (const t of w.wait.values()) t.no(new Error('The form builder stopped')); w.wait.clear(); delete lanes[name]; return; } broken = true; w.wk = null; for (const t of w.wait.values()) here(t); w.wait.clear(); };
  } catch (e) { broken = true; w.wk = null; }
  return lanes[name] = w;
}
const here = t => setTimeout(() => { try { t.yes(jobs[t.job](t.args)); } catch (e) { t.no(e); } }, 10);
function call(job, args, name = 'quick') { if (args && args.p) args = { ...args, p: pack(args.p) }; return new Promise((yes, no2) => { const t = { yes, no: no2, job, args }, w = lane(name); if (!w.wk) return here(t); const id = ++no; w.wait.set(id, t); w.wk.postMessage({ id, job, args }); }); }
// a newer design makes a running plan pointless: stop it, unless something else is waiting there too
function drop(name, job) { const w = lanes[name]; if (!w || !w.wk || !w.wait.size) return false; for (const t of w.wait.values()) if (t.job !== job) return false; w.wk.terminate(); for (const t of w.wait.values()) t.no(new Error('dropped')); w.wait.clear(); delete lanes[name]; return true; }
FC.formMesh = f => is2(f) ? f._mesh : L.formMesh(f);
FC.analyze = f => { const a = L.analyze(f); a.parts = a.seams.N; return a; };
FC.seamLines = (f, a) => a._lines || L.seamLines(f, a);
FC.moldInfo = (f, a) => a._info || L.moldInfo(f, a);
FC.moldPieces = (f, a, n, s) => a._pieces || L.moldPieces(f, a, n, s).map(q => Object.assign(q, { dir: [Math.cos(q.pull), Math.sin(q.pull), 0], name: 'side' }));
FC.bounds = f => { if (is2(f)) return f._b; const mn = [1e9, 1e9, 0], mx = [-1e9, -1e9, f.H]; for (let j = 0; j < f.NR; j++) for (let i = 0; i < f.NC; i++) { const id = j * f.NC + i, x = f.cx[j] + f.rho[id] * Math.cos(f.phi[id]), y = f.cy[j] + f.rho[id] * Math.sin(f.phi[id]); mn[0] = Math.min(mn[0], x); mx[0] = Math.max(mx[0], x); mn[1] = Math.min(mn[1], y); mx[1] = Math.max(mx[1], y); } return { mn, mx }; };
FC.vary = (p, o) => is2(p) ? FS.vary(p, o) : L.vary(p, o);
const formAt = async (p, n, name) => is2(p) ? (await call('quick', { p, n, cap: n }, name)).f : L.buildForm(p, 150, 150);
return { last: () => last, is2, jobs, buffers, call, drop, formAt, partNames, RES, get inPage() { return broken; } };
})();

// Lucerna engine: porcelain lamp shades that always release from their plaster mold.
// A shade is a stack of horizontal slices. Every mold part is pulled straight out sideways, so a point can
// only catch on a point of the same slice. release() corrects each slice until, seen along the pull of its
// mold part, the outline never turns back on itself. Lengths: fired mm. y up, z to the viewer, angle 0 = front.
const LUC = (() => {
  const TAU = Math.PI * 2, HP = Math.PI / 2, RAD = Math.PI / 180;
  const cl = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, mix = (a, b, t) => a + (b - a) * t;
  const ss = (a, b, x) => { x = cl((x - a) / (b - a)); return x * x * (3 - 2 * x); }, fr = x => x - Math.floor(x);

  const DEF = {
    v: 1, name: 'Untitled', kind: 'table', seed: 1, height: 300, width: 200, depth: 1,
    prof: [.7, .85, .96, 1, .97, .88, .75], capT: .25, crownT: 2.2, capB: .06, crownB: 2.2,
    secA: 'round', secB: 'round', secAmt: 1, twist: 0,
    lobes: 0, lobeD: .1, lobeS: 1, folds: 0, foldD: .1, foldW: .5, tiers: 0, tierD: .15, tierS: .3, rings: 0, ringD: .06,
    wob: 0, wobS: 2, sway: 0, swayN: 1, swell: 0, swellDir: 40, swellH: .5,
    t1: 'smooth', gap1: 16, mm1: 2, ch1: .5, tw1: 0, lo1: 0, hi1: 1, fade1: .15, t2: 'smooth', gap2: 8, mm2: 1, ch2: .5, tw2: 0, lo2: 0, hi2: 1, fade2: .15,
    pic: 'none', picGap: 5, picMm: 2.2, picSize: .8, picH: .5, picDir: 0, img: null,
    op: 'none', opGap: 26, opSize: .5, opLo: .15, opHi: .85, opFade: .5, opSide: 0, opDir: 0,
    line: 0, lip: 0, lipD: 100, footH: 0, join: 0, joinH: .5, // line: 0 = the outline of designs saved before it existed
    spots: [],
    wall: 3, openD: 80, openFull: false, openT: false, openB: false, cable: 'ring', bulb: 'a60', flange: 22,
    shrink: 18, partsMode: 'auto', partsMax: 6, parts: 3, seamRot: 0, draft: 1.5, spareH: 30, plaster: 40, marks: true,
  };
  // typical sizes, d = widest, l = total length with cap. All of them exist as LED
  const BULBS = { a60: ['Classic A60 · E27 LED', 60, 110], g45: ['Small globe G45 · E27 LED', 45, 78], g95: ['Globe G95 · E27 LED', 95, 138], g125: ['Globe G125 · E27 LED', 125, 175], t30: ['Tube T30 · E27 LED', 30, 185], c35: ['Candle C35 · E14 LED', 35, 100], mod: ['Flat LED module, 70 mm', 70, 16] };
  const HOLD = 52; // E27 holder with its nut, on an M10 x 1 nipple
  const CABLE = { ring: ['Shade ring, 42 mm', 42], small: ['E14 ring, 29 mm', 29], cord: ['Cord only, 11 mm', 11] };

  // ---------- noise ----------
  const hash = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 - 1640531527 | 0); h = Math.imul(h ^ h >>> 13, 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
  function noise(x, y, z) {
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); let a = x - X, b = y - Y, c = z - Z;
    a = a * a * a * (a * (a * 6 - 15) + 10); b = b * b * b * (b * (b * 6 - 15) + 10); c = c * c * c * (c * (c * 6 - 15) + 10);
    const f = (i, j) => mix(hash(X + i, Y + j, Z), hash(X + i, Y + j, Z + 1), c);
    return mix(mix(f(0, 0), f(1, 0), a), mix(f(0, 1), f(1, 1), a), b) * 2 - 1;
  }
  const rng = s => { let a = Math.imul(s | 0, 2654435761) >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };

  // ---------- cross-sections, radius by angle, about 1 at the widest ----------
  const poly = (n, p) => a => { const w = TAU / n, x = fr(a / w + .5) * w - w / 2; const c = Math.cos(Math.PI / n); return Math.pow(Math.pow(c / Math.cos(x), p) * (1 - 0) + 0, 1 / 1) * mix(1, 1, 0); };
  const sup = n => a => Math.pow(Math.pow(Math.abs(Math.cos(a)), n) + Math.pow(Math.abs(Math.sin(a)), n), -1 / n);
  const norm = f => { let m = 0; for (let i = 0; i < 720; i++) m = Math.max(m, f(i / 720 * TAU)); return a => f(a) / m; };
  const softPoly = n => { const ds = []; for (let i = 0; i < n; i++) ds.push(i / n * TAU); return norm(a => { let s = 0; for (const d of ds) { const c = Math.cos(a - d); if (c > 0) s += Math.pow(c, 14); } return Math.pow(s, -1 / 14); }); };
  const SECT = {
    round: ['Round', () => 1], square: ['Soft square', norm(sup(5))], triangle: ['Triangle', softPoly(3)], penta: ['Five sides', softPoly(5)], hexa: ['Six sides', softPoly(6)], octa: ['Eight sides', softPoly(8)],
    clover: ['Clover', norm(a => 1 + .16 * Math.cos(4 * a))], blossom: ['Five petals', norm(a => .8 + .2 * Math.pow(Math.abs(Math.cos(2.5 * a)), .8))], leaf: ['Leaf', norm(sup(1.35))], egg: ['Egg', norm(a => 1 + .18 * Math.cos(a - .9))], bean: ['Bean', norm(a => 1 + .13 * Math.cos(2 * a) - .16 * Math.cos(a) + .05 * Math.cos(3 * a))], cushion: ['Cushion', norm(sup(3))],
  };

  // ---------- skins: relief 0..1 (some a little below 0). a = turns around, n = repeats around, v = repeats up ----------
  const cellular = (x, y, n, jit, s) => { // nearest two cell points, periodic in x over n
    const X = Math.floor(x), Y = Math.floor(y); let d1 = 9, d2 = 9;
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const c = ((X + i) % n + n) % n, px = X + i + .5 + (hash(c, Y + j, s) - .5) * jit, py = Y + j + .5 + (hash(c, Y + j, s + 77) - .5) * jit, d = Math.hypot(px - x, py - y); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
    return [d1, d2];
  };
  const NN = (c, f, s) => noise(Math.sin(c.th) * c.R / f + s, c.y / f, Math.cos(c.th) * c.R / f - s);
  const SKINS = {
    smooth: ['Perfectly smooth', null],
    flutes: ['Flutes', c => { const x = fr(c.a) * 2 - 1; return mix(.5 + .5 * Math.cos(x * Math.PI), Math.pow(Math.abs(x), 1.6), c.ch); }],
    reeds: ['Reeds', c => { const x = fr(c.a) * 2 - 1; return Math.pow(Math.max(0, 1 - x * x), mix(.5, 1.6, c.ch)); }],
    pleats: ['Pleats', c => { const x = fr(c.a), k = mix(.5, .82, c.ch), t = x < k ? x / k : (1 - x) / (1 - k); return t * t * (3 - 2 * t) * .35 + t * .65; }],
    rings: ['Fine rings', c => mix(.5 + .5 * Math.cos(c.v * TAU), Math.pow(Math.abs(Math.sin(c.v * Math.PI)), .7), c.ch)],
    louvre: ['Louvres', c => { const x = fr(c.v), k = mix(.55, .84, c.ch); return x < k ? 1 - ss(0, k, x) : ss(k, 1, x); }],
    waves: ['Waves', c => .5 + .5 * Math.sin((c.v + mix(.2, 1.1, c.ch) * Math.sin(Math.round(c.n / 5 || 1) * c.th)) * TAU)],
    dunes: ['Dunes', c => { const w = NN(c, c.gap * 5, c.s) * mix(.8, 3, c.ch), x = fr(c.v + w); return x < .7 ? ss(0, .7, x) : 1 - ss(.7, 1, x); }],
    contour: ['Contour lines', c => { const w = NN(c, c.gap * mix(7, 3.4, c.ch), c.s) * 3.2 + c.v * .18; return Math.pow(Math.abs(Math.sin(w * Math.PI * 1.6)), .8); }],
    spiral: ['Spiral rope', c => { const x = fr(c.a + c.v * mix(.25, 1, c.ch)); return Math.sqrt(Math.max(0, 1 - (x * 2 - 1) ** 2)); }],
    scales: ['Scales', c => { let best = 0; for (let j = 0; j < 3; j++) { const row = Math.floor(c.v) + 1 - j, x = fr(c.a + (row & 1) * .5) - .5, y = c.v - row + 1.15, e = 1 - Math.hypot(x / .56, Math.max(0, .6 - y) / .62) ; if (e > 0 && y < 2) { best = Math.max(best, ss(0, mix(.5, .16, c.ch), e) * cl(1.05 - y * .52)); } } return best; }],
    koi: ['Fish scales', c => { let v = 0, rem = 1; const k = Math.floor(c.w * 2); for (let j = k + 2; j >= k - 2 && rem > .001; j--) { const x = fr(c.a + (j & 1) * .5) - .5, y = c.w - j * .5, t = Math.hypot(x, y) / .6; if (t >= 1) continue; const a = 1 - ss(.9, 1, t), own = .22 + .72 * Math.pow(t, 1.7) + .07 * c.ch * Math.cos(Math.atan2(x, -y) * 13) * ss(.25, .7, t) * (1 - ss(.8, .95, t)); v += rem * a * own; rem *= 1 - a; } return v; }],
    petals: ['Petals', c => { let best = 0; for (let j = 0; j < 3; j++) { const row = Math.floor(c.v) + 1 - j, x = Math.abs(fr(c.a + (row & 1) * .5) - .5), y = c.v - row + 1, w = .55 * Math.sqrt(cl(1 - Math.pow(cl(y / 2), mix(2.6, 1.5, c.ch)))), e = 1 - x / (w + 1e-4); if (y >= 0 && y < 2 && e > 0) best = Math.max(best, ss(0, .4, e) * (.35 + .32 * y) * ss(0, .2, y) * ss(2, 1.92, y) - .1 * (1 - ss(0, .12, x)) ); } return Math.max(0, best); }],
    weave: ['Woven', c => { const x = c.a, y = c.v, h = Math.sin(x * Math.PI) * (Math.floor(y) & 1 ? -1 : 1), bx = Math.abs(fr(y) - .5) * 2; return (.5 + .5 * h) * Math.pow(1 - bx * bx, mix(.4, 1, c.ch)); }],
    diamonds: ['Diamonds', c => { const p = fr(c.a + c.v * .5) - .5, q = fr(c.a - c.v * .5) - .5, m = Math.max(Math.abs(p), Math.abs(q)) * 2; return c.ch < .5 ? 1 - m : m; }],
    hammered: ['Hammered', c => { const [d] = cellular(c.a, c.v, c.n, mix(.5, 1, c.ch), c.s); return cl(d * d * 1.5); }],
    pebbles: ['Pebbles', c => { const [d, e] = cellular(c.a, c.v, c.n, mix(.35, .95, c.ch), c.s); return Math.sqrt(ss(0, .75, e - d)); }],
    crackle: ['Ice crackle', c => { const [d, e] = cellular(c.a, c.v, c.n, 1, c.s); return ss(0, mix(.28, .1, c.ch), e - d); }],
    rain: ['Rain', c => { const k = Math.floor(c.a), q = ((k % c.n) + c.n) % c.n, L = mix(3, 7, hash(q, 3, c.s)), y = c.v / L + hash(q, 5, c.s), x = fr(c.a) - .5, t = fr(y) - .5; return 1 - ss(.55, 1, Math.hypot(x / .42, Math.max(0, Math.abs(t) - .22) / (.42 / L) )); }],
    bark: ['Bark', c => { const w = NN({ ...c, y: c.y * .22 }, c.gap * 1.1, c.s), z = NN(c, c.gap * .7, c.s + 9); return cl(Math.pow(1 - Math.abs(w), mix(2, 5, c.ch)) + z * .22 + .1); }],
    veins: ['Veins', c => { const w = NN(c, c.gap * 2.4, c.s) + .4 * NN(c, c.gap, c.s + 4); return Math.pow(1 - Math.min(1, Math.abs(w) * 1.6), mix(3, 9, c.ch)); }],
    labyrinth: ['Labyrinth', c => { let s = 0; for (let i = 0; i < 7; i++) { const p = hash(i, 1, c.s) * TAU, k = i / 7 * TAU + .3; s += Math.sin((Math.cos(k) * c.th * Math.round(c.R * 7 / c.gap) / 7 * 1 + 0) + Math.sin(k) * c.y / c.gap * TAU + p + 2.2 * NN(c, c.gap * 3, c.s)); } return ss(-mix(1.6, .5, c.ch), mix(1.6, .5, c.ch), s); }],
    dimples: ['Dimples', c => { const row = Math.floor(c.v), x = fr(c.a + (row & 1) * .5) - .5, y = fr(c.v) - .5; return ss(0, mix(.48, .36, c.ch), Math.hypot(x, y)); }],
  };
  // the labyrinth must close around the shade, so its angle terms use whole numbers
  SKINS.labyrinth[1] = c => { const n = Math.max(3, c.n); let s = 0; for (let i = 0; i < 7; i++) { const k = i / 7 * Math.PI, p = hash(i, 1, c.s) * TAU; s += Math.sin(Math.round(Math.cos(k) * n) * c.th + Math.sin(k) * c.v * TAU + p + 1.6 * NN(c, c.gap * 2.5, c.s)); } const w = mix(1.8, .7, c.ch); return ss(-w, w, s); };

  // ---------- openings: signed distance in mm, negative inside the hole ----------
  const OPEN = {
    none: ['None', null],
    rice: ['Rice grains', (c, g, k) => { const row = Math.floor(c.v), x = (fr(c.a + (row & 1) * .5) - .5) * g, y = (fr(c.v) - .5) * g, t = (Math.floor(c.a + (row & 1) * .5) + row) & 1 ? .6 : -.6, u = x * Math.cos(t) + y * Math.sin(t), w = -x * Math.sin(t) + y * Math.cos(t), R = g * .42 * k; return (Math.hypot(u / .42, w) - R) * .55; }],
    dots: ['Round holes', (c, g, k) => { const row = Math.floor(c.v), x = (fr(c.a + (row & 1) * .5) - .5) * g, y = (fr(c.v) - .5) * g; return Math.hypot(x, y) - g * .42 * k; }],
    stars: ['Starry sky', (c, g, k) => { const X = Math.floor(c.a), Y = Math.floor(c.v); let m = 99; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const q = ((X + i) % c.n + c.n) % c.n, z = hash(q, Y + j, c.s); m = Math.min(m, Math.hypot(X + i + .5 + (hash(q, Y + j, c.s + 5) - .5) * .5 - c.a, Y + j + .5 + (hash(q, Y + j, c.s + 6) - .5) * .5 - c.v) * g - g * .3 * k * (.2 + z * z)); } return m; }],
    slits: ['Upright slits', (c, g, k) => { const row = Math.floor(c.v / 3.2), x = (fr(c.a + (row & 1) * .5) - .5) * g, y = (fr(c.v / 3.2) - .5) * g * 3.2, w = g * .3 * k, L = g * 1.6 * .8 - w; return Math.hypot(x, Math.max(0, Math.abs(y) - L)) - w; }],
    louvres: ['Level slots', (c, g, k) => { const row = Math.floor(c.v), x = (fr((c.a + (row & 1) * 1.6) / 3.2) - .5) * g * 3.2, y = (fr(c.v) - .5) * g, w = g * .28 * k; return Math.hypot(Math.max(0, Math.abs(x) - g * 1.28 + w), y) - w; }],
    arches: ['Arches', (c, g, k) => { const row = Math.floor(c.v / 1.7), x = (fr(c.a + (row & 1) * .5) - .5) * g, y = (fr(c.v / 1.7) - .5) * g * 1.7, w = g * .36 * k; return y > 0 ? Math.hypot(x, y) - w : Math.max(Math.abs(x) - w, -y - g * .62 * k); }],
    diamond: ['Lattice', (c, g, k) => { const p = fr(c.a + c.v * .5) - .5, q = fr(c.a - c.v * .5) - .5; return (Math.max(Math.abs(p), Math.abs(q)) - .43 * k) * g * .7; }],
    ice: ['Cracked ice', (c, g, k) => { const [d, e] = cellular(c.a, c.v, c.n, 1, c.s); return (mix(1, .13, k) - (e - d)) * g * .5; }],
  };

  // Slip follows the plaster at an even thickness, so a flat place stays thin and bright. A narrow raised line fills in
  // behind and is thicker: that is what draws the dark parts.
  // ---------- light pictures: brightness 0..1 over a square, x and y from 0 to 1 ----------
  const ridge = (x, s, o) => o + .16 * noise(x * 2.3 + s, s, 0) + .07 * noise(x * 6 + s, s, 3) + .025 * noise(x * 17, s, 8);
  const PICS = {
    none: ['None', null],
    mountains: ['Mountains and moon', (x, y, s) => { let t = .62 - .22 * y; const m = Math.hypot(x - .66, y - .82); t = mix(1, t, ss(.095, .105, m)); for (let i = 0; i < 4; i++) { const r = ridge(x, s * 3 + i * 7.3, .64 - i * .16); if (y < r) t = mix(.02, 1, Math.pow(ss(0, .2, r - y), .8)); } return t; }],
    waves: ['Sea waves', (x, y, s) => { let best = 0; for (let j = 4; j >= -1; j--) { const row = Math.floor(y * 6) + j - 1; for (const o of [0]) { const X = x * 5 + (row & 1) * .5, cx = Math.floor(X) + .5, d = Math.hypot(X - cx, (y * 6 - row) * .95) / .72; if (d < 1 && row >= 0) best = .12 + .88 * Math.pow(Math.abs(Math.sin(d * Math.PI * 3)), 1.2); } } return best; }],
    bamboo: ['Bamboo', (x, y, s) => { let d = 1; for (let i = 0; i < 4; i++) { const w = .012 + .012 * hash(i, 1, s), px = .14 + i * .24 + .1 * (hash(i, 2, s) - .5) + .05 * (y - .5) * (hash(i, 3, s) - .5) * 3, n = fr(y * 4.5 + hash(i, 4, s)); d = Math.min(d, Math.max(Math.abs(x - px) - w, .012 - Math.min(n, 1 - n) * .22)); for (let k = 0; k < 7; k++) { const ly = .2 + .75 * hash(i, k, s + 9), an = (hash(i, k, s + 5) - .5) * 2.4 - (k & 1 ? 0 : Math.PI), L = .11 + .08 * hash(k, i, s), dx = x - px, dy = y - ly, u = dx * Math.cos(an) + dy * Math.sin(an), v = -dx * Math.sin(an) + dy * Math.cos(an); if (u > 0 && u < L) d = Math.min(d, Math.abs(v) - .02 * Math.sin(u / L * Math.PI) ** .7 * (1.2 - u / L)); } } return mix(1, .16, ss(-.004, .01, d)); }],
    clouds: ['Clouds', (x, y, s) => ss(-.25, .45, .7 * noise(x * 3 + s, y * 6, s) + .35 * noise(x * 7, y * 13, s + 3) + .15 * noise(x * 15, y * 26, s + 6))],
    moon: ['Full moon', (x, y, s) => { const d = Math.hypot(x - .5, y - .5) / .34; return d < 1 ? .72 + .28 * noise(x * 7 + s, y * 7, 2) : .06 + .2 * Math.exp(-(d - 1) * 5); }],
    mist: ['Mountains in mist', null, (d, y, s, sz, gap, R) => { // four ranges that echo their own crest and fade downwards into mist; the sky stays smooth
      const q = R / sz, N = (f, z) => noise(Math.sin(d) * q * f + s, Math.cos(d) * q * f, z), mm = 1 / sz; let i = -1, h = 0; for (let k = 0; k < 4; k++) { const pk = (f, z) => .55 - 1.5 * Math.abs(N(f, z)), r = .66 - k * .165 + .2 * pk(2 + k * .25, k * 7.3 + s) + .075 * pk(5.2, k * 3.1 + 40) + .016 * N(16, k + 80); if (y < r) { i = k; h = (r - y) * sz; } }
      if (i < 0) { const m = Math.hypot(Math.sin(d) * R * .999, (y - .86) * sz); return Math.cos(d) > 0 ? .5 * Math.exp(-(((m - .1 * sz) / 1.5) ** 2)) : 0; }
      const far = .62 + .13 * i, depth = i / 3, g = gap * (1.36 + .34 * depth), fade = sz * (.78 + .22 * depth), w = Math.pow(.5 + .5 * Math.cos(Math.max(0, h - 1.2) / g * TAU), 1.3); return far * ss(0, 1.3, h) * (.5 * Math.exp(-h / (.1 * fade)) + .6 * w * Math.exp(-h / (.055 * fade))); }],
    image: ['Your picture', null],
  };
  const PN = 192, picCache = new Map();
  function picture(P) {
    const key = P.pic + '|' + P.seed + '|' + (P.img ? P.img.length + P.img.slice(0, 40) + P.img.slice(-40) : ''); if (picCache.has(key)) return picCache.get(key);
    const A = new Float32Array(PN * PN), f = PICS[P.pic] && PICS[P.pic][1];
    if (f) for (let j = 0; j < PN; j++) for (let i = 0; i < PN; i++) A[j * PN + i] = cl(f(i / (PN - 1), j / (PN - 1), P.seed));
    else if (P.img) { const b = atob(P.img); for (let i = 0; i < PN * PN && i < b.length; i++) A[i] = b.charCodeAt(i) / 255; }
    if (picCache.size > 12) picCache.clear(); picCache.set(key, A); return A;
  }
  const pick2 = (A, x, y) => { if (x < 0 || y < 0 || x > 1 || y > 1) return 0; x *= PN - 1; y *= PN - 1; const i = Math.min(PN - 2, x | 0), j = Math.min(PN - 2, y | 0), a = x - i, b = y - j, k = j * PN + i; return mix(mix(A[k], A[k + 1], a), mix(A[k + PN], A[k + PN + 1], a), b); };

  // ---------- silhouette ----------
  function curve(pts) { // smooth interpolation without overshoot (monotone cubic)
    const n = pts.length, d = [], m = []; for (let i = 0; i < n - 1; i++) d.push((pts[i + 1] - pts[i]) * (n - 1));
    for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]));
    return h => { const x = cl(h) * (n - 1), i = Math.min(n - 2, x | 0), t = x - i, H = 1 / (n - 1), t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * pts[i] + (t3 - 2 * t2 + t) * H * m[i] + (-2 * t3 + 3 * t2) * pts[i + 1] + (t3 - t2) * H * m[i + 1]; };
  }
  let SKINF = null; // the same for surface patterns that need the place in space: (P, F) => (x, y, z, nx, ny, nz) => mm
  let BODYF = null; // set by the program that joins Lucerna to the sculptures: P => { mean(h), at(th, h), cx(h), cz(h) }, radii with half the width as 1
  const twisted = P => !!(P.base && P.kind === 'table' && P.bJoint !== 'seat');
  // twist lock: lugs on the body, notches of the same outline in the shade's opening. s = mm along the edge from the middle of one
  const lug = (s, play = 0) => (4.5 + play) * (1 - ss(7 + play * 1.3, 16 + play * 1.3, Math.abs(s)));
  const notches = sec => { const n = sec.length, a = sec.map(q => q[2]); return (n === 2 || n === 3 ? a.map((_, i) => i) : n < 6 ? [0, 2] : [0, 2, 4]).map(i => a[i]); };
  const TURN = 45 * RAD, lugs = (th, at, r, play) => { let m = 0; for (const a of at) { let d = th - a; d -= TAU * Math.round(d / TAU); m = Math.max(m, lug(d * r, play)); } return m; };
  const topRad = P => P.kind === 'hang' && !P.openT ? CABLE[P.cable][1] / 2 : 0;
  function macro(P) {
    const W = P.width / 2, H = P.height, cv = curve(P.prof), wall = P.kind === 'wall', tr = topRad(P), rm = tr ? tr + 7 : 0;
    const closeT = !P.openT, closeB = wall && !P.openB, or = P.openD / 2 + (twisted(P) ? 13 : 6), one = !!P.line && twisted(P) && P.bSec === 'same'; // one line with the body below: the foot is not rounded off
    const cap = (d, c, p) => d >= c ? 1 : Math.pow(Math.max(0, 1 - Math.pow(1 - d / c, p)), 1 / p);
    const tier = P.tiers ? h => { const x = fr(h * P.tiers * .99999), k = mix(.06, .5, P.tierS), a = Math.abs(P.tierD), s = P.tierD < 0 ? 1 - x : x; return 1 - a * (s < 1 - k ? s / (1 - k) : 1 - ss(1 - k, 1, s)); } : null;
    const lip = !wall && P.openT && P.kind !== 'hang' ? P.lip : 0, ft = wall || P.openFull || one ? 0 : P.footH;
    const wave = h => { let r = 1; if (tier) r *= tier(h); if (P.rings) r *= 1 + P.ringD * Math.cos(h * P.rings * TAU); return r; };
    const R00 = h => {
      let r = cv(h); if (!P.line) r *= wave(h);
      r *= W; if (closeT || lip) { const q = cap(1 - h, P.capT, P.crownT); r = rm + Math.max(0, r - rm) * q; }
      if (closeB) r *= cap(h, Math.max(.02, P.capB), P.crownB);
      else if (one) r = Math.max(r, or); else if (!wall && P.capB > .002 && !P.openFull) { const q = cap(h, P.capB, P.crownB); r = Math.min(r, or) + Math.max(0, r - or) * mix(.35, 1, q); }
      return r;
    };
    // one flowing line: the outline is evened out along its own length, so no bend is left where two pieces of curve meet
    const flowing = () => {
      const n = 900, X = [], Y = [], S = [0]; for (let i = 0; i <= n; i++) { const t = i / n, h = .5 - .5 * Math.cos(t * Math.PI); X.push(Math.max(R00(h), !wall && !P.openFull && !ft ? or * (1 - ss(0, .1, h)) : 0)); Y.push(h * H); if (i) S.push(S[i - 1] + Math.hypot(X[i] - X[i - 1], Y[i] - Y[i - 1])); }
      const L = S[n], m = 1000, st = L / m, x = [], y = []; for (let i = 0, p = 0; i <= m; i++) { const s = i * st; while (p < n - 1 && S[p + 1] < s) p++; const t = cl((s - S[p]) / (S[p + 1] - S[p] || 1)); x.push(mix(X[p], X[p + 1], t)); y.push(mix(Y[p], Y[p + 1], t)); }
      const sg = P.line * .055 * L * (closeT && P.crownT > 3 ? .35 : 1) * (P.tiers ? .7 : 1) / st, w = Math.ceil(sg * 3), topM = (closeT || lip) && !rm, G = []; let g0 = 0; for (let k = -w; k <= w; k++) { const v = Math.exp(-k * k / 2 / sg / sg); G.push(v); g0 += v; }
      const at = i => i < 0 ? (closeB ? [-x[-i], y[-i]] : [2 * x[0] - x[-i], 2 * y[0] - y[-i]]) : i > m ? (topM ? [-x[2 * m - i], y[2 * m - i]] : [2 * x[m] - x[2 * m - i], 2 * y[m] - y[2 * m - i]]) : [x[i], y[i]];
      const u = [], v = []; for (let i = 0; i <= m; i++) { let a = 0, b = 0; for (let k = -w; k <= w; k++) { const q = at(cl(i + k, -m, 2 * m)); a += q[0] * G[k + w]; b += q[1] * G[k + w]; } u.push(a / g0); v.push(b / g0); }
      const y0 = v[0], y1 = v[m], f = Math.max(...x) / Math.max(...u), e0 = u[0]; for (let i = 0; i <= m; i++) { v[i] = (v[i] - y0) / (y1 - y0); u[i] = Math.max(0, closeB || topM ? u[i] * mix(1, f, closeB ? 1 : (Math.abs(W-e0)<1e-7 ? 0 : ss(e0, W, u[i]))) : u[i] * mix(1, f, (Math.abs(W-e0)<1e-7 ? 0 : ss(e0, W, u[i])))); if (i && v[i] <= v[i - 1]) v[i] = v[i - 1] + 1e-9; }
      return h => { if (h <= 0) return u[0]; if (h >= 1) return u[m]; let a = 0, b = m; while (b - a > 1) { const c = a + b >> 1; v[c] <= h ? a = c : b = c; } return mix(u[a], u[b], (h - v[a]) / (v[b] - v[a])); };
    };
    const line = P.line && !(BODYF && P.body) ? flowing() : null, RL = line ? h => line(h) * wave(h) : R00, sm = (a, b, k) => { const d = cl(.5 + (a - b) / 2 / k); return mix(b, a, d) + k * d * (1 - d); };
    // a jar's mouth and foot: the belly is drawn between them
    const R0 = lip || ft ? h => { const y = h * H, g = (y - ft) / (H - lip - ft), n = P.lipD / 2 * (1 + .05 * cl((y - H + lip) / (lip || 1))); let r = g < 0 ? 0 : g > 1 ? 0 : RL(g); if (ft && y < ft + 40) r = g < 0 ? or : sm(r, or, 2.5); if (lip) r = y > H - lip ? Math.max(n, r) : y > H * .5 ? sm(r, P.lipD / 2, 3.5 * cl((H - lip - y) / 6 + .01)) : r; return r; } : RL;
    const B = BODYF && P.body ? BODYF(P) : null, R1 = B ? h => { let r = B.mean(h) * W; if (tier) r *= tier(h); if (P.rings) r *= 1 + P.ringD * Math.cos(h * P.rings * TAU); if (closeB) r *= cap(h, Math.max(.02, P.capB), P.crownB); if (wall) r *= cap(1 - h, .13, 2.2); if (rm) r = Math.hypot(r, rm); return r; } : R0;
    // the narrowest a shade may be next to a circular opening
    const min = h => Math.max(!wall && !P.openFull ? or * (1 - ss(0, .1, h)) : 0, rm);
    return { W, H, R0: R1, min, wall, rm, closeT, closeB, B, one };
  }

  function fieldSetup(P) {
    const M = macro(P), sA = SECT[P.secA] ? SECT[P.secA][1] : SECT.round[1], sB = SECT[P.secB] ? SECT[P.secB][1] : SECT.round[1], sd = P.seed * 13.7, tw = P.twist * RAD;
    const lobe = P.lobes ? (a => { const c = .5 + .5 * Math.cos(a * P.lobes); return 1 - P.lobeD * 2 * (1 - (P.lobeS >= 1 ? 1 - Math.pow(1 - c, P.lobeS) : Math.pow(c, 1 / P.lobeS))); }) : null;
    const wall = M.wall, dep = P.depth;
    // shape factor by angle and height, before relief
    const shape = (th, h, rb) => {
      let k = 1, q = th; if (dep !== 1) { const s = Math.sin(th), c = Math.cos(th) / dep; q = Math.atan2(s, c); k = Math.sqrt(1 / (s * s + c * c)); }
      let a = q - tw * h, f = M.B ? mix(1, M.B.at(a, h), P.secAmt) : P.secA === P.secB ? sA(a) : mix(sA(a), sB(a), ss(.1, .9, h)); f = mix(1, f, P.secAmt); if (lobe) f *= lobe(a);
      if (P.folds) { const b = mix(1, .15, P.foldW < 0 ? 0 : P.foldW >= .5 ? h * (P.foldW - .5) * 2 : (1 - h) * (1 - P.foldW * 2)); const n1 = noise(Math.sin(a) * 1.3 + sd, h * 1.2, Math.cos(a) * 1.3), n2 = noise(Math.sin(a) * 1.1 - sd, h * .8 + 5, Math.cos(a) * 1.1); f *= 1 + P.foldD * b * (Math.sin(P.folds * a + n1 * 3.2) * (.75 + .5 * n2) - .4); }
      if (P.swell) { const d = Math.cos(a - P.swellDir * RAD), g = Math.exp(-(((h - P.swellH) / .28) ** 2)); f *= 1 + P.swell * g * (d > 0 ? d * d : 0); }
      if (P.wob) f *= 1 + P.wob * (.75 * 1.3 * noise(Math.sin(a) * P.wobS * .6 + sd, h * P.wobS * M.H / M.W * .35, Math.cos(a) * P.wobS * .6 + sd) + .25 * noise(Math.sin(a) * P.wobS * 1.4, h * P.wobS * M.H / M.W * .8, Math.cos(a) * P.wobS * 1.4 - sd));
      return f * k;
    };
    const sx = h => P.sway ? P.sway * M.W * (Math.sin(h * Math.PI * P.swayN + P.seed) - Math.sin(P.seed)) * .5 : 0, sz = h => P.sway && !wall ? P.sway * M.W * (Math.cos(h * Math.PI * P.swayN * .8 + P.seed * 2) - Math.cos(P.seed * 2)) * .35 : 0;
    const bc = M.B && P.kind !== 'hang', cx = bc ? h => sx(h) + M.B.cx(h) * M.W : sx, cz = bc && !wall ? h => sz(h) + M.B.cz(h) * M.W * dep : sz;
    // average radius sets how many repeats go around
    let s = 0; for (let i = 0; i < 40; i++) s += M.R0((i + .5) / 40); const Rav = Math.max(20, s / 40) * (1 + dep) / 2;
    const warp = gap => { const n = 400, T = [0]; for (let i = 0, p = M.R0(0); i < n; i++) { const r = M.R0((i + 1) / n); T.push(T[i] + Rav / Math.max(.3 * Rav, (r + p) / 2) * Math.min(4 * M.H / n, Math.hypot(r - p, M.H / n)) / gap); p = r; } const s0 = Rav / Math.max(.3 * Rav, M.R0(0)) / gap; return (h, v) => { if (h <= 0) return v * s0; const x = cl(h) * n, i = Math.min(n - 1, x | 0); return mix(T[i], T[i + 1], x - i); }; }; // rows get smaller with the radius
    const layer = q => { const S = SKINS[P['t' + q]]; if (!S || !S[1] || !P['mm' + q]) return null; const gap = P['gap' + q], n = Math.max(2, Math.round(TAU * Rav / gap)), mm = P['mm' + q], ch = P['ch' + q], lo = P['lo' + q], hi = P['hi' + q], fd = P['fade' + q], tw = P['tw' + q] * RAD, c = { n, ch, gap, s: P.seed * 7 + q * 31, R: Rav }, wp = P['t' + q] === 'koi' ? warp(gap) : null;
      return (th, h, v, flat) => { const z = (lo > 0 ? ss(lo - fd / 2, lo + fd / 2, h) : 1) * (hi < 1 ? 1 - ss(hi - fd / 2, hi + fd / 2, h) : 1); if (z <= 0) return 0; const t = th - tw * h; c.th = t; c.a = t / TAU * n + 500 * n; c.v = v / gap; c.y = v; if (wp) c.w = flat ? c.v : wp(h, v); return S[1](c) * mm * z; }; };
    const L1 = layer(1), L2 = layer(2), direct = PICS[P.pic] && PICS[P.pic][2], pic = P.pic !== 'none' && !direct && (P.pic !== 'image' || P.img) ? picture(P) : null;
    const picHalf = wall ? HP * .92 : Math.min(Math.PI, P.picSize * M.H / Rav / 2), pd = P.picDir * RAD;
    const pics = direct ? (th, h, v) => { const y = (h - P.picH) / P.picSize + .5; if (y < 0 || y > 1) return 0; return P.picMm * direct(th - pd, y, P.seed * 3.7, P.picSize * M.H, P.picGap, wall ? M.W * dep : Rav) * ss(0, .05, Math.min(y, 1 - y)); } : pic ? (th, h, v) => { let d = th - pd; d -= TAU * Math.round(d / TAU); const sz = P.picSize, y = (h - P.picH) / sz + .5, x = wall ? .5 + Math.sin(d) * M.W / (sz * M.H) : .5 + d / (2 * picHalf); if (x < 0 || x > 1 || y < 0 || y > 1) return 0; const t = (1 - pick2(pic, x, y)) * ss(0, .06, Math.min(x, 1 - x, y, 1 - y)); if (t < .02) return 0; const g = Math.abs(fr(v / P.picGap) - .5) * 2, w = mix(.3, .95, t); return P.picMm * Math.pow(t, .75) * (1 - ss(w * .3, w, g)); } : null;
    const O = OPEN[P.op] && OPEN[P.op][1], on = Math.max(2, Math.round(TAU * Rav / P.opGap)), oc = { n: on, s: P.seed * 5 + 3 };
    const holes = O ? (th, h, v) => { const z = Math.min(ss(P.opLo - .001, P.opLo + P.opFade * .5 + .002, h), 1 - ss(P.opHi - P.opFade * .5 - .002, P.opHi + .001, h)); let k = P.opSize * z; if (P.opSide) k *= mix(1, ss(-.1, .8, Math.cos(th - P.opDir * RAD)), P.opSide); if (k < .12) return 9; oc.a = th / TAU * on + 500 * on; oc.v = v / P.opGap; return O(oc, P.opGap, k); } : null;
    const joint = P.join && !wall ? (th, h) => { const o = P.joinH * M.H + 5 * noise(Math.sin(th) * 1.2 + sd, 3, Math.cos(th) * 1.2), d = (h * M.H - o) / 5.5; return P.join * Math.exp(-d * d) * (.8 + .4 * noise(Math.sin(th) * 4, sd, Math.cos(th) * 4)); } : null; // where the two bowls of a jar were joined
    return { M, shape, joint, cx, cz, L1, L2, pics, holes, Rav };
  }

  // hand spots: th (degrees), h (0..1), size (mm across), mm (strength)
  const SPOTS = {
    press: ['Press in', 60, 10, (d, m) => -m * (1 - ss(0, 1, d))], pull: ['Pull out', 60, 12, (d, m) => m * (1 - ss(0, 1, d))],
    ripple: ['Ripples', 90, 3, (d, m, s) => m * (1 - ss(.6, 1, d)) * (.5 + .5 * Math.cos(d * s / 10 * Math.PI))], bowl: ['Hollow with a lip', 60, 8, (d, m) => -m * (1 - ss(0, .78, d)) + m * .3 * Math.exp(-(((d - .84) / .1) ** 2))],
    swirl: ['Swirl', 90, 3, (d, m, s, a) => m * (1 - ss(.7, 1, d)) * ss(0, .15, d) * (.5 + .5 * Math.sin(a * 3 + d * 14))], smooth: ['Calm the surface', 80, 1, null], hole: ['Cut a hole', 30, 1, null],
  };

  // ---------- release: every slice, every mold part ----------
  function sectors(A, n, rot, wall) { // A: column angles; returns [first column, last column, pull angle]
    const N = A.length, out = [];
    if (wall) { for (let k = 0; k < n; k++) { const a = Math.round(k / n * (N - 1)), b = Math.round((k + 1) / n * (N - 1)); out.push([a, b, (A[a] + A[b]) / 2]); } return out; }
    const o = ((Math.round(rot / TAU * N) % N) + N) % N;
    for (let k = 0; k < n; k++) { const a = o + Math.round(k / n * N), b = o + Math.round((k + 1) / n * N), t = i => A[i % N] + TAU * Math.floor(i / N); out.push([a, b, (t(a) + t(b)) / 2]); } return out;
  }
  function carve(r, N, rows, A, sec, wall, draft) { // lowers r where it would catch
    let most = 0; const ang = i => wall ? A[i] : A[i % N] + TAU * Math.floor(i / N);
    for (const [a, b, d] of sec) {
      const half = (ang(b) - ang(a)) / 2, dl = Math.min(draft * RAD, Math.max(0, HP - half - 1e-6));
      let m = a; while (m < b && ang(m) < d) m++;
      const kR = [], kL = []; for (let i = b - 1; i >= m; i--) { const p = ang(i) - d + dl, q = ang(i + 1) - d + dl; kR.push(p <= 1e-9 ? 1e9 : Math.sin(q) / Math.sin(p)); }
      for (let i = a + 1; i < m; i++) { const p = d - ang(i) + dl, q = d - ang(i - 1) + dl; kL.push(p <= 1e-9 ? 1e9 : Math.sin(q) / Math.sin(p)); }
      for (let j = 0; j < rows; j++) {
        const o = j * N; let x = r[o + b % N];
        if (wall) x = r[o + b];
        for (let i = b - 1, t = 0; i >= m; i--, t++) { const c = o + (wall ? i : i % N), y = x * kR[t] * .999999; if (r[c] > y) { most = Math.max(most, r[c] - y); r[c] = y; } x = r[c]; }
        x = r[o + (wall ? a : a % N)];
        for (let i = a + 1, t = 0; i < m; i++, t++) { const c = o + (wall ? i : i % N), y = x * kL[t] * .999999; if (r[c] > y) { most = Math.max(most, r[c] - y); r[c] = y; } x = r[c]; }
      }
    }
    return most;
  }
  function blur(D, N, rows, rx, ry, wall) {
    const T = new Float64Array(D.length);
    for (let p = 0; p < 2; p++) {
      for (let j = 0; j < rows; j++) { let s = 0; const o = j * N, at = i => wall ? D[o + cl(i, 0, N - 1)] : D[o + (i % N + N) % N]; for (let i = -rx; i <= rx; i++) s += at(i); for (let i = 0; i < N; i++) { T[o + i] = s / (2 * rx + 1); s += at(i + rx + 1) - at(i - rx); } }
      for (let i = 0; i < N; i++) { let s = 0; const at = j => T[cl(j, 0, rows - 1) * N + i]; for (let j = -ry; j <= ry; j++) s += at(j); for (let j = 0; j < rows; j++) { D[j * N + i] = s / (2 * ry + 1); s += at(j + ry + 1) - at(j - ry); } }
    }
    return D;
  }
  function plan(P, r, N, rows, A, wall) { // fewest parts that keep the shape; softening only for what still catches
    const stI = Math.max(1, Math.round(N / 180)), stJ = Math.max(1, Math.round(rows / 90)), n2 = wall ? Math.floor((N - 1) / stI) + 1 : Math.floor(N / stI), r2 = Math.ceil(rows / stJ), S = new Float64Array(n2 * r2), A2 = Array.from({ length: n2 }, (_, i) => A[Math.min(N - 1, i * stI)]);
    if (wall) A2[n2 - 1] = A[N - 1];
    for (let j = 0; j < r2; j++) for (let i = 0; i < n2; i++) S[j * n2 + i] = r[j * stJ * N + (wall && i === n2 - 1 ? N - 1 : i * stI)];
    const cost = (n, rot) => { const T = S.slice(); carve(T, n2, r2, A2, sectors(A2, n, rot, wall), wall, P.draft); let m = 0, s = 0; for (let i = 0; i < T.length; i++) { const d = S[i] - T[i]; if (d > m) m = d; s += d * d; } return [m, Math.sqrt(s / T.length)]; };
    const ns = P.partsMode === 'fixed' ? [cl(P.parts, wall ? 1 : 2, 8)] : Array.from({ length: 8 }, (_, i) => i + 1).filter(n => n >= (wall ? 1 : 2) && n <= Math.max(P.partsMax, 2) && (!wall || n <= 4)); let best = null;
    for (const n of ns) {
      const rots = wall ? [0] : P.partsMode === 'fixed' ? [P.seamRot * RAD] : Array.from({ length: 12 }, (_, i) => i / 12 * TAU / n); let b = null;
      for (const o of rots) { const [m, s] = cost(n, o); if (!b || s < b.s - 1e-4) b = { n, rot: o, m, s }; }
      const score = b.s + b.m * .05 + n * .035; if (!best || score < best.score) best = { ...b, score }; if (b.m < .25) { best = b; break; }
    }
    return best;
  }

  // ---------- build ----------
  // rows run from the bottom to the top. zone: -1 below the shade (cut away), 0 shade, 1 above it (cut away)
  function build(P0, q = {}) {
    const P = { ...DEF, ...P0 }, F = fieldSetup(P), { M } = F, wall = M.wall, H = P.height, k = 1 / (1 - P.shrink / 100);
    const carved = P.pic === 'mist' || P.t1 === 'petals' || P.t2 === 'petals';
    const request = q.cell || 2;
    const cell = carved && request <= 1.4 ? request * (P.pic === 'mist' ? .8 : .9) : request;
    // silhouette sampled by its own length, so round tops and deep steps get as many points as straight sides
    const NS = 3000, hs = new Float64Array(NS + 1), sl = new Float64Array(NS + 1); let pr = 0;
    const hOf = t => { const e = M.closeT, b = M.closeB; if (e && b) return .5 - .5 * Math.cos(t * Math.PI); if (e) return Math.sin(t * HP); if (b) return 1 - Math.cos(t * HP); return t; }; // closer samples at closed ends
    for (let i = 0; i <= NS; i++) { const h = hs[i] = hOf(i / NS), r = M.R0(h); if (i) sl[i] = sl[i - 1] + Math.hypot(r - pr, (h - hs[i - 1]) * H); pr = r; }
    const len = sl[NS], nr = cl(Math.ceil(len / cell), 24, q.maxRows || 5000), rowsB = [];
    for (let i = 0, p = 0; i <= nr; i++) { const s = i / nr * len; while (p < NS - 1 && sl[p + 1] < s) p++; const t = sl[p + 1] > sl[p] ? (s - sl[p]) / (sl[p + 1] - sl[p]) : 0; rowsB.push({ h: mix(hs[p], hs[p + 1], cl(t)), v: s, z: 0 }); }
    rowsB[nr].h = 1; for (let i = 1; i <= nr; i++) if (rowsB[i].h <= rowsB[i - 1].h) rowsB[i].h = rowsB[i - 1].h + 1e-7;
    const N0 = Math.ceil((wall ? Math.PI : TAU) * M.W * Math.max(1, .5 + P.depth / 2) / cell), N = wall ? cl(N0 | 1, 41, 4001) : cl(Math.ceil(N0 / 12) * 12, 72, 4800), A = new Float64Array(N);
    for (let i = 0; i < N; i++) A[i] = wall ? -HP + Math.PI * i / (N - 1) : TAU * i / N;
    const nB = nr + 1, base = new Float64Array(N * nB), r = new Float64Array(N * nB), hole = new Float32Array(N * nB).fill(9), rlf = new Float32Array(N * nB);
    const sp = (P.spots || []).map(s => ({ ...s, t: s.th * RAD, S: SPOTS[s.type] })).filter(s => s.S);
    const ext = SKINF ? SKINF(P, F) : null;
    for (let j = 0; j < nB; j++) {
      const { h, v } = rowsB[j], rb = M.R0(h), mn = M.min(h), h2 = Math.min(1, h + 1e-4), h1 = Math.max(0, h2 - 2e-4), dr = (M.R0(h2) - M.R0(h1)) / ((h2 - h1) * H), up = 1 / Math.hypot(1, dr);
      let near = ss(.1, .42, rb / F.Rav); const round = M.rm ? ss(M.rm + 1, M.rm + M.W * .25, rb) : ss(0, .3, rb / M.W), ew = near * ss(.12, .45, up) * (M.rm ? round : 1), foot = !wall && !P.openFull && !(M.one && P.bT === 'same') ? ss(0, 5, h * H) : 1; // relief that goes on in the body below does not stop at the joint
      for (let i = 0; i < N; i++) {
        const th = A[i], o = j * N + i; let f = F.shape(th, h, rb); if (M.rm) f = mix(1, f, round); let b = Math.max(rb * f, mn); base[o] = b;
        let e = 0; if (F.L1) e += F.L1(th, h, v); if (F.L2) e += F.L2(th, h, v); if (F.pics) e += F.pics(th, h, v); if (F.joint) e += F.joint(th, h); if (ext && ew > 0) { const s = Math.sin(th), c = Math.cos(th); e += ext(F.cx(h) + b * s, h * H, F.cz(h) + b * c, s * up, -dr * up, c * up); } e *= ew * foot; if (wall) e *= ss(0, 9, Math.cos(th) * b); let hl = F.holes && ew > .5 ? F.holes(th, h, v) : 9;
        for (const s of sp) { let d = th - s.t; d -= TAU * Math.round(d / TAU); const x = d * Math.max(b, 12), y = (h - s.h) * H / Math.max(.3, up), D = Math.hypot(x, y) / (s.size / 2); if (s.type === 'hole') hl = Math.min(hl, (D - 1) * s.size / 2); else if (D < 1) { if (s.type === 'smooth') { const c = ss(.6, 1, D); e *= c; if (c < .5) hl = 9; } else e += s.S[3](D, s.mm, s.size, Math.atan2(y, x)) * ss(.05, .3, up); } }
        if (hl < 9) { const edge = Math.min(h * H, (1 - h) * H); if (edge < 9 || (wall && Math.min(th + HP, HP - th) * b < 9)) hl = Math.max(hl, 9 - Math.min(edge, wall ? Math.min(th + HP, HP - th) * b : 99)); }
        hole[o] = hl; e = Math.max(e, -b * .6); rlf[o] = e; r[o] = Math.max(.0001, b + e);
      }
    }
    // Smooth the relief field alone, before computing the parting lines.
    // Half a cell of filtering at a crest keeps oblique cuts and the moon
    // continuous. Leave the silhouette, openings and joint geometry alone.
    if (carved && request <= 1.4) {
      const filtered = blur(rlf.slice(), N, nB, 1, 1, wall);
      for (let j = 1; j + 1 < nB; j++) {
        const y = rowsB[j].h * H;
        const weight = .52 * ss(3, 9, Math.min(y, H-y));
        for (let i = 0; i < N; i++) {
          const o = j*N + i;
          if (hole[o] < 2 || (wall && (i === 0 || i === N-1))) continue;
          const d = (filtered[o] - rlf[o]) * weight;
          r[o] = Math.max(.0001, r[o] + d);
          rlf[o] += d;
        }
      }
    }
    // choose the mold, then soften what would still catch
    const raw = r.slice(), pl = plan(P, r, N, nB, A, wall), sec = sectors(A, pl.n, pl.rot, wall);
    const mark = q.print ? 1.4 / k : 0; if (mark) for (let i = 0; i < r.length; i++) if (hole[i] < 1) r[i] -= Math.min(r[i] * .5, mark * (1 - ss(-.8, .8, hole[i])));
    let W = r.slice(), soft = carve(W, N, nB, A, sec, wall, P.draft);
    if (soft > .05) for (let p = 0; p < 2; p++) { const D = new Float64Array(W.length); for (let i = 0; i < D.length; i++) D[i] = r[i] - W[i]; blur(D, N, nB, Math.max(1, Math.round((p ? 1 : 2.5) / cell)), Math.max(1, Math.round((p ? 1 : 2.5) / cell)), wall); for (let i = 0; i < D.length; i++) W[i] = Math.max(1e-4, Math.min(r[i], r[i] - D[i])); carve(W, N, nB, A, sec, wall, P.draft); }
    let changed = 0, mx = 0; for (let i = 0; i < W.length; i++) { const d = r[i] - W[i]; if (d > .3) changed++; if (d > mx) mx = d; rlf[i] += Math.max(-3, W[i] - raw[i]); }
    const f = { P, M, F, A, N, nB, rows: rowsB, r: W, base, hole, rlf, sec, seams: pl, wall, H, cell, k, soft: mx, softPct: 100 * changed / W.length, cx: F.cx, cz: F.cz, len };
    if (wall) f.back = wallBack(f);
    return f;
  }

  // wall thickness left by slip casting: the inside follows the plaster at a constant distance, so fine relief is
  // filled in behind and the bottom of a narrow groove stays the thinnest, brightest place
  function thickness(f) {
    const { N, nB, rlf, cell, P } = f, t = P.wall, T = new Float32Array(N * nB), q = Math.min(6, Math.ceil(t / cell)), off = [], cy = f.len / (nB - 1), cX = (f.wall ? Math.PI / (N - 1) : TAU / N) * f.F.Rav;
    for (let b = -q; b <= q; b++) for (let a = -q; a <= q; a++) { const d2 = (a * cX) ** 2 + (b * cy) ** 2; if (d2 <= t * t) off.push([a, b, Math.sqrt(t * t - d2)]); }
    let flat = true; for (let i = 0; i < rlf.length && flat; i++) if (Math.abs(rlf[i]) > .05) flat = false; if (flat) return T.fill(t);
    for (let j = 0; j < nB; j++) for (let i = 0; i < N; i++) { let g = 1e9; for (const [a, b, h] of off) { const J = j + b; if (J < 0 || J >= nB) continue; let I = i + a; if (f.wall) { if (I < 0 || I >= N) continue; } else I = (I + N) % N; const x = rlf[J * N + I] - h; if (x < g) g = x; } T[j * N + i] = Math.min(t * 2.6, Math.max(t, rlf[j * N + i] - g)); }
    return T;
  }

  // the fired shade: outer surface only, with hole distance and wall thickness for the picture
  function shade(f) {
    const { N, nB, A, r, rows, wall, H } = f, nc = wall ? N : N + 1, pos = new Float32Array(nc * nB * 3), hole = new Float32Array(nc * nB), T0 = thickness(f), T = new Float32Array(nc * nB), idx = new Uint32Array((nc - 1) * (nB - 1) * 6);
    for (let j = 0, p = 0; j < nB; j++) { const h = rows[j].h, x = f.cx(h), z = f.cz(h); for (let i = 0; i < nc; i++, p++) { const o = j * N + i % N; pos[p * 3] = x + r[o] * Math.sin(A[i % N]); pos[p * 3 + 1] = h * H; pos[p * 3 + 2] = z + r[o] * Math.cos(A[i % N]); hole[p] = f.hole[o]; T[p] = T0[o]; } }
    for (let j = 0, p = 0; j < nB - 1; j++) for (let i = 0; i < nc - 1; i++) { const a = j * nc + i, b = a + nc; idx[p++] = a; idx[p++] = a + 1; idx[p++] = b + 1; idx[p++] = a; idx[p++] = b + 1; idx[p++] = b; }
    // normals from the grid, joined at the back seam
    const nor = new Float32Array(pos.length); for (let t = 0; t < idx.length; t += 3) { const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3, ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2], X = uy * vz - uz * vy, Y = uz * vx - ux * vz, Z = ux * vy - uy * vx; for (const i of [a, b, c]) { nor[i] += X; nor[i + 1] += Y; nor[i + 2] += Z; } }
    if (!wall) for (let j = 0; j < nB; j++) { const a = j * nc * 3, b = a + N * 3; for (let c = 0; c < 3; c++) nor[a + c] = nor[b + c] = nor[a + c] + nor[b + c]; }
    for (let j of [0, nB - 1]) if (r[j * N + (N >> 1)] < 1) { let s = [0, 0, 0]; for (let i = 0; i < nc; i++) for (let c = 0; c < 3; c++) s[c] += nor[(j * nc + i) * 3 + c]; for (let i = 0; i < nc; i++) for (let c = 0; c < 3; c++) nor[(j * nc + i) * 3 + c] = s[c]; }
    for (let i = 0; i < nor.length; i += 3) { const l = Math.hypot(nor[i], nor[i + 1], nor[i + 2]) || 1; nor[i] /= l; nor[i + 1] /= l; nor[i + 2] /= l; }
    return { positions: pos, normals: nor, hole, thick: T, indices: idx, nc, nr: nB };
  }

  // ---------- the printed positive: shade plus the parts that are cut away after casting ----------
  // Grid of full slices: every row has the same columns. Units: print mm.
  function printGrid(f) {
    const { N, A, r, rows, nB, wall, H, P, M, k } = f, R = [], step = 1.2 / k, sH = P.spareH / k, or = P.openD / 2, inS = f.sec.map(s => s[0] % N), nt = twisted(P) ? notches(f.sec) : null;
    const row = (y, h, fn, z) => { const a = new Float64Array(N); for (let i = 0; i < N; i++) a[i] = fn(i); R.push({ y, cx: f.cx(h), cz: f.cz(h), r: a, z }); };
    const ridge = i => { if (!P.marks || wall) return 0; let m = 0; for (const s of inS) { let d = Math.abs(i - s); d = Math.min(d, N - d); const x = d * TAU / N * (P.openFull ? M.W : or); m = Math.max(m, 1.6 / k * (1 - ss(0, 1.8 / k, x))); } return m; };
    const top = (y0, h, rad, shr) => { // closed cap that is cut off after casting
      const c = 14 / k, n = 14; for (let j = 0; j <= n; j++) { const t = j / n, y = y0 + .02 + c * Math.sin(t * HP), g = Math.pow(Math.max(0, 1 - Math.pow(Math.sin(t * HP), 2.6)), 1 / 2.6); row(y, h, i => Math.max(1e-4, rad(i) * shr * g), 1); }
    };
    const mean = o => { let t = 0; for (let i = 0; i < N; i++) t += r[o + i]; return t / N; }, m0 = mean(0), s0 = 1 - step / Math.max(4, m0);
    if (wall) { if (P.openB) { const c = 14 / k, n = 14; for (let j = n; j >= 0; j--) { const t = j / n, g = Math.pow(Math.max(0, 1 - Math.pow(Math.sin(t * HP), 2.6)), 1 / 2.6); row(-.02 - c * Math.sin(t * HP), 0, i => Math.max(1e-4, r[i] * s0 * g), -1); } } }
    else { // pour spare, a little wider at its mouth
      const n = Math.max(6, Math.round(sH / 4));
      for (let j = n; j >= 0; j--) { const y = sH * j / n; row(-y - .02, 0, P.openFull ? i => r[i] * s0 * (1 + y * .06 / m0) + ridge(i) : i => or + y * .06 + ridge(i) + (nt ? lugs(A[i], nt, or, 1.2) : 0), -1); }
    }
    for (let j = 0; j < nB; j++) row(rows[j].h * H, rows[j].h, i => r[j * N + i], 0);
    const last = (nB - 1) * N;
    if (P.openT) top(H, 1, i => r[last + i], 1 - step / Math.max(4, mean(last)));
    else if (M.rm) { const tr = topRad(P); row(H + .02, 1, () => tr, 1); row(H + 2 / k, 1, () => tr - .4, 1); row(H + 2 / k + .02, 1, () => 1e-4, 1); }
    // Collapse only the tiny construction ring. The STL writer drops zero-length edges.
    if (!wall && R[R.length-1].r.every(v=>v<=.000101)) R[R.length-1].r.fill(0);
    // scale to print size, y from 0
    const y0 = R[0].y; for (const q of R) { q.y = (q.y - y0) * k; q.cx *= k; q.cz *= k; for (let i = 0; i < N; i++) q.r[i] *= k; }
    for (let j = 1; j < R.length; j++) if (R[j].y <= R[j - 1].y) R[j].y = R[j - 1].y + 1e-4;
    let back = null;
    if (wall) { // flat back: a height field over the wall plane. Pour collar outwards, keyhole marks 1.4 mm inwards
      const B = f.back, S = cl(P.spareH, 15, 40), hw = Math.max(M.W * k, 10), ca = Math.ceil(hw / (f.cell * k)), cm = 8, xs = [], zs = [];
      for (const q of R) {
        const y = q.y / k + y0, xl = q.cx - q.r[0], xr = q.cx + q.r[N - 1], xo = B.half(y) * k, xi = Math.max(0, xo - 1.5), c0 = B.x * k, x = [], z = [];
        const L = cl(c0 - xo, xl, xr), L2 = cl(c0 - xi, xl, xr), Q2 = cl(c0 + xi, xl, xr), Q = cl(c0 + xo, xl, xr);
        for (let i = 1; i <= ca; i++) x.push(mix(xr, Q, i / ca)); for (let i = 0; i <= cm; i++) x.push(mix(Q2, L2, i / cm)); for (let i = 0; i < ca; i++) x.push(mix(L, xl, i / ca));
        for (const v of x) { const X = v / k, e = B.open(X, y); let d = e < 0 ? -S * cl(-e * k / 1.5) : 0; if (e > 1 && q.z === 0) d = 1.4 * (1 - ss(-.7, .7, B.key(X, y))); z.push(Math.abs(d + S) < .02 ? -S : d); }
        xs.push(x); zs.push(z);
      }
      back = { S, xs, zs, n: xs[0].length };
    }
    return { R, N, A, wall, back, k, y0, height: R[R.length - 1].y };
  }

  // ---------- wall lamps: where the opening, the two keyholes and the metal plate go. Fired mm, z = 0 is the porcelain's flat back ----------
  const PL = { t: 2, gap: 3, neck: 6, head: 14, big: 8.5, drop: 12, slotL: 4, slotR: 5, box: 60, tabW: 44, bendR: 2 };
  function wallBack(f) {
    const { N, rows, r, H, P } = f, nB = f.nB, ys = rows.map(q => q.h * H), hwAt = y => { let a = 0, b = nB - 1; if (y <= 0 || y >= H) return [0, 0]; while (b - a > 1) { const m = a + b >> 1; ys[m] <= y ? a = m : b = m; } const t = (y - ys[a]) / (ys[b] - ys[a] || 1), c = f.cx(y / H); return [c - mix(r[a * N], r[b * N], t), c + mix(r[a * N + N - 1], r[b * N + N - 1], t)]; };
    const T = Array.from({ length: Math.floor(H / 2) + 1 }, (_, i) => hwAt(i * 2)), at = y => T[cl(Math.round(y / 2), 0, T.length - 1)], fl = P.flange, need = bulbNeed(P); let best = null;
    const cs = [0, 1, 2, 3, 4].map(i => { const q = at(H * (.3 + i * .1)); return (q[0] + q[1]) / 2; }), xc = cs.reduce((a, b) => a + b) / 5, half = y => { const q = at(y); return Math.min(xc - q[0], q[1] - xc); };
    for (let s = 110; s >= 40; s -= 10) {
      let yk = 0; for (let y = H - 12; y > H * .35; y -= 2) { let ok = true; for (let d = -15; d <= 25 && ok; d += 4) ok = half(y + d) >= s / 2 + 19; if (ok) { yk = y; break; } } if (!yk) continue;
      const y1 = yk - PL.big - 8; for (let y0 = fl; y0 < y1 - 30; y0 += 4) { let yb = y0; const b = (y1 - y0) / 2, m = (y0 + y1) / 2; if (b > 130) continue; let a = 110; for (let y = y0 + 1; y < y1; y += 2) { const e = Math.pow(1 - Math.pow(Math.abs(y - m) / b, 5), .2); a = Math.min(a, (half(y) - fl) / Math.max(.05, e)); } if (a < 14) continue; const good = Math.min(1, 2 * b / need.h) + Math.min(1, 2 * a / need.w), pw = Math.max(s + 24, 84) / 2 + 6; let hidn = 30; for (let y = y0 + 4; y <= yk + 26; y += 6) if (half(y) < pw) { hidn = 0; break; } const sc = good * 100 + hidn + Math.sqrt(a * b) * .2 + Math.min(s, 90) * .15; if (!best || sc > best.sc) best = { sc, s, yk, a, b, m, y0, y1 }; }
    }
    const none = !best; if (none) best = { s: 40, yk: H * .7, a: Math.max(8, M0(half, H) * .5), b: H * .2, m: H * .42, y0: H * .22, y1: H * .62 };
    const B = { x: xc, ...best, none, need, stud: best.yk + PL.drop + 1 };
    B.fits = !none && 2 * B.b >= need.h && 2 * B.a >= need.w;
    B.half = y => { const q = Math.abs(y - B.m) / B.b; return q >= 1 ? 0 : B.a * Math.pow(1 - Math.pow(q, 5), .2); };
    B.open = (x, y) => { const q = Math.pow(Math.pow(Math.abs(x - B.x) / B.a, 5) + Math.pow(Math.abs(y - B.m) / B.b, 5), .2); return (q - 1) * Math.min(B.a, B.b); };
    B.key = (x, y) => { let d = 99; for (const sg of [-1, 1]) { const dx = x - B.x - sg * B.s / 2, w = sg < 0 ? PL.slotL : PL.slotR, dy = y - B.yk; d = Math.min(d, Math.hypot(dx, dy) - PL.big, Math.hypot(dx, dy - cl(dy, 0, PL.drop)) - w); } return d; };
    // plate: rests on the wall behind the porcelain, one tab folded forward carries the holder
    const z = Math.max(P.bulb === 'mod' ? 0 : need.d / 2 + 8, P.bulb === 'mod' ? 0 : 34), tab = B.y0 + Math.max(4, Math.min(12, (2 * B.b - need.h) / 2)), top = B.stud + 13, w = Math.max(B.s + 24, 84), mid = P.bulb === 'mod' ? Math.min(B.m, B.y1 - 20) : (tab + 30 + B.yk - 18) / 2;
    const bot = P.bulb === 'mod' ? Math.max(B.y0 + 6, mid - 45) : tab, L = z + 16; B.plate = { w, bot, top, z, tabL: L, tab: P.bulb !== 'mod', cableY: P.bulb === 'mod' ? mid - 26 : mid, boxY: P.bulb === 'mod' ? mid - 26 : mid, modY: mid + 8, flat: L - 2 * (PL.bendR + PL.t) + Math.PI / 2 * (PL.bendR + .44 * PL.t) + PL.bendR + PL.t };
    let hid = true; for (let y = bot; y <= top; y += 4) if (half(y) < w / 2 + 6) hid = false; B.plate.hidden = hid;
    return B;
  }
  const M0 = (half, H) => half(H * .42);
  const bulbNeed = P => { const [, d, l] = BULBS[P.bulb] || BULBS.a60; return P.bulb === 'mod' ? { w: 78, h: 110, d, l } : { w: Math.max(d, 50) + 10, h: l + HOLD + 24, d, l }; }; // 12 mm of it is the lift to unhook

  // Two triangles per quadrilateral. Reserve the upper bound once instead
  // of growing millions of boxed indices alongside the finished STL bytes.
  function indicesFor(quads) {
    const data = new Uint32Array(quads * 6);
    let at = 0;
    return {
      push(a, b, c, d, e, f) {
        data[at++] = a; data[at++] = b; data[at++] = c;
        if (d !== undefined) { data[at++] = d; data[at++] = e; data[at++] = f; }
      },
      finish() {
        if (at > data.length) throw Error('Lamp index buffer exceeded');
        return data.subarray(0, at);
      }
    };
  }
  function meshOf(cols, rowsN, at) { // rows x cols grid to closed mesh; at(j,i) -> [x,y,z]
    const pos = new Float32Array(rowsN * cols * 3 + 6); let p = 0; for (let j = 0; j < rowsN; j++) for (let i = 0; i < cols; i++) { const v = at(j, i); pos[p++] = v[0]; pos[p++] = v[1]; pos[p++] = v[2]; }
    const I = indicesFor(rowsN * cols), cc = cols; for (let j = 0; j < rowsN - 1; j++) for (let i = 0; i < cc; i++) { const a = j * cols + i, b = j * cols + (i + 1) % cols, c = a + cols, d = b + cols; I.push(a, b, d, a, d, c); }
    return { pos, I, n: p / 3 };
  }
  function positive(f) {
    const g = printGrid(f), { R, N, A } = g, nR = R.length, C = g.wall ? N + g.back.n - 1 : N; // the back's last column is the front's first
    const at = (j, i) => { const q = R[j]; if (i < N) return [q.cx + q.r[i] * Math.sin(A[i]), q.y, q.cz + (g.wall ? q.r[i] * Math.max(0, i === 0 || i === N - 1 ? 0 : Math.cos(A[i])) : q.r[i] * Math.cos(A[i]))]; return [g.back.xs[j][i - N], q.y, g.back.zs[j][i - N]]; };
    const m = meshOf(C, nR, at), n = m.n, l = (nR - 1) * C;
    // The wall closure has a flat back. A fan centre on that edge makes
    // every triangle on the back half collinear after STL serialization.
    const center = row => [row.cx, row.y, row.cz + (g.wall ? row.r[N >> 1] * .25 : 0)];
    m.pos.set([...center(R[0]), ...center(R[nR - 1])], n * 3);
    for (let i = 0; i < C; i++) { const q = (i + 1) % C; m.I.push(n, q, i, n + 1, l + i, l + q); }
    return { positions: m.pos, indices: m.I.finish(), grid: g, cols: C };
  }

  // ---------- plaster mold parts, matching the print ----------
  // Use the exact positive grid. Export each part as it is completed so the
  // finer cavity never requires a second lamp or all raw blocks in memory.
  function molds(f, pos, emit) {
    let partIndex = 0;
    const send = part => emit ? emit(part, partIndex++) : out.push(part);
    const g = pos.grid, { R, N, A, wall } = g, out = [], pw = f.P.plaster; let X = 0, Z = 0, ext = 0; for (const q of R) for (let i = 0; i < N; i += 3) { X = Math.max(X, Math.abs(q.cx + q.r[i] * Math.sin(A[i]))); Z = Math.max(Z, Math.abs(q.cz + q.r[i] * Math.cos(A[i]))); ext = Math.max(ext, Math.hypot(q.cx + q.r[i] * Math.sin(A[i]), q.cz + q.r[i] * Math.cos(A[i]))); }
    ext += pw; X += pw + 6; Z += pw;
    const hit = (cx, cz, s, c) => { if (!wall) { const b = cx * s + cz * c, q = cx * cx + cz * cz - ext * ext; return -b + Math.sqrt(b * b - q); } const tx = Math.abs(s) < 1e-9 ? 1e9 : ((s > 0 ? X : -X) - cx) / s, tz = c < 1e-9 ? 1e9 : (Z - cz) / c; return Math.min(tx, tz); };
    f.sec.forEach(([a, b, d], n) => {
      const cols = []; for (let i = a; i <= b; i++) cols.push(['f', i % (wall ? 1e9 : N)]);
      const L = R.length, C = cols.length, extra = [], ytop = R[L - 1].y + pw, yb = wall ? R[0].y - pw : null, seq = []; if (wall) seq.push([0, yb], [0, R[0].y - 4]); for (let j = 0; j < L; j++) seq.push([j, null]); seq.push([L - 1, R[L - 1].y + 4], [L - 1, ytop]);
      const nR = seq.length, P2 = new Float32Array(nR * C * 6), I = indicesFor(2 * (nR * C - 1)); let p = 0;
      for (const [j, y] of seq) { const q = R[j], inn = [], ou = []; for (const c of cols) { { const s = Math.sin(A[c[1]]), co = Math.cos(A[c[1]]), r = y === null ? q.r[c[1]] : (wall ? 1e-4 : 0), t = hit(q.cx, q.cz, s, wall ? (Math.abs(co) < 1e-9 ? 0 : co) : co); inn.push([q.cx + r * s, !wall && y !== null && y < ytop ? q.y : (y ?? q.y), q.cz + r * (wall ? (Math.abs(co) < 1e-9 ? 0 : co) : co)]); ou.push([q.cx + t * s, y ?? q.y, q.cz + t * (wall ? (Math.abs(co) < 1e-9 ? 0 : co) : co)]); } } for (const v of inn) { P2[p++] = v[0]; P2[p++] = v[1]; P2[p++] = v[2]; } for (const v of ou) { P2[p++] = v[0]; P2[p++] = v[1]; P2[p++] = v[2]; } }
      const w = 2 * C, id = (j, i, o) => j * w + (o ? C : 0) + i;
      for (let j = 0; j < nR - 1; j++) { for (let i = 0; i < C - 1; i++) { I.push(id(j, i, 0), id(j + 1, i + 1, 0), id(j, i + 1, 0), id(j, i, 0), id(j + 1, i, 0), id(j + 1, i + 1, 0)); I.push(id(j, i, 1), id(j, i + 1, 1), id(j + 1, i + 1, 1), id(j, i, 1), id(j + 1, i + 1, 1), id(j + 1, i, 1)); } I.push(id(j, 0, 0), id(j, 0, 1), id(j + 1, 0, 1), id(j, 0, 0), id(j + 1, 0, 1), id(j + 1, 0, 0)); I.push(id(j, C - 1, 0), id(j + 1, C - 1, 1), id(j, C - 1, 1), id(j, C - 1, 0), id(j + 1, C - 1, 0), id(j + 1, C - 1, 1)); }
      const T = nR - 1; for (let i = 0; i < C - 1; i++) { I.push(id(0, i, 0), id(0, i + 1, 0), id(0, i + 1, 1), id(0, i, 0), id(0, i + 1, 1), id(0, i, 1)); I.push(id(T, i, 0), id(T, i + 1, 1), id(T, i + 1, 0), id(T, i, 0), id(T, i, 1), id(T, i + 1, 1)); }
      send({ name: 'part ' + (n + 1), dir: [Math.sin(d), 0, Math.cos(d)], positions: P2, indices: I.finish() });
    });
    if (wall) { // flat slab behind the lamp, with the pouring hole through it
      const B = g.back, C = B.n + 3, L = R.length, S = B.S, seq = [[-1, R[0].y - pw], [-1, R[0].y - 4]]; for (let j = 0; j < L; j++) seq.push([j, R[j].y]); seq.push([-2, R[L - 1].y + 4], [-2, R[L - 1].y + pw]);
      const nR = seq.length, P2 = new Float32Array(nR * C * 6), I = indicesFor(2 * (nR * C - 1)), id = new Int32Array(nR * C * 2); let n = 0;
      seq.forEach(([j, y], t) => { const q = R[j === -1 ? 0 : j === -2 ? L - 1 : j], x = j < 0 ? null : B.xs[j], xr = j < 0 ? q.cx : q.cx + q.r[N - 1]; for (let i = 0; i < C; i++) { const X1 = i === 0 ? X : i === C - 1 ? -X : i === 1 ? xr : x ? x[i - 2] : q.cx, Z1 = i < 2 || i === C - 1 || !x ? 0 : B.zs[j][i - 2]; P2[3*n] = X1; P2[3*n+1] = y; P2[3*n+2] = -S; id[(t * C + i) * 2] = n++; if (Z1 === -S) id[(t * C + i) * 2 + 1] = id[(t * C + i) * 2]; else { P2[3*n] = X1; P2[3*n+1] = y; P2[3*n+2] = Z1; id[(t * C + i) * 2 + 1] = n++; } } });
      const v = (t, i, o) => id[(t * C + i) * 2 + o], T = (a, b, c) => { if (a !== b && b !== c && a !== c) I.push(a, b, c); };
      for (let t = 0; t < nR - 1; t++) { for (let i = 0; i < C - 1; i++) { const q = [[t, i], [t, i + 1], [t + 1, i + 1], [t + 1, i]]; for (const [a, b, c] of [[0, 1, 2], [0, 2, 3]]) { const o = [q[a], q[b], q[c]].map(z => v(z[0], z[1], 0)), e = [q[a], q[b], q[c]].map(z => v(z[0], z[1], 1)); if (o[0] === e[0] && o[1] === e[1] && o[2] === e[2]) continue; T(o[0], o[1], o[2]); T(e[0], e[2], e[1]); } } T(v(t, 0, 0), v(t + 1, 0, 0), v(t + 1, 0, 1)); T(v(t, 0, 0), v(t + 1, 0, 1), v(t, 0, 1)); const c = C - 1; T(v(t, c, 0), v(t + 1, c, 1), v(t + 1, c, 0)); T(v(t, c, 0), v(t, c, 1), v(t + 1, c, 1)); }
      for (const t of [0, nR - 1]) for (let i = 0; i < C - 1; i++) { const a = v(t, i, 0), b = v(t, i + 1, 0), c = v(t, i + 1, 1), d = v(t, i, 1); if (t) { T(a, b, c); T(a, c, d); } else { T(a, c, b); T(a, d, c); } }
      send({ name: 'back slab', dir: [0, 0, -1], positions: P2.subarray(0, 3*n), indices: I.finish() });
    }
    return out;
  }

  // ---------- strict check on the finished print mesh: does every triangle face its mold part's pull? ----------
  function check(f, m) {
    const g = m.grid, { N, wall } = g, p = m.positions, I = m.indices, C = m.cols, part = new Int8Array(C).fill(-1);
    f.sec.forEach(([a, b], n) => { for (let i = a; i < b; i++) part[wall ? i : i % N] = n; });
    let bad = 0, area = 0, worst = 0; const nGrid = (g.R.length - 1) * C * 6;
    for (let t = 0; t < nGrid; t += 3) { const col = Math.floor(t / 6) % C, d = part[col] < 0 ? Math.PI : f.sec[part[col]][2], a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2], X = uy * vz - uz * vy, Y = uz * vx - ux * vz, Z = ux * vy - uy * vx, A2 = Math.hypot(X, Y, Z); area += A2; const q = X * Math.sin(d) + Z * Math.cos(d); if (q < -A2 * .004 && q < -2e-3) { bad += A2; worst = Math.min(worst, q / A2); } }
    return { badPct: 100 * bad / area, worst: -Math.asin(cl(worst, -1, 1)) / RAD };
  }

  // ---------- does the bulb fit ----------
  function bulbAt(P, B) { const [name, d, l] = BULBS[P.bulb] || BULBS.a60, H = P.height, mod = P.bulb === 'mod', hold = mod ? 0 : HOLD;
    if (P.kind === 'hang') { const y = H - hold - 4; return { name, d, l, hold, mod, top: y, dir: -1, x: 0, z: 0, c: [0, mod ? y - l - 12 : y - l + d / 2, 0] }; }
    if (P.kind === 'wall') { const y0 = mod ? B.plate.modY : B.plate.bot + PL.t + hold; return { name, d, l, hold, mod, top: y0, dir: 1, x: B.x, z: mod ? 14 : B.plate.z - PL.gap, c: mod ? [B.x, y0, 26] : [B.x, y0 + l - d / 2, B.plate.z - PL.gap] }; }
    const up = P.base && P.kind === 'table' ? (twisted(P) ? 14 + P.wall : 0) - (P.bHold === 'sunk' && !mod ? 34 : 0) : 8; return { name, d, l, hold, mod, top: hold + up, dir: 1, x: 0, z: 0, c: [0, mod ? up + l + 14 : hold + up + l - d / 2, 0] }; }
  function fit(f, stand, shell) {
    return LUC.powerFit(f,stand,shell,bulbAt(f.P,f.back));
  }

  function stl(m, name) { const p = m.positions, K = new Uint32Array(m.indices.length); let used = 0; { const I0 = m.indices, eq = (a, b) => p[a * 3] === p[b * 3] && p[a * 3 + 1] === p[b * 3 + 1] && p[a * 3 + 2] === p[b * 3 + 2]; for (let t = 0; t < I0.length; t += 3) if (!eq(I0[t], I0[t + 1]) && !eq(I0[t + 1], I0[t + 2]) && !eq(I0[t], I0[t + 2])) { K[used++] = I0[t]; K[used++] = I0[t + 1]; K[used++] = I0[t + 2]; } } const I = K.subarray(0, used), n = I.length / 3, B = new ArrayBuffer(84 + n * 50), D = new DataView(B), u = new Uint8Array(B); for (let i = 0; i < Math.min(79, name.length); i++) u[i] = name.charCodeAt(i) & 127; D.setUint32(80, n, true); let o = 84;
    for (let t = 0; t < I.length; t += 3) { const v = [0, 1, 2].map(q => { const a = I[t + q] * 3; return [p[a], -p[a + 2], p[a + 1]]; }), a = v[1].map((x, i) => x - v[0][i]), b = v[2].map((x, i) => x - v[0][i]), q = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], l = Math.hypot(...q) || 1; for (const x of q) { D.setFloat32(o, x / l, true); o += 4; } for (const w of v) for (const x of w) { D.setFloat32(o, x, true); o += 4; } o += 2; } return u; }

  return { twisted, notches, lugs, TURN, plan, sectors, carve, skinOf: (P, F) => SKINF ? SKINF(P, F) : null, setBody: f => { BODYF = f; }, setSkin: f => { SKINF = f; }, fieldSetup, PL, HOLD, DEF, BULBS, CABLE, SECT, SKINS, OPEN, PICS, PN, SPOTS, build, shade, positive, molds, check, fit, stl, macro, noise, rng, curve, cl, mix, ss };
})();

// The porcelain body under a table lamp. It carries the socket, and the shade stands on it.
// Joint 'twist': the shade's opening has notches. It goes down over the lugs of a low collar and turns by 45 degrees, like a jar lid.
//   The shade's outside and the body's edge line up when it is locked. Collar and lugs are made by the side parts of the mold.
// Joint 'seat': the shade's foot rests in a shallow seat, made by the cap of the mold.
// Side parts pull out sideways, one cap pulls straight up. Poured from the open foot. Fired mm, y = 0 is the ground.
LUC.STAND = { base: false, bH: 110, bOver: 0, bFoot: 1, bBelly: 0, bSec: 'same', bTwist: 0, bStyle: 'one', bShoulder: 0, bWaist: 0, bHeel: 0, bLine: 0, bJoint: 'twist', bGap: 1, bWall: 5, bHold: 'nipple', bT: 'smooth', bGapS: 14, bMm: 2 };
LUC.HOLDS = { nipple: ['Socket on top, 11 mm hole', 11], sunk: ['Socket sunk in, 42 mm hole', 42] };
// Seat profile from the floor to the outer lip, fired height and radial offset in mm.
// The opening gets wider all the way up, so a foot that clears the seat can drop in.
LUC.seatLip = dep => [[0,-.9],[.2,-.3],[.8,0],[dep-1.1,.16],[dep-.35,.4],[dep,1]];
// Clip the actual shade triangles at every change of slope of the seat and foot.
// All points are relative to the centre of the trim opening, even on a swaying shade.
LUC.seatSections = function(f, dep, visit) {
  const {N,A,H,rows,r,cx,cz} = f, lip = LUC.seatLip(dep);
  const ys = lip.map(q=>q[0]);
  for (let j=1; j<f.nB && rows[j].h*H<dep; j++) ys.push(rows[j].h*H);
  const sx = Float64Array.from(A, Math.sin), sz = Float64Array.from(A, Math.cos);
  const x0=cx(0), z0=cz(0);
  let j=0, l=0;
  for (const y of ys.sort((a,b)=>a-b)) {
    while (j+2<f.nB && rows[j+1].h*H<y) j++;
    while (l+2<lip.length && lip[l+1][0]<y) l++;
    const h=rows[j].h, h1=rows[j+1].h, u=LUC.cl((y-h*H)/((h1-h)*H));
    const s=(y-lip[l][0])/(lip[l+1][0]-lip[l][0]), d=LUC.mix(lip[l][1],lip[l+1][1],s);
    const dx=LUC.mix(cx(h),cx(h1),u)-x0, dz=LUC.mix(cz(h),cz(h1),u)-z0;
    for (let i=0; i<N; i++) {
      const a=(1-u)*r[j*N+i], b=u*r[(j+1)*N+i], k=(i+1)%N;
      visit((a+b)*sx[i]+dx,(a+b)*sz[i]+dz,d);
      if (u>1e-8 && u<1-1e-8) {
        const c=u*r[(j+1)*N+k];
        visit(a*sx[i]+c*sx[k]+dx,a*sz[i]+c*sz[k]+dz,d);
      }
    }
  }
};
// Conservative radial envelope. Each vertex must clear the chord joining the
// two adjacent seat columns. The small chord allowance vanishes at grid points.
LUC.seatOutline = function(f, dep) {
  const {N}=f, step=Math.PI*2/N, S=new Float64Array(N), sn=Math.sin(step);
  LUC.seatSections(f,dep,(x,z,d)=>{
    const t=Math.atan2(x,z)/step, n=Math.floor(t), i=(n+N)%N, k=(i+1)%N, u=t-n;
    const r=(Math.hypot(x,z)+f.P.bGap)*(Math.sin(u*step)+Math.sin((1-u)*step))/sn-d;
    if (u<1-1e-7) S[i]=Math.max(S[i],r);
    if (u>1e-7) S[k]=Math.max(S[k],r);
  });
  return S;
};
LUC.stand = function (f, q = {}) {
  const L = LUC, P = { ...L.STAND, ...f.P }, { ss, mix } = L, TAU = Math.PI * 2, k = f.k, cell = f.cell, N = f.N, A = f.A, seat = P.bJoint === 'seat', dep = 6, rim = P.bWall * 1.2, H = P.bH;
  const ys = f.rows.map(e => e.h * f.H), cx0 = f.cx(0), cz0 = f.cz(0), E = new Float64Array(N), top = seat ? dep : 1.5; // outline of the shade's foot, seen from the middle of its opening
  for (let j = 0; j < f.nB && (j === 0 || ys[j] <= top); j++) { const dx = f.cx(f.rows[j].h) - cx0, dz = f.cz(f.rows[j].h) - cz0; for (let i = 0; i < N; i++) E[i] = Math.max(E[i], f.r[j * N + i] + dx * Math.sin(A[i]) + dz * Math.cos(A[i])); }
  const thru = f.M.one && P.bT === 'same', E0 = thru ? Float64Array.from(E, (_, i) => f.base[i]) : E; // where the relief runs through, the body starts from the outline without it
  const off = (d, E = E0) => { const o = new Float64Array(N), w = TAU / N; for (let i = 0; i < N; i++) { const s = (E[(i + 1) % N] - E[(i + N - 1) % N]) / (2 * w * E[i]); o[i] = E[i] + d * Math.sqrt(1 + Math.min(4, s * s)); } return o; };
  const S = seat ? L.seatOutline(f,dep) : off(P.bGap, E), sect = P.bSec !== 'same' && L.SECT[P.bSec] ? L.SECT[P.bSec][1] : null; let most = 0; for (const v of E) most = Math.max(most, v);
  // An independent pattern follows the dimensions of the base.
  const bodyWidth = 2 * (E0.reduce((a, x) => a + x, 0) / N + P.bOver) * ((1 + P.bFoot) / 2 + .64 * P.bBelly);
  let same = P.bT === 'same', F = null, ext = null; if (P.bT !== 'smooth') { const Q = same ? P : { ...P, width: bodyWidth, height: H, t1: P.bT, gap1: P.bGapS, mm1: P.bMm, tw1: 0, lo1: 0, hi1: 1, t2: 'smooth', pic: 'none', op: 'none', join: 0 }; F = same ? f.F : L.fieldSetup(Q); ext = L.skinOf(Q, F); }
  // relief that runs on through the joint starts as strong as the shade's relief ends there
  let keepR = 1; if (same && (F.L1 || F.L2)) { let j = 0; while (j < f.nB - 1 && ys[j] < 5) j++; let a = 0, b = 0, sa = 0, sb = 0; for (let i = 0; i < N; i++) { const o = j * N + i, x = f.r[o] - f.base[o], q = (F.L1 ? F.L1(A[i], f.rows[j].h, f.rows[j].v) : 0) + (F.L2 ? F.L2(A[i], f.rows[j].h, f.rows[j].v) : 0); a += x; b += q; sa += x * x; sb += q * q; } const va = sa / N - (a / N) ** 2, vb = sb / N - (b / N) ** 2; keepR = vb > 1e-4 ? L.cl(Math.sqrt(Math.max(0, va) / vb), .15, 1) : 1; }
  const skin = (i, y, r) => { if (!F) return 0; const th = A[i], v = same ? y - H : y; let e = 0; const hh = same ? v / f.H : y / H; if (F.L1) e += F.L1(th, hh, v, !same); if (F.L2) e += F.L2(th, hh, v, !same); if (ext) e += ext(cx0 + r * Math.sin(th), v, cz0 + r * Math.cos(th), Math.sin(th), 0, Math.cos(th)); return e * (same ? (thru ? 1 : ss(0, 5, H - y)) * mix(keepR, 1, ss(0, .6, 1 - y / H)) : ss(3, 14, H - y)) * ss(1, 8, y); };
  // with the shade's own outline, the body leaves the joint in the direction in which the shade arrives, so the two read as one form
  const at0 = y => { let j = 0; while (j < f.nB - 1 && ys[j] < y) j++; let m = 0; for (let i = 0; i < N; i++) m += f.r[j * N + i] / N; return [ys[j], m]; }, [ya, ra] = at0(4), [yb, rb] = at0(18), run = sect ? 0 : L.cl((rb - ra) / Math.max(1, yb - ya), -.9, 1.1), meanE = E0.reduce((t, v) => t + v, 0) / N, reach = Math.min(H * .36, .46 * meanE / Math.max(.05, Math.abs(run))), flow = y => run * (H - y) * Math.exp(-(H - y) / reach); // never narrows the waist by more than a sixth
  // own outline: a cross-section drawn around the shade's foot, or that foot itself
  let fitS = 0; if (sect) for (let i = 0; i < N; i++) fitS = Math.max(fitS, E[i] / sect(A[i])); const own = (i, d, u) => fitS * sect(A[i] - P.bTwist * Math.PI / 180 * u) + d, turn = (P.bTwist - (P.line ? P.twist * H / f.H : 0)) * Math.PI / 180; // the shade's twist goes on in the body
  const spun = (O, i, u) => { if (!turn) return O[i]; const x = ((i - turn * u * N / TAU) % N + N) % N, a = Math.floor(x); return mix(O[a % N], O[(a + 1) % N], x - a); }, gapL = seat ? 0 : P.bLine;
  // Offset the profile in fired millimetres, with fixed ends and continuous slopes.
  const knots = [0, P.bShoulder, P.bWaist, P.bHeel, 0];
  const shapeOffset = u => {
    const x = L.cl(u, 0, 1) * 4, i = Math.min(3, Math.floor(x)), t = x - i;
    const a = knots[i], b = knots[i+1], h = t*t*(3-2*t);
    const left = i ? (b-knots[i-1])*.5 : 0, right = i < 3 ? (knots[i+2]-a)*.5 : 0;
    return mix(a,b,h) + t*(1-t)*(left*(1-t)-right*t);
  };
  const hs = Math.max(8, Math.ceil(H / cell)), cabY = 13, y1 = H - 1.1, c = P.openD / 2 - P.bGap, g0 = P.wall + 1.5, hc = g0 + 6.5, at = seat ? [] : L.notches(f.sec).map(a => a - L.TURN), J = at.length ? Float64Array.from(A, a => L.lugs(a, at, P.openD / 2, 0)) : null;
  let lift = 0, sec, pl, r, rows, soft = 0;
  for (let t = 0; t < 4; t++) {
    const O = off((seat ? P.bGap + rim : 0) + lift + P.bOver), d0 = (seat ? P.bGap + rim : 0) + lift + P.bOver, G = [], add = (y, fn) => { G.push([y, fn]); };
    const outer = (i, y) => { const u = 1 - y / H, s = mix(1, P.bFoot, u * u * (3 - 2 * u)) + P.bBelly * Math.sin(Math.PI * (P.line ? Math.pow(u, 1.5) : u)); let b = Math.max(30, (sect ? own(i, d0, u) : spun(O, i, u)) * s - flow(y) + shapeOffset(u)), v = b + skin(i, y, b) - (gapL ? gapL * (1 - ss(4.6, 5.4, H - y)) : 0); if (q.print) { const d = Math.hypot((A[i] - Math.PI) * b, y - cabY) - 5; if (d < 1) v -= 1.4 / k * (1 - ss(-.7, .7, d)); } return v; };
    for (let j = 0; j <= hs; j++) { const y = y1 * j / hs; add(y, i => outer(i, y)); }
    if (!seat) { const e = i => outer(i, y1); add(H - .35, i => e(i) - .35); add(H, i => e(i) - 1.1); add(H + .02, () => c + Math.min(.25,.4*P.bGap)); add(H + .3, () => c + Math.min(.1,.15*P.bGap)); add(H + .9, () => c); for (let j = 1; j <= 3; j++) add(H + .9 + (g0 - .92) * j / 3, () => c); add(H + g0, i => c + J[i]); add(H + g0 + 1.6, i => c + J[i]); add(H + g0 + 4, i => c + J[i]); add(H + g0 + 5, i => c + J[i] * .8 - .05); add(H + hc - .4, i => c + J[i] * .62 - .3); }
    rows = G.map(e => e[0]); const nR = G.length, raw = new Float64Array(N * nR); for (let j = 0; j < nR; j++) for (let i = 0; i < N; i++) raw[j * N + i] = G[j][1](i);
    // fewest side parts that leave the shape and the lugs as they are
    const st = Math.max(1, Math.round(N / 240)), n2 = Math.floor(N / st), use = []; for (let j = 0; j < nR; j += j < hs ? Math.max(1, Math.round(hs / 40)) : 1) use.push(j); const A2 = Array.from({ length: n2 }, (_, i) => A[i * st]), Z = new Float64Array(n2 * use.length); use.forEach((j, a) => { for (let i = 0; i < n2; i++) Z[a * n2 + i] = raw[j * N + i * st]; });
    let best = null; for (let n = 2; n <= Math.max(3, P.partsMax); n++) { for (let o = 0; o < 16; o++) { const rot = o / 16 * TAU / n, T = Z.slice(), m = L.carve(T, n2, use.length, A2, L.sectors(A2, n, rot, false), false, P.draft), sc = m + n * .25; if (!best || sc < best.sc) best = { n, rot, m, sc }; } if (best.m < .3) break; }
    pl = best; sec = L.sectors(A, pl.n, pl.rot, false); r = raw.slice(); soft = L.carve(r, N, nR, A, sec, false, P.draft); if (!seat) break;
    let worst = 1e9; const l = (nR - 1) * N; for (let i = 0; i < N; i++) worst = Math.min(worst, r[l + i] - S[i]); if (worst >= rim * .72) break; lift += rim * .8 - worst; // the rim keeps its strength where the outline was softened
  }
  // the top: a list of rings that the cap can be pulled up from
  const T = [], last = (rows.length - 1) * N, ring = (y, fn) => { const a = new Float64Array(N); for (let i = 0; i < N; i++) a[i] = Math.max(1e-4, fn(i)); T.push({ y, r: a }); }, edge = i => r[last + i], hr = L.HOLDS[P.bHold][1] / 2, mk = q.print ? 1.4 / k : 0, deck = seat ? H - dep : H, dy = seat ? deck : H + hc;
  if (seat) { ring(H - .35, i => edge(i) - .35); ring(H, i => edge(i) - 1.1); const w = i => Math.min(S[i], edge(i) - 2.4); for (const [y,d] of L.seatLip(dep).reverse()) ring(deck+y, i => w(i)+d); }
  else ring(dy, i => edge(i) - .6);
  const i0 = T[T.length - 1].r; for (let s = 1; s < 6; s++) ring(dy, i => mix(i0[i], hr + .8, s / 6)); ring(dy, () => hr + .5); ring(dy - mk, () => hr - .5); ring(dy - mk, () => hr * .5); // standMesh and standMolds close with a shared centre fan
  return { P, N, A, r, rows, T, sec, seams: pl, soft, H, k, deck, deckY: dy, dep, seat, S, E, at, c, g0, hc, cx: cx0, cz: cz0, cell, hr, cabY, wall: P.bWall, total: deck + f.H };
};
// the joint of the finished pieces, measured. seat: air all around. twist: air while the shade goes down over the lugs, and mm of edge held once it is turned
LUC.standFit = function(f,b) {
  const {N,A,P}=f, o=P.openD/2, step=2*Math.PI/N, sn=Math.sin(step);
  // Radius on a polygon edge rather than a circle fitted through the vertices.
  const radius=(a,b,u)=>a*b*sn/(b*Math.sin((1-u)*step)+a*Math.sin(u*step));
  const lip=b.T[b.seat?1+LUC.seatLip(b.dep).length:0].r;
  let holderLand=Infinity;
  for(let i=0;i<N;i++) holderLand=Math.min(holderLand,lip[i]-b.hr-.8);
  if (b.seat) {
    let min=Infinity;
    LUC.seatSections(f,b.dep,(x,z,d)=>{
      const t=Math.atan2(x,z)/step, n=Math.floor(t), i=(n+N)%N, k=(i+1)%N;
      const size=radius(lip[i]+.9+d,lip[k]+.9+d,t-n);
      min=Math.min(min,size-Math.hypot(x,z));
    });
    return {min,holderLand,ok:min>=P.bGap*.5 && holderLand>0};
  }
  // Evaluate the finished trim after removing the temporary parting marks.
  // The collar is polygonal. A 45 degree turn can fall halfway between columns.
  const nt=LUC.notches(f.sec), cut=Float64Array.from(A,a=>o+LUC.lugs(a,nt,o,1.2));
  const lug=new Float64Array(N), heldEach=nt.map(()=>0);
  let neck=-Infinity, entry=Infinity, rim=Infinity;
  b.rows.forEach((y,j)=>{
    if (y<=b.H) return;
    for (let i=0;i<N;i++) {
      if (y<b.H+b.g0-1e-7) neck=Math.max(neck,b.r[j*N+i]);
      else lug[i]=Math.max(lug[i],b.r[j*N+i]);
    }
  });
  neck=o*Math.cos(step/2)-neck;
  const rot=LUC.TURN/step, shift=Math.floor(rot), u=rot-shift;
  for (let i=0; i<N; i++) {
    const k=(i+shift)%N, q=(k+1)%N;
    entry=Math.min(entry,radius(cut[k],cut[q],u)-lug[i]);
    if (u>1e-8 && u<1-1e-8) entry=Math.min(entry,cut[q]-radius(lug[i],lug[(i+1)%N],1-u));
    rim=Math.min(rim,f.r[i]-cut[i]);
    if (lug[i]-cut[i]>1.5) {
      let best=Infinity, which=0;
      for (let j=0;j<nt.length;j++) {
        const d=1-Math.cos(A[i]+LUC.TURN-nt[j]);
        if (d<best) { best=d; which=j; }
      }
      heldEach[which]+=o*step;
    }
  }
  const axial=b.g0-.02-P.wall, min=Math.min(neck,entry);
  const retained=heldEach.length>0 && heldEach.every(len=>len>0);
  const held=retained ? heldEach.reduce((sum,x)=>sum+x,0) : 0;
  return {min,entry,neck,axial,rim,holderLand,held,heldEach,lugs:nt.length,
    ok:min>=P.bGap*.5 && retained && axial>0 && rim>0 && holderLand>0 && !P.openFull};
};
// rings of the whole body from the foot (with the pour spare when printing) to the middle of the deck
LUC.standRings = function (b, print) {
  const { N, P } = b, R = [], k = print ? b.k : 1, sp = print ? P.spareH / b.k : 0; let m = 0; for (let i = 0; i < N; i++) m += b.r[i] / N; const s0 = 1 - 1.2 / b.k / m, seam = b.sec.map(s => s[0] % N);
  const ridge = i => { let v = 0; if (P.marks) for (const s of seam) { let d = Math.abs(i - s); d = Math.min(d, N - d) * Math.PI * 2 / N * m; v = Math.max(v, 1.6 / b.k * (1 - LUC.ss(0, 1.8 / b.k, d))); } return v; };
  if (print) for (let j = 8; j >= 0; j--) { const y = sp * j / 8, a = new Float64Array(N); for (let i = 0; i < N; i++) a[i] = b.r[i] * s0 * (1 + y * .06 / m) + ridge(i); R.push({ y: -y - .02, r: a }); }
  b.rows.forEach((y, j) => R.push({ y, r: b.r.slice(j * N, j * N + N) })); const cut = R.length; for (const t of b.T) R.push({ y: t.y, r: t.r });
  return { cut, R: R.map(t => ({ y: (t.y + sp + (print ? .02 : 0)) * k, r: Float64Array.from(t.r, v => v * k) })), N, A: b.A };
};
LUC.standMesh = function (b, print) {
  const g = LUC.standRings(b, print), { R, N, A } = g, n = R.length, V = new Float32Array((n * N + 2) * 3), I = []; let p = 0;
  for (const q of R) for (let i = 0; i < N; i++) { V[p++] = q.r[i] * Math.sin(A[i]); V[p++] = q.y; V[p++] = q.r[i] * Math.cos(A[i]); } V[p + 1] = R[0].y; V[p + 4] = R[n - 1].y;
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < N; i++) { const a = j * N + i, e = j * N + (i + 1) % N; I.push(a, e, e + N, a, e + N, a + N); } const c = n * N, l = (n - 1) * N; for (let i = 0; i < N; i++) { const e = (i + 1) % N; I.push(c, e, i, c + 1, l + i, l + e); }
  return { positions: V, indices: new Uint32Array(I), g };
};
// strict: every triangle of the print faces the pull of its mold part
LUC.standCheck = function (b, m) {
  const { R, N, cut } = m.g, p = m.positions, I = m.indices, own = new Int8Array(N); b.sec.forEach(([a, e], n) => { for (let i = a; i < e; i++) own[i % N] = n; }); let bad = 0, area = 0;
  for (let t = 0; t < (R.length - 1) * N * 6; t += 3) { const c = Math.floor(t / 6), j = Math.floor(c / N), d = b.sec[own[c % N]][2], v = j >= cut - 1 ? [0, 1, 0] : [Math.sin(d), 0, Math.cos(d)], a = I[t] * 3, e = I[t + 1] * 3, g = I[t + 2] * 3, ux = p[e] - p[a], uy = p[e + 1] - p[a + 1], uz = p[e + 2] - p[a + 2], wx = p[g] - p[a], wy = p[g + 1] - p[a + 1], wz = p[g + 2] - p[a + 2], X = uy * wz - uz * wy, Y = uz * wx - ux * wz, Z = ux * wy - uy * wx, S = Math.hypot(X, Y, Z), s = X * v[0] + Y * v[1] + Z * v[2]; area += S; if (s < -S * .004 && s < -2e-3) bad += S; }
  return { badPct: 100 * bad / area };
};
// plaster: side parts up to the edge of the body, one cap on top of them
LUC.standMolds = function (b, m) {
  const { R, N, A, cut } = m.g, pw = b.P.plaster, out = []; let X = 0; for (const q of R) for (const v of q.r) X = Math.max(X, v); X += pw; const side = R.slice(0, cut), ye = side[cut - 1].y, yt = Math.max(...R.map(q => q.y)) + pw;
  b.sec.forEach(([a, e, d], n) => { const C = e - a + 1, V = [], I = [], w = 2 * C; for (const q of side) for (const o of [0, 1]) for (let i = a; i <= e; i++) { const t = A[i % N], r = o ? X : q.r[i % N]; V.push(r * Math.sin(t), q.y, r * Math.cos(t)); } const id = (j, i, o) => j * w + o * C + i;
    for (let j = 0; j < cut - 1; j++) { for (let i = 0; i < C - 1; i++) I.push(id(j, i, 0), id(j + 1, i + 1, 0), id(j, i + 1, 0), id(j, i, 0), id(j + 1, i, 0), id(j + 1, i + 1, 0), id(j, i, 1), id(j, i + 1, 1), id(j + 1, i + 1, 1), id(j, i, 1), id(j + 1, i + 1, 1), id(j + 1, i, 1)); I.push(id(j, 0, 0), id(j, 0, 1), id(j + 1, 0, 1), id(j, 0, 0), id(j + 1, 0, 1), id(j + 1, 0, 0), id(j, C - 1, 0), id(j + 1, C - 1, 1), id(j, C - 1, 1), id(j, C - 1, 0), id(j + 1, C - 1, 0), id(j + 1, C - 1, 1)); }
    const T = cut - 1; for (let i = 0; i < C - 1; i++) I.push(id(0, i, 0), id(0, i + 1, 0), id(0, i + 1, 1), id(0, i, 0), id(0, i + 1, 1), id(0, i, 1), id(T, i, 0), id(T, i + 1, 1), id(T, i + 1, 0), id(T, i, 0), id(T, i, 1), id(T, i + 1, 1));
    out.push({ name: 'body side ' + (n + 1), dir: [Math.sin(d), 0, Math.cos(d)], positions: new Float32Array(V), indices: new Uint32Array(I) }); });
  const G = [{ y: ye, r: null }, ...R.slice(cut - 1)], V = [], I = [], n = G.length; for (const q of G) for (let i = 0; i < N; i++) { const r = q.r ? q.r[i] : X; V.push(r * Math.sin(A[i]), q.y, r * Math.cos(A[i])); } for (let i = 0; i < N; i++) V.push(X * Math.sin(A[i]), yt, X * Math.cos(A[i])); const c0 = V.length / 3; V.push(0, G[n - 1].y, 0, 0, yt, 0);
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < N; i++) { const a = j * N + i, e = j * N + (i + 1) % N; I.push(a, e + N, e, a, a + N, e + N); } const l = (n - 1) * N, u = n * N; for (let i = 0; i < N; i++) { const e = (i + 1) % N; I.push(c0, l + e, l + i, i, e, u + e, i, u + e, u + i, c0 + 1, u + i, u + e); }
  out.push({ name: 'body cap', dir: [0, 1, 0], positions: new Float32Array(V), indices: new Uint32Array(I) }); return out;
};

LUC.standArea = b => { const m = LUC.standMesh(b, 0), p = m.positions, I = m.indices; let A = 0; for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, e = I[t + 1] * 3, c = I[t + 2] * 3; if (p[a + 1] < .01 && p[e + 1] < .01 && p[c + 1] < .01) continue; const ux = p[e] - p[a], uy = p[e + 1] - p[a + 1], uz = p[e + 2] - p[a + 2], x = p[c] - p[a], y = p[c + 1] - p[a + 1], z = p[c + 2] - p[a + 2]; A += Math.hypot(uy * z - uz * y, uz * x - ux * z, ux * y - uy * x) / 2; } return A; };
// The bridge between Formcast (sculptures) and Lucerna (lamps).
//   sculpture -> lamp: the outer skin of any Formcast body, read slice by slice, becomes the body of a lamp shade
//   lamp -> sculpture: a lamp's outline becomes one more body for Formcast's free forms (family 'lamp')
// Formcast: z up, the viewer at -y. Lucerna: y up, the viewer at +z, angle 0 = front.
const BRIDGE = (() => {
  const TAU = Math.PI * 2, HP = Math.PI / 2, cl = (x, a, b) => x < a ? a : x > b ? b : x, NT = 240, NH = 132;
  const tOf = h => Math.asin(cl(h, 0, 1)) / HP * (NH - 1), hOf = j => Math.sin(j / (NH - 1) * HP); // rows lie closer near the top, so round tops stay round
  const cub = (a, b, c, d, f) => b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
  const row1 = A => h => { const t = tOf(h), j = Math.min(NH - 2, t | 0), f = t - j, g = i => A[cl(i, 0, NH - 1)]; return cub(j ? g(j - 1) : g(0), g(j), g(j + 1), j + 2 < NH ? g(j + 2) : -g(NH - 2), f); };
  const FREE = ['fam', 'fN', 'fThick', 'fSpread', 'fBlend', 'fVar', 'wander', 'fTwist', 'fTaper', 'lean', 'leanDir', 'seed'];

  // ---------- sculpture to lamp ----------
  const cache = new Map();
  function table(P) {
    const wall = P.kind === 'wall', key = JSON.stringify([wall, P.body]); if (cache.has(key)) return cache.get(key);
    const b = P.body, q = FS.full({ ...b.p, holes: 0, touches: [], opening: 24, shrink: 18, rel: 0, eng: 2, t1: 'none', t2: 'none', grainMm: 0 }), H = q.height, W = q.width / 2, F = FS.freeField(q), f = F.mid || F.fine, turn = (b.dir || 0) * Math.PI / 180, ct = Math.cos(turn), st = Math.sin(turn);
    const full3 = b.p.fam === 'fan' ? wall ? 1.6 : 1.5 : 1, at = full3 === 1 ? (x, z, y) => f(x * ct + z * st, x * st - z * ct, y) : (x, z, y) => { const u = x * ct + z * st, v = (x * st - z * ct) / full3; return f(u, v, y); }; // lamp axes in, turned to the side that should face forward; a fan shell gets a fuller belly, so a bulb has room
    const X = Math.max(F.box.mx[0], F.box.mx[1], -F.box.mn[0], -F.box.mn[1]); let top = H; if (wall) { // a wall lamp ends where its front half is still wide enough to be cast
      const n = 30, few = Math.PI / 4 * n * n * .012; for (top = H * 1.08; top > H * .4; top -= 2) { let c = 0; for (let j = 0; j <= n / 2; j++) for (let i = 0; i <= n; i++) if (at((i / n * 2 - 1) * X, (j / n * 2 + .02) * X, top) < 0) c++; if (c > few) break; } top += 1; } else { let hi = H * 1.08 + 8, any = false; const n = 26; for (; hi > H * .3 && !any; hi -= 2) for (let j = 0; j <= n && !any; j++) for (let i = 0; i <= n && !any; i++) if (at((i / n * 2 - 1) * X, (j / n * 2 - 1) * X, hi) < 0) any = true; top = hi + 1; }
    // the middle of every slice: the piece that hangs together with the slice below
    const G = 41, cx = new Float64Array(NH), cz = new Float64Array(NH), I = new Uint8Array(G * G), px = i => (i / (G - 1) * 2 - 1) * X; let lx = 0, lz = 0;
    for (let j = 0; j < NH; j++) { const y = Math.max(1.2, Math.min(top - .6, hOf(j) * top)); let best = -1, bd = 1e9; for (let b2 = 0; b2 < G; b2++) for (let a = 0; a < G; a++) { const o = b2 * G + a, n = at(px(a), px(b2), y) < 0; I[o] = n ? 1 : 0; if (n) { const d = Math.hypot(px(a) - lx, px(b2) - lz); if (d < bd) { bd = d; best = o; } } }
      if (best >= 0) { const S = [best]; I[best] = 2; let sx = 0, sz = 0, n = 0; while (S.length) { const o = S.pop(), a = o % G, c = (o - a) / G; sx += px(a); sz += px(c); n++; for (const [e, g] of [[a - 1, c], [a + 1, c], [a, c - 1], [a, c + 1]]) if (e >= 0 && g >= 0 && e < G && g < G && I[g * G + e] === 1) { I[g * G + e] = 2; S.push(g * G + e); } } lx = sx / n; lz = sz / n; } cx[j] = lx; cz[j] = wall ? 0 : lz; }
    for (const A of [cx, cz]) for (let p = 0; p < 14; p++) { let q0 = A[0]; for (let j = 1; j < NH - 1; j++) { const v = (q0 + 2 * A[j] + A[j + 1]) / 4; q0 = A[j]; A[j] = v; } }
    if (!wall) { const x0 = cx[0], z0 = cz[0]; for (let j = 0; j < NH; j++) { const e = cl(1 - hOf(j) / .15, 0, 1); cx[j] -= x0 * e; cz[j] -= z0 * e; } }
    // outer skin: walk inwards from outside until the body is met
    const R = new Float64Array(NT * NH);
    for (let j = 0; j < NH - 1; j++) { const y = Math.max(.8, hOf(j) * top); for (let i = 0; i < NT; i++) { const s = Math.sin(i / NT * TAU), c = Math.cos(i / NT * TAU); let r = X * 1.5, d = 1, last = r; for (let n = 0; n < 90 && r > 0; n++) { d = at(cx[j] + r * s, cz[j] + r * c, y); if (d < .02) break; last = r; r -= cl(d * .75, .6, X * .3); } if (d < .02) { let a = Math.max(0, r), e = last; for (let n = 0; n < 9; n++) { const m = (a + e) / 2; if (at(cx[j] + m * s, cz[j] + m * c, y) < 0) a = m; else e = m; } R[j * NT + i] = (a + e) / 2; } } }
    // deep gaps between limbs are bridged by a sloping skin, like cloth over branches
    const L = new Float64Array(Math.max(NT * 3, NH)), U = L.slice(), rib = b.p.fam === 'fan', s1 = rib ? 3.2 : 1.15, s2 = 2.4; // a fan shell is flat and ribbed: its face is kept, not bridged
    for (let pass = 0; pass < 2; pass++) {
      for (let j = 0; j < NH; j++) { let v = 0; const o = j * NT, dth = TAU / NT; for (let i = 0; i < NT * 3; i++) { v = Math.max(R[o + i % NT], v - s1 * Math.max(v, 3) * dth); L[i] = v; } v = 0; for (let i = NT * 3 - 1; i >= 0; i--) { v = Math.max(R[o + i % NT], v - s1 * Math.max(v, 3) * dth); U[i] = v; } for (let i = 0; i < NT; i++) R[o + i] = Math.max(L[NT + i], U[NT + i]); }
      for (let i = 0; i < NT; i++) { let v = 0; for (let j = 0; j < NH; j++) { v = Math.max(R[j * NT + i], v - s2 * (j ? (hOf(j) - hOf(j - 1)) * top : 0)); L[j] = v; } v = 0; for (let j = NH - 1; j >= 0; j--) { v = Math.max(R[j * NT + i], v - s2 * (j < NH - 1 ? (hOf(j + 1) - hOf(j)) * top : 0)); U[j] = v; } for (let j = 0; j < NH; j++) R[j * NT + i] = Math.min(L[j], U[j]); }
    }
    const T = R.slice(); for (let p = 0; p < (rib ? 1 : 2); p++) { for (let j = 0; j < NH; j++) for (let i = 0; i < NT; i++) T[j * NT + i] = (R[j * NT + (i + NT - 1) % NT] + 2 * R[j * NT + i] + R[j * NT + (i + 1) % NT]) / 4; for (let j = 0; j < NH; j++) for (let i = 0; i < NT; i++) R[j * NT + i] = j && j < NH - 1 ? (T[(j - 1) * NT + i] + 2 * T[j * NT + i] + T[(j + 1) * NT + i]) / 4 : T[j * NT + i]; }
    // sizes as shares of the half width, so the lamp's own size sliders stay in charge
    let w = 1; for (let j = 0; j < NH; j++) for (let i = 0; i < NT; i++) { if (wall && Math.cos(i / NT * TAU) < -.01) continue; w = Math.max(w, Math.abs(cx[j] + R[j * NT + i] * Math.sin(i / NT * TAU)), wall ? 0 : Math.abs(cz[j] + R[j * NT + i] * Math.cos(i / NT * TAU))); }
    const M = new Float64Array(NH); for (let j = 0; j < NH; j++) { let s = 0, n = 0; for (let i = 0; i < NT; i++) if (!wall || Math.cos(i / NT * TAU) > -.01) { s += R[j * NT + i]; n++; } M[j] = s / n; const m = Math.max(1e-6, M[j]); for (let i = 0; i < NT; i++) R[j * NT + i] = j === NH - 1 ? R[(j - 1) * NT + i] : cl(R[j * NT + i] / m, .02, 12); M[j] /= w; cx[j] /= w; cz[j] /= w; } M[NH - 1] = 0;
    const v = { ratio: top / (2 * w), mean: (g => h => Math.max(1e-5, g(h)))(row1(M)), cx: row0(cx), cz: row0(cz), at: (th, h) => { const t = tOf(h), j = Math.min(NH - 2, t | 0), f = t - j, u = (th / TAU % 1 + 1) % 1 * NT, i = u | 0, e = u - i, g = n => { const o = cl(n, 0, NH - 1) * NT; return cub(R[o + (i + NT - 1) % NT], R[o + i % NT], R[o + (i + 1) % NT], R[o + (i + 2) % NT], e); }; return Math.max(.02, cub(g(j - 1), g(j), g(j + 1), g(j + 2), f)); } };
    if (cache.size > 10) cache.delete(cache.keys().next().value); cache.set(key, v); return v;
  }
  const row0 = A => h => { const t = tOf(h), j = Math.min(NH - 2, t | 0), f = t - j; return A[j] + (A[j + 1] - A[j]) * f; };
  LUC.setBody(table);

  // Formcast's surface patterns, usable on any lamp under the names 'f:…'
  for (const [k, v] of Object.entries(FS.SKINS)) if (k !== 'none') LUC.SKINS['f:' + k] = [v[0], null, v];
  let lastW = { k: '', v: null };
  LUC.setSkin((P, F) => {
    const Q = [1, 2].filter(q => String(P['t' + q]).startsWith('f:') && P['mm' + q]); if (!Q.length) return null;
    const M = F.M, H = P.height, p = { ...FS.DEF, seed: P.seed, height: H, width: P.width }; let key = JSON.stringify([P.body, P.prof, H, P.width, P.depth, P.kind, P.secA, P.secB, P.twist, P.capT, P.capB, P.secAmt, P.lobes, P.folds, P.wob, P.sway, P.swell, P.line, P.lip, P.lipD, P.footH, P.openT]);
    if (lastW.k !== key) { const n = 72, m = 48, V = [], I = []; for (let j = 0; j <= m; j++) { const h = Math.sin(j / m * HP), rb = M.R0(h); for (let i = 0; i < n; i++) { const th = i / n * TAU, r = Math.max(rb * F.shape(th, h, rb), .1); V.push(F.cx(h) + r * Math.sin(th), -(F.cz(h) + r * Math.cos(th)), h * H); } } for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + (i + 1) % n; I.push(a, b, b + n, a, b + n, a + n); } lastW = { k: key, v: FS.sampler(V, I, key) }; }
    const C = { W: lastW.v, R: P.width / 2, H }, L = Q.map(q => { const a = 't' + q; for (const [e, v] of [['', P[a].slice(2)], ['gap', P['gap' + q]], ['mm', P['mm' + q]], ['char', P['ch' + q]], ['var', P['var' + q] ?? .5], ['stretch', P['str' + q] ?? 1], ['lo', P['lo' + q]], ['hi', P['hi' + q]], ['fade', P['fade' + q] / 2], ['side', P['side' + q] || 0], ['dir', P['sdir' + q] || 0], ['calm', P['calm' + q] || 0]]) p[a + e] = v; return FS.layer(p, a, C, q === 1 ? 11 : 23); }).filter(Boolean);
    return L.length ? (x, y, z, nx, ny, nz) => { let d = 0; for (const f of L) d += f(x, -z, y, nx, -nz, ny); return d; } : null;
  });

  const TO_FORM = { flutes: 'combed', reeds: 'combed', pleats: 'pleats', rings: 'throwing', louvre: 'strata', waves: 'ripples', dunes: 'ripples', contour: 'strata', spiral: 'throwing', scales: 'scales', koi: 'scales', petals: 'scales', weave: 'woven', diamonds: 'facets', hammered: 'hammered', pebbles: 'pebbles', crackle: 'crackle', rain: 'gouges', bark: 'bark', veins: 'veins', labyrinth: 'labyrinth', dimples: 'craters' };
  const clone = o => JSON.parse(JSON.stringify(o)), MAXL = 400;
  const freeBody = p => ({ kind: 'free', height: 300, width: 210, depthRatio: 1, ...Object.fromEntries(FREE.map(k => [k, p[k]]).filter(e => e[1] !== undefined)) });
  // what of a Formcast design makes its body (no patterns, no openings, no mold settings)
  function bodyOf(p) {
    if (p.kind === 'free' && p.fam !== 'lamp') return { ...freeBody(p), height: p.height, width: p.width, depthRatio: p.depthRatio || 1 };
    const o = {}; for (const k in p) if (!/^(name|preset|clay\w*|finish\w*|mold\w*|seam\w*|plasterWall|lampGlow|exportRes|variation|touches|t[12].*|grainMm|hole.*|rel|ease|adapt|fitting|opening|spareHeight|shrink|draft)$/.test(k) && p[k] !== undefined) o[k] = p[k]; return clone(o);
  }
  // Formcast design -> changes for a Lucerna lamp
  function toLamp(p, kind) {
    if (p.kind === 'free' && p.fam === 'lamp') { const l = clone(p.lamp), s = Math.min(1, MAXL / Math.max(p.height, p.width)); return { ...l, kind, height: Math.round(p.height * s), width: Math.round(p.width * s), name: p.name, ...skins(p, s), ...ends(kind) }; }
    const s = Math.min(1, MAXL / Math.max(p.height, p.width)), body = { from: p.name, dir: 0, p: bodyOf(p) };
    const o = { kind, name: p.name, body, height: Math.round(Math.max(80, p.height * s)), width: Math.round(Math.max(80, p.width * s)), depth: 1, seed: p.seed || 1, secAmt: 1, twist: 0, lobes: 0, folds: 0, tiers: 0, rings: 0, wob: 0, sway: 0, swell: 0, pic: 'none', op: 'none', spots: [], openFull: false, openT: false, openB: false, ...skins(p, s), ...ends(kind) };
    if (kind === 'wall') { const g = table({ kind, body }); o.width = Math.round(cl(o.height / g.ratio, 80, MAXL)); } return o;
  }
  // if no usual bulb fits, the lamp grows (up to 40 cm) until one does
  const holds = q => ['a60', 'g45', 'c35', 'mod'].find(b => { const t = LUC.fit(LUC.build({ ...LUC.DEF, ...q, bulb: b, t1: 'smooth', t2: 'smooth' }, { cell: 6 })); return t.passes && t.clear >= 9 && t.over < 25; });
  const lit = (q, b) => b === 'a60' ? q : { ...q, bulb: b }; // a flat form comes with the light that fits it
  function roomy(o) { let q = o, b; for (let s = 1; s < 2.4; s *= 1.12) { q = { ...o, height: Math.min(MAXL, Math.round(o.height * s)), width: Math.min(MAXL, Math.round(o.width * s)) }; if (b = holds(q)) return lit(q, b); if (q.height >= MAXL || q.width >= MAXL) break; }
    for (const w of [1.15, 1.3, 1.5]) { const e = { ...q, width: Math.min(MAXL, Math.round(q.width * w)) }; if (b = holds(e)) return lit(e, b); } return q; } // slender forms may also get wider
  const ends = kind => kind === 'wall' ? { capB: .22, crownB: 2 } : { capB: .02 };
  function skins(p, s) { const o = {}; for (const q of [1, 2]) { const a = 't' + q, k = p[a]; Object.assign(o, k && k !== 'none' && FS.SKINS[k] ? { [a]: 'f:' + k, ['gap' + q]: +cl(p[a + 'gap'] * s, 4, 90).toFixed(1), ['mm' + q]: +cl(p[a + 'mm'] * s, -10, 14).toFixed(1), ['ch' + q]: p[a + 'char'], ['var' + q]: p[a + 'var'], ['str' + q]: p[a + 'stretch'], ['side' + q]: p[a + 'side'], ['sdir' + q]: p[a + 'dir'], ['calm' + q]: p[a + 'calm'] || 0, ['tw' + q]: 0, ['lo' + q]: p[a + 'lo'], ['hi' + q]: p[a + 'hi'], ['fade' + q]: cl(p[a + 'fade'] * 2, .02, 1) } : { [a]: 'smooth' }); } return o; }
  const PLAIN = p => !(p.lobes || p.folds || p.tiers || p.rings || p.wob || p.sway || p.swell || p.twist) && p.secAmt === 1 && !(p.spots || []).some(s => s.type === 'press' || s.type === 'pull' || s.type === 'bowl');
  // Lucerna lamp -> changes for a Formcast design
  function toForm(P) {
    const o = { eng: 2, rel: 1, name: P.name, height: P.height, width: P.width, seed: P.seed, touches: [], holes: 0, lean: 0, wander: 0, fTwist: 0 };
    for (const q of [1, 2]) { const a = 't' + q, own = String(P[a]).startsWith('f:'), k = own ? P[a].slice(2) : TO_FORM[P[a]]; Object.assign(o, k ? { [a]: k, [a + 'gap']: P['gap' + q], [a + 'mm']: own ? P['mm' + q] : Math.abs(P['mm' + q]), [a + 'char']: P['ch' + q], [a + 'var']: own ? P['var' + q] ?? .5 : .3, [a + 'stretch']: own ? P['str' + q] ?? 1 : 1, [a + 'side']: own ? P['side' + q] || 0 : 0, [a + 'dir']: own ? P['sdir' + q] || 0 : 0, [a + 'calm']: own ? P['calm' + q] || 0 : 0, [a + 'lo']: P['lo' + q], [a + 'hi']: P['hi' + q], [a + 'fade']: cl(P['fade' + q] / 2, .02, .5) } : { [a]: 'none' }); }
    if (P.body && P.kind !== 'wall' && PLAIN(P)) { const b = clone(P.body.p); return { ...o, ...b, eng: 2, name: P.name, height: P.height, width: P.width, depthRatio: +(P.depth * (b.depthRatio || 1)).toFixed(2) }; }
    const lamp = {}; for (const k of ['kind', 'seed', 'height', 'width', 'depth', 'prof', 'capT', 'crownT', 'capB', 'crownB', 'secA', 'secB', 'secAmt', 'twist', 'lobes', 'lobeD', 'lobeS', 'folds', 'foldD', 'foldW', 'tiers', 'tierD', 'tierS', 'rings', 'ringD', 'wob', 'wobS', 'sway', 'swayN', 'swell', 'swellDir', 'swellH', 'openD', 'line', 'lip', 'lipD', 'footH', 'join', 'joinH', 'body']) if (P[k] !== undefined && P[k] !== null) lamp[k] = clone(P[k]); lamp.kind = 'table'; lamp.depth = P.kind === 'wall' ? Math.max(.7, P.depth) : P.depth;
    lamp.spots = (P.spots || []).filter(s => ['press', 'pull', 'bowl'].includes(s.type)).map(s => ({ ...s }));
    return { ...o, kind: 'free', fam: 'lamp', lamp, depthRatio: 1 };
  }

  // ---------- the lamp's outline as a distance field for Formcast ----------
  function body(p, R, H) {
    const P = { ...LUC.DEF, ...p.lamp, kind: 'table', openFull: false, openT: false, openD: Math.min(p.lamp.openD || 60, 60), t1: 'smooth', t2: 'smooth', pic: 'none', op: 'none', height: H, width: 2 * R }, F = LUC.fieldSetup(P), M = F.M, n = 288, m = 190, T = new Float64Array(n * m), C = new Float64Array(m), Z = new Float64Array(m), h1 = j => Math.sin(j / (m - 1) * HP), ss = LUC.ss;
    for (let j = 0; j < m; j++) { const h = h1(j), rb = M.R0(h), mn = M.min(h), rd = ss(0, .3, rb / M.W); C[j] = F.cx(h); Z[j] = F.cz(h); for (let i = 0; i < n; i++) { const th = i / n * TAU; let r = Math.max(rb * F.shape(th, h, rb), mn); for (const s of P.spots) { let d = th - s.th * Math.PI / 180; d -= TAU * Math.round(d / TAU); const D = Math.hypot(d * Math.max(r, 12), (h - s.h) * H) / (s.size / 2); if (D < 1) r += LUC.SPOTS[s.type][3](D, s.mm, s.size, 0) * rd; } T[j * n + i] = j === m - 1 ? 0 : Math.max(.01, r); } }
    return (x, y, z) => { // Formcast's x, y, z
      const h = cl(z / H, 0, 1), t = Math.asin(h) / HP * (m - 1), j = Math.min(m - 2, t | 0), f = t - j, X = x - (C[j] + (C[j + 1] - C[j]) * f), Y = -y - (Z[j] + (Z[j + 1] - Z[j]) * f), q = Math.hypot(X, Y); if (z > H) return Math.hypot(q, z - H);
      const u = (Math.atan2(X, Y) / TAU + 1) % 1 * n, i = u | 0, e = u - i, a = T[j * n + i % n], b = T[j * n + (i + 1) % n], c = T[(j + 1) * n + i % n], d = T[(j + 1) * n + (i + 1) % n], r0 = a + (b - a) * e, r1 = c + (d - c) * e, r = r0 + (r1 - r0) * f, rt = ((b - a) * (1 - f) + (d - c) * f) * n / TAU / Math.max(q, 6), rz = (r1 - r0) / Math.max(1e-6, (h1(j + 1) - h1(j)) * H);
      return (q - r) / Math.sqrt(1 + Math.min(9, rt * rt) + rz * rz); };
  }
  // a good starting point of one family (the same ranges as Formcast's Family buttons)
  const FAM_TUNE = { stone: { fN: [2, 5] }, arp: { fN: [3, 6], fSpread: [.4, .8] }, cairn: { fN: [3, 6], fThick: [.1, .7], fVar: [.4, .9], wander: [0, .15] }, cut: { fN: [8, 18], fBlend: [.1, .45], wander: [0, .1] }, bubbles: { fN: [14, 40], fBlend: [.2, .6], fVar: [.3, .8] }, crystal: { fN: [3, 8], fBlend: [.08, .3], wander: [0, .02], fTwist: 0 }, ring: { fN: [1, 3] }, knot: { fN: [2, 5], fThick: [.4, .75] }, shell: { fN: [3, 6], fThick: [.4, .7], wander: [0, .1] }, spine: { fN: [4, 8], fVar: [.2, .7], wander: [0, .15] }, cage: { fN: [3, 5], fSpread: [.4, .8] }, coral: { fN: [7, 13], fThick: [.4, .65], fSpread: [.4, .7], fVar: [.35, .65], fTaper: [.5, .95], wander: [0, .15], fTwist: 0 }, fan: { fN: [9, 24], fThick: [.3, .75], fSpread: [.3, .85], fBlend: [.25, .7], wander: [0, .06], fTwist: 0 }, cloud: { fN: [4, 8], fThick: [.4, .65], fSpread: [.2, .75], fBlend: [.15, .45], wander: [0, .06], fTwist: 0 }, flame: { fN: [3, 6], fThick: [.4, .7] }, ribbon: { fN: [2, 5], fThick: [.25, .55], fSpread: [.4, .7] } };

  const GOOD = Object.keys(FS.FAMS).filter(k => k !== 'ribbon' && k !== 'coral'); // those two make thin walls and fingers, too narrow for a bulb
  function start(k, rnd) { const T = FAM_TUNE[k] || {}, j = (a, b) => a + rnd() * (b - a), r2 = v => +v.toFixed(2), pick = (q, a, b) => T[q] === 0 ? 0 : r2(j(...(T[q] || [a, b]))); return { kind: 'free', fam: k, height: 320, width: 230, depthRatio: 1, fN: Math.round(pick('fN', 2, 5)), fThick: pick('fThick', .35, .65), fSpread: pick('fSpread', .35, .7), fBlend: pick('fBlend', .3, .65), fVar: pick('fVar', .2, .6), wander: pick('wander', 0, .3), fTwist: T.fTwist === 0 || rnd() < .6 ? 0 : Math.round(j(-140, 140)), fTaper: T.fTaper ? pick('fTaper') : 0, lean: 0, leanDir: 0, seed: 1 + Math.floor(rnd() * 98) }; }
  return { roomy, GOOD, start, table, toLamp, toForm, body, freeBody, bodyOf, FREE, TO_FORM };
})();

// All electrical dimensions are actual millimetres. These are prototype allowances,
// never values to multiply by clay shrinkage or use as a thermal rating.
LUC.powerDefaults = {
  ledD: 32.5, ledH: 4, coolerD: 34, coolerH: 18, postH: 32,
  watts: 1.2, driverW: 20, leadD: 3, bendR: 10, fitBudget: 0.5
};
LUC.powerFit = function (f, stand, shell, legacy) {
  const P=f.P, dc=P.powerSystem==='dc24', L=LUC, b=P.base?(stand||L.stand(f)):null;
  const two=!!b, hw={...L.powerDefaults,...P}, x=f.cx(0), z=f.cz(0);
  const deck=two?b.deck:dc?44:0, mount=two?b.deckY-deck:0;
  const open=P.openD, margin=hw.fitBudget, errors=[], jointErrors=[];
  const joint=two?L.standFit(f,b):null;
  const issue=(bad,msg)=>{ if(bad) errors.push(msg); };
  const jointIssue=(bad,msg)=>{ if(bad) jointErrors.push(msg); };
  // The opening and the measured clearances have to survive the specified
  // combined mismatch of both fired pieces. This is a design input.
  if(two){
    jointIssue(!joint.ok,'Review the rim, lug capture and mounting land.');
    jointIssue(joint.min<=margin,'Radial play is consumed by the fit allowance. Increase play or improve the measured tolerance.');
    if(!b.seat){
      jointIssue(joint.axial<=margin,'The axial gap is smaller than the fit allowance.');
      jointIssue(joint.rim<=margin,'The shade rim is too narrow at a slot.');
    }
  }
  // A single-piece shade seats on an independent low-voltage plinth. The rear
  // cord goes through the plinth, never between the porcelain and tabletop.
  const exitY=13, diskY=1, diskT=2, gripLength=12;
  const bodyWall=two?P.bWall:3, top=deck+mount;
  const postBase=mount, radiatorY=mount+hw.postH, ledY=radiatorY+hw.coolerH;
  const bulb=dc ? {name:'24 V DC LED cartridge',mod:true,dc:true,dir:1,x,z,d:hw.ledD,l:hw.ledH,
    top:ledY+hw.ledH,hold:0,c:[x,ledY+hw.ledH*.85,z]} : legacy;
  if(!dc){bulb.x=x;bulb.z=z;bulb.c[0]=x;bulb.c[2]=z;}
  const sections=[];
  function section(name,d,lo,hi){ sections.push({name,d,lo,hi}); }
  if(dc){
    section('Keyed post',18,postBase,radiatorY);
    section('Carrier',hw.coolerD,radiatorY,ledY);
    section('LED trim',hw.ledD,ledY,ledY+hw.ledH);
  } else if(bulb.mod){
    // Match the Ø70 × 16 cylinder, including its offset from the emissive point.
    section('LED disc',bulb.d,bulb.c[1]-14-bulb.l,bulb.c[1]-14);
  } else {
    section('Holder',42,bulb.top-bulb.hold,bulb.top);
    // A conservative envelope also covers the tapered bulb neck.
    section('Bulb',bulb.d,bulb.top,bulb.c[1]+bulb.d/2);
  }
  const through=Math.max(...sections.map(r=>r.d)), gate=(open-through)*.5;
  issue(gate<2+margin,'Bottom opening too small. Use at least Ø'+Math.ceil(through+4+2*margin)+' mm for straight insertion.');
  // Sweep each round section along the insertion axis from below. Every lower
  // ring must clear it, even if the ring clears the final static position.
  // A conservative inscribed polygon bound includes the shade's lean, chord
  // sag and estimated local slip thickness. Rotation leaves these bounds intact.
  const skin=shell||L.shade(f);
  let clear=Infinity, limiting='', minAt=0, prevR=Infinity, prevH=0, prevT=P.wall;
  let lugR=0, collar=Infinity;
  if(two&&!b.seat)b.rows.forEach((y,j)=>{
    if(y>b.H) for(let i=0;i<b.N;i++)lugR=Math.max(lugR,b.r[j*b.N+i]);
  });
  const chord=Math.cos(Math.PI/f.N);
  for(let j=0;j<f.nB;j++){
    const h=f.rows[j].h,y=f.H*h;
    let r=Infinity,t=P.wall;
    for(let i=0;i<f.N;i++){
      r=Math.min(r,f.r[j*f.N+i]);
      t=Math.max(t,skin.thick[j*skin.nc+i]);
    }
    r=r*chord-Math.hypot(f.cx(h)-x,f.cz(h)-z);
    const R=Math.min(r,prevR),T=Math.max(t,prevT);
    // The lugs enter through the matching slots, then sweep under the
    // interior wall as the shade turns. Bound the sweep by its outer radius.
    if(lugR){
      const radial=R-lugR,dy=Math.max(0,prevH-mount);
      collar=Math.min(collar,(dy?Math.hypot(Math.max(0,radial),dy):radial)-T);
    }
    for(const k of sections){
      const radial=R-k.d/2, dy=Math.max(0,prevH-k.hi);
      const free=(dy?Math.hypot(Math.max(0,radial),dy):radial)-T;
      if(free<clear){clear=free;limiting=k.name;minAt=prevH;}
    }
    prevR=r;prevH=y;prevT=t;
  }
  if(lugR){
    joint.collar=collar;
    jointIssue(!(collar>margin),'A tab may catch the shade wall during the turn. Try the resting seat.');
  }
  const topGap=P.height-Math.max(...sections.map(k=>k.hi))-(P.openT?0:P.wall);
  if(topGap<clear){ clear=topGap; limiting='Crown';minAt=P.height; }
  issue(!(clear>=2+margin),limiting+' has insufficient room along the insertion path. Reduce its size or reshape the shade.');
  const rimRoom=Math.min(...f.r.subarray(0,f.N))-open*.5;
  issue(rimRoom<P.wall+margin,'The bottom rim needs more material around the opening.');
  const holderBottom=deck+bulb.top-bulb.hold;
  let lowest=Infinity, rear=0, minBase=Infinity, runRadius=Infinity;
  // Check the complete support ring and plate, plus a wall thickness above
  // the ring to allow for inclined sides at the heel. Leave a radial reserve
  // for the bonded support and any additional variation after firing.
  const N=f.N, outer=two?b.r:f.r;
  const plinth=Math.min(...f.r.subarray(0,N))*chord;
  const meanRadius=outer.subarray(0,N).reduce((a,v)=>a+v,0)/N;
  // The pour spare steps inward by 1.2 print mm at the trim line.
  const step=two?1-1.2/(b.k*meanRadius):1;
  for(let i=0;i<N;i++){
    let r=outer[i]*step;
    if(two)for(let j=1;j<b.rows.length&&b.rows[j]<=diskY+diskT+4+bodyWall+b.cell;j++) r=Math.min(r,b.r[j*N+i]);
    const coverR=r*chord-bodyWall-margin-3;
    lowest=Math.min(lowest,coverR);
    if(!two)minBase=Math.min(minBase,r-bodyWall);
  }
  // Use the inscribed circle. A radial inset of a fluted outline can
  // still foul a sloping wall. Round down to the nearest half millimetre.
  lowest=Math.floor(lowest*2)/2;
  const boltR=lowest-5;
  if(two){
    for(let j=0;j<b.rows.length;j++){
      const y=b.rows[j];
      if(y>b.H-1)break;
      for(let i=0;i<N;i++)minBase=Math.min(minBase,b.r[j*N+i]-bodyWall);
    }
    const row=Math.max(0,b.rows.findIndex(y=>y>=exitY));
    rear=b.r[row*N+Math.round(N/2)%N];
    for(let j=0;j<b.rows.length;j++){
      if(Math.abs(b.rows[j]-exitY)>7+b.cell)continue;
      for(let k=-1;k<=1;k++) runRadius=Math.min(runRadius,b.r[j*N+Math.round(N/2)+k]-bodyWall);
    }
  } else {
    rear=plinth;runRadius=rear-bodyWall;
  }
  const recess=two&&b.seat?b.dep:0;
  const under=top-bodyWall, wireTop=exitY+hw.bendR;
  // Envelope for insulated termination, keyed gland, cable bend and a
  // removable cover. The feedthrough and its retainer stay on the fixed deck.
  const plugH=10, retainer=4, entryLength=bodyWall+2;
  const slack=under-retainer-plugH-wireTop-hw.leadD/2;
  const minHeight=Math.ceil(wireTop+hw.leadD/2+margin+plugH+retainer+bodyWall+recess-mount);
  if(dc){
    issue(two&&P.bHold!=='nipple','Select the Ø11 feedthrough for 24 V.');
    issue(Object.keys(L.powerDefaults).some(k=>!Number.isFinite(hw[k])||hw[k]<=0),'Use positive component dimensions and power ratings.');
    issue(hw.driverW<hw.watts,'The external supply rating is below the selected LED load.');
    issue(hw.coolerD<hw.ledD,'The carrier must support the full LED body.');
    issue(hw.coolerD<30||hw.coolerH<16,'Allow room for the recess and cable behind the LED.');
    issue(hw.leadD>4,'Choose a smaller lead or revise the feedthrough and cable grip.');
    issue(slack<margin,'Raise the base to at least '+minHeight+' mm for the connector and cable bend.');
    issue(runRadius<gripLength+2+hw.bendR+hw.leadD/2+margin,'The cable grip and bend need a wider foot.');
    issue(lowest<18+margin||minBase<12+margin,'Increase the foot or waist for service access.');
    issue(!two&&rimRoom<6,'Allow a 6 mm support ring below the one-piece shade.');
    issue(two&&joint.holderLand<5+margin,'Increase the neck for the retaining washer.');
    issue(!Number.isFinite(clear+gate+slack+minBase+runRadius),'Invalid component dimensions.');
  } else {
    if(!bulb.mod&&two){
      issue(holderBottom<0,'Recessed holder extends '+(-holderBottom).toFixed(1)+' mm below the table. Raise the base or use a top mount.');
      issue(holderBottom>=0&&holderBottom<exitY+hw.bendR+6,'Insufficient space below the socket for the cable bend, grip and bottom protection.');
      issue(P.bHold==='sunk'&&minBase<24+margin,'The recessed socket needs a wider base.');
    }
    issue(!two,'This single shell has no independent socket support or cable route. Choose 24 V or add a base.');
    issue(bulb.mod,'This legacy disc has no specified mount or matched power supply. Choose the 24 V cartridge.');
  }
  const power={dc,deck,top,postBase,radiatorY,ledY,exitY,diskY,diskT,entryLength,gripLength,
    leadD:hw.leadD,bendR:hw.bendR,rear,under,retainer,plugH,boltR,lowest,plinth,sections,through,gate,
    slack,minHeight,holderBottom,limiting,minAt,margin,joint,errors,jointErrors,
    inputA:hw.watts/24,supplyA:hw.driverW/24,modelHeight:deck+P.height,
    ok:!errors.length&&!jointErrors.length};
  return {bulb,clear,open,over:0,passes:power.ok,power};
};
