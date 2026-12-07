/* Gravel liquefaction triggering – calculation engine (no DOM).
   Cetin, Sahin, Zhou and Xia (2026). Probabilistic seismic liquefaction triggering assessment of
   gravelly soils. Bulletin of Earthquake Engineering 24:1259–1293. https://doi.org/10.1007/s10518-025-02348-x
   Equation numbers below refer to that paper unless noted. */
"use strict";

const PA = 101.325;      // atmospheric pressure, kPa
const GAMMA_W = 9.81;    // unit weight of water, kN/m3
const D50_REF = 4.75;    // reference D50 of Fig. 5, mm
const MW_REF = 7.5;
const ER_DPT_REF = 90;   // reference DPT hammer energy ratio, %
const VS12_DEFAULT = 160; // m/s, Cetin and Seed (2004) recommendation when Vs,12m is unknown
const GC_MIN = 20;       // minimum gravel content in the database, %
const PI_MAX = 15;       // PI ≥ 15%: outside the scope of the method
const PI_FLAG = 7;       // 7% < PI < 15%: estimated response may be conservatively biased
const SVP_MIN_NORM = PA / 4;   // σ′v not taken below Pa/4 in the normalizations of Eqs. 1–2 (C_N ≤ 2.0)

/* Model coefficients, Eqs. (10) and (11) */
const MODELS = {
  dpt: { key: "dpt", name: "DPT", res: "DPT-N1,90", th1: 1.07, th2: 0.34, th3: 0.034, th4: 0.444, th5: 0.021, th6: 1.176, sig: 0.216 },
  vs:  { key: "vs",  name: "VS",  res: "VS1",       th1: 1.07, th2: 0.254, th3: 0.008, th4: -2.13, th5: 0.217, th6: 0.486, sig: 0.286 },
};

/* ---------- standard normal ---------- */
function erf(x) {   // series for small |x|, erfcc otherwise
  const s = Math.sign(x); x = Math.abs(x);
  if (x < 0.5) {      // Maclaurin series, accurate to ~1e-12 here
    let sum = x, term = x, n = 0;
    while (Math.abs(term) > 1e-15 && n < 60) { n++; term *= -x * x / n; sum += term / (2 * n + 1); }
    return s * 2 / Math.sqrt(Math.PI) * sum;
  }
  // complementary error function, Numerical Recipes erfcc (fractional error < 1.2e-7)
  const t = 1 / (1 + 0.5 * x);
  const y = t * Math.exp(-x * x - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 +
    t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
  return s * (1 - y);
}
const Phi = (z) => 0.5 * (1 + erf(z / Math.SQRT2));
function PhiInv(p) {   // Acklam's algorithm, |rel. error| < 1.2e-9
  if (p <= 0) return -Infinity; if (p >= 1) return Infinity;
  const a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
  const b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01];
  const c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
  const d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];
  const pl = 0.02425; let q, r;
  if (p < pl) { q = Math.sqrt(-2 * Math.log(p)); return (((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5]) / ((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1); }
  if (p > 1 - pl) { q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5]) / ((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1); }
  q = p - 0.5; r = q * q;
  return (((((a[0]*r+a[1])*r+a[2])*r+a[3])*r+a[4])*r+a[5])*q / (((((b[0]*r+b[1])*r+b[2])*r+b[3])*r+b[4])*r+1);
}

/* ---------- rd, Cetin and Seed (2004) ---------- */
function rdCetinSeed(d, amax, mw, vs12) {
  const A = -23.013 - 2.949 * amax + 0.999 * mw + 0.0525 * vs12;
  const f = (z) => 1 + A / (16.258 + 0.201 * Math.exp(0.341 * (-z + 0.0785 * vs12 + 7.586)));
  const den = f(0);
  if (d < 20) return f(d) / den;
  return f(20) / den - 0.0046 * (d - 20);
}

/* Vs,12m used in rd: 160 m/s when unknown (gravel paper); capped at 230 m/s as recommended for forward
   analyses by Cetin et al. (2026), J. Geotech. Geoenviron. Eng. 152(12): 04026131 */
const VS12_MAX = 230;
const vs12Used = (v) => Math.min(isNum(v) && v > 0 ? v : VS12_DEFAULT, VS12_MAX);

/* ---------- unit weight from D50, Eq. (3) ---------- */
const gammaDryFromD50 = (d50) => 18.5 + 3 * Math.log10(d50);

/* ---------- resistance corrections, Eqs. (1) and (2); σ′v ≥ Pa/4 so that C_N ≤ 2.0 (the database has σ′v ≥ 27 kPa) ---------- */
const cnDPT = (svp) => Math.sqrt(PA / Math.max(svp, SVP_MIN_NORM));
const cnVS = (svp) => Math.pow(PA / Math.max(svp, SVP_MIN_NORM), 0.25);

/* ---------- triggering model, Eqs. (8)–(13) ---------- */
function resistTerm(m, x) { return m.th5 * Math.pow(x, m.th6); }
/* ln CRR at a given probability (Eq. 9), with the adjustments for Mw, σ′v and D50 included */
function lnCRR(m, x, mw, svp, d50, pl) {
  return -m.th1 * Math.log(mw) + m.th2 * Math.log(svp / PA) - m.th3 * Math.log(d50) + m.th4 + resistTerm(m, x) + m.sig * PhiInv(pl);
}
/* PLI (Eq. 8, coefficients of Eqs. 10–11) */
function pli(m, csr, x, mw, svp, d50) {
  const g = -Math.log(csr) + lnCRR(m, x, mw, svp, d50, 0.5);
  return Phi(-g / m.sig);
}
/* adjustment factors relative to the reference conditions of Fig. 5 (Mw 7.5, σ′v = 1 atm, D50 = 4.75 mm) */
const K_Mw = (m, mw) => Math.pow(mw / MW_REF, -m.th1);
const K_sig = (m, svp) => Math.pow(svp / PA, m.th2);
const K_D50 = (m, d50) => Math.pow(d50 / D50_REF, -m.th3);
/* CRR under reference conditions as a function of the resistance (for the curves of Fig. 5) */
const crrRef = (m, x, pl) => Math.exp(lnCRR(m, x, MW_REF, PA, D50_REF, pl));
/* FS at probability PL relative to PL = 50% (Eqs. 12–13) */
const fsAtPL = (m, pl) => Math.exp(-m.sig * PhiInv(pl));

/* ---------- database representativeness probability, DRP (method of Cetin et al. 2026, JGGE 152(12), Eqs. 21–22) ----------
   dM² = (x − μ)ᵀ Σ⁻¹ (x − μ) with x = (ln N1,90 or ln VS1, ln D50, ln CSR, ln σ′v [kPa], ln Mw); DRP = 1 − F_χ²(5)(dM²).
   μ and Σ: case histories of Table 4 with the same resistance measurement (js/data.js). */
function chi2cdf5(x) {   // closed form for 5 degrees of freedom
  if (x <= 0) return 0;
  return erf(Math.sqrt(x / 2)) - Math.sqrt(2 * x / Math.PI) * Math.exp(-x / 2) * (1 + x / 3);
}
function invertMatrix(M) {   // Gauss–Jordan with partial pivoting
  const n = M.length, A = M.map((r, i) => r.concat(Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))));
  for (let i = 0; i < n; i++) {
    let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    [A[i], A[p]] = [A[p], A[i]];
    const v = A[i][i]; for (let j = 0; j < 2 * n; j++) A[i][j] /= v;
    for (let r = 0; r < n; r++) if (r !== i) { const f = A[r][i]; for (let j = 0; j < 2 * n; j++) A[r][j] -= f * A[i][j]; }
  }
  return A.map(r => r.slice(n));
}
/* interpretation of Table 6 of Cetin et al. (2026, JGGE) */
function drpClass(p) {
  if (p > 0.5) return { c: "hi", t: "well represented" };
  if (p >= 0.05) return { c: "mid", t: "check the contributing variables" };
  if (p >= 0.001) return { c: "mid2", t: "outlier" };
  return { c: "lo", t: "poorly represented; use discouraged" };
}
const _covInv = {};
function drp(key, csr, mw, svp, x, d50) {
  const st = DB_STATS[key === "dpt" ? "n190" : "vs1"];
  if (!_covInv[key]) _covInv[key] = invertMatrix(st.cov);
  const v = [Math.log(x), Math.log(d50), Math.log(csr), Math.log(svp), Math.log(mw)].map((z, i) => z - st.mean[i]);
  const S = _covInv[key];
  let d2 = 0; for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) d2 += v[i] * S[i][j] * v[j];
  // largest single-variable deviation (in standard deviations), to point at the variable that drives dM
  const z = v.map((dv, i) => dv / Math.sqrt(st.cov[i][i]));
  let iMax = 0; z.forEach((q, i) => { if (Math.abs(q) > Math.abs(z[iMax])) iMax = i; });
  return { d2, dm: Math.sqrt(d2), drp: 1 - chi2cdf5(d2), z, worst: st.vars[iMax], worstZ: z[iMax] };
}

/* ---------- full profile analysis ---------- */
/* inp: { mw, pga, vs12, gwt, plTarget (0–1), erDPT (%), critDPT, critVS ("auto" or layer index) }
   layers: [{ from, to, desc, gAbove, gBelow, d50, gc, fc, pi, zEval, nField, vs, csrUser }] (numbers or null)
   zEval is the depth of the DPT/VS measurement (blank = mid-depth). A layer that crosses the water table with its
   measurement above it is normalized at the measurement depth and evaluated at the middle of its saturated part. */
function analyze(inp, layersIn) {
  const out = { layers: [], warnings: [], dpt: null, vs: null };
  const L = layersIn.map((l, i) => Object.assign({ idx: i + 1 }, l)).filter(l => isNum(l.from) && isNum(l.to) && l.to > l.from);
  L.sort((a, b) => a.from - b.from);
  const dptOn = L.some(l => isNum(l.nField)), vsOn = L.some(l => isNum(l.vs));
  const ce = (isNum(inp.erDPT) ? inp.erDPT : ER_DPT_REF) / ER_DPT_REF;

  // unit weights actually used (Eq. 3 when blank)
  for (const l of L) {
    const d50 = isNum(l.d50) && l.d50 > 0 ? l.d50 : D50_REF;
    const gd = gammaDryFromD50(d50);
    l.gA = isNum(l.gAbove) ? l.gAbove : gd;
    l.gB = isNum(l.gBelow) ? l.gBelow : gd + 2.0;
    l.gAuto = !isNum(l.gAbove) || !isNum(l.gBelow);
  }
  // total vertical stress at depth z by integrating the layers
  const sigmaV = (z) => {
    let s = 0;
    for (const l of L) {
      if (l.from >= z) break;
      const top = l.from, bot = Math.min(l.to, z);
      const dryTop = top, dryBot = Math.min(bot, Math.max(top, inp.gwt));
      if (dryBot > dryTop) s += l.gA * (dryBot - dryTop);
      const wetTop = Math.max(top, inp.gwt);
      if (bot > wetTop) s += l.gB * (bot - wetTop);
    }
    return s;
  };
  // gaps in the profile
  let prev = 0;
  for (const l of L) { if (l.from > prev + 1e-3) out.warnings.push(`Gap in the soil profile between ${UF.len(prev)} and ${UF.len(l.from)}: stresses ignore it.`); prev = Math.max(prev, l.to); }

  const pl = clamp(isNum(inp.plTarget) ? inp.plTarget : 0.5, 0.001, 0.999);
  for (const l of L) {
    const r = { idx: l.idx, from: l.from, to: l.to, desc: l.desc || "", d50In: l.d50, gc: l.gc, fc: l.fc, pi: l.pi, nField: l.nField, vsField: l.vs, gA: l.gA, gB: l.gB, gAuto: l.gAuto, warn: [] };
    r.zTest = isNum(l.zEval) ? l.zEval : (l.from + l.to) / 2;
    if (r.zTest < l.from || r.zTest > l.to) r.warn.push({ lvl: "err", t: "Test depth is outside the layer." });
    // layer crossing the water table, measured above it: evaluate at the middle of the saturated part
    r.split = l.from < inp.gwt && l.to > inp.gwt && r.zTest <= inp.gwt;
    r.z = r.split ? (inp.gwt + l.to) / 2 : r.zTest;
    if (r.split) r.warn.push({ lvl: "info", t: `Crosses the water table: measured at ${UF.len(r.zTest)} (above it), normalized there and evaluated at ${UF.len(r.z)}, the middle of the saturated part (${UF.len(inp.gwt)} to ${UF.len(l.to)}).` });
    const svTest = sigmaV(r.zTest), svpTest = svTest - (r.zTest > inp.gwt ? GAMMA_W * (r.zTest - inp.gwt) : 0);
    r.svpNorm = svpTest;   // σ′v used in C_N (before the Pa/4 floor)
    r.d50 = isNum(l.d50) && l.d50 > 0 ? l.d50 : D50_REF;
    if (!(isNum(l.d50) && l.d50 > 0)) r.warn.push({ lvl: "warn", t: `D50 not given: ${D50_REF} mm used.` });
    r.sv = sigmaV(r.z);
    r.u = r.z > inp.gwt ? GAMMA_W * (r.z - inp.gwt) : 0;
    r.svp = r.sv - r.u;
    r.submerged = r.z > inp.gwt;
    r.rd = rdCetinSeed(r.z, inp.pga, inp.mw, vs12Used(inp.vs12));   // Cetin and Seed (2004), Eq. 12
    r.csrCalc = 0.65 * inp.pga * (r.sv / r.svp) * r.rd;                 // Eq. (4)
    r.csr = isNum(l.csrUser) ? l.csrUser : r.csrCalc;
    r.csrSrc = isNum(l.csrUser) ? "user" : "Eq. 4";
    // applicability
    r.ok = r.submerged && r.svp > 0;
    if (!r.submerged) r.warn.push({ lvl: "info", t: "Above the water table: not evaluated." });
    if (!isNum(l.gc)) r.warn.push({ lvl: "warn", t: "Gravel content not given: check that GC ≥ 20%." });
    else if (l.gc < GC_MIN) { r.warn.push({ lvl: "err", t: `GC < ${GC_MIN}%: outside the gravelly-soil database; use a sand-based procedure.` }); r.gcOut = true; }
    if (isNum(l.fc) && l.fc > 30) r.warn.push({ lvl: "warn", t: "FC > 30%: fines may control the response; check susceptibility." });
    if (isNum(l.pi) && l.pi >= PI_MAX) { r.warn.push({ lvl: "err", t: `PI ≥ ${PI_MAX}%: outside the scope of the method (plastic fines).` }); r.piOut = true; }
    else if (isNum(l.pi) && l.pi > PI_FLAG) r.warn.push({ lvl: "warn", t: `PI > ${PI_FLAG}%: the estimated response may be conservatively biased.` });
    if (r.ok && r.svpNorm < SVP_MIN_NORM) r.warn.push({ lvl: "info", t: `σ′v at the test depth = ${UF.str(r.svpNorm)} < Pa/4: normalized with σ′v = Pa/4 (C_N = 2.0).` });
    // DPT model
    if (isNum(l.nField) && r.ok) {
      const m = MODELS.dpt;
      r.cn = cnDPT(r.svpNorm);
      r.n190 = l.nField * r.cn * ce;                                       // Eq. (1)
      Object.assign(r, modelBlock("dpt", m, r.n190, r.csr, inp.mw, r.svp, r.d50, pl));
      rangeWarn(r, "dpt", "n190", r.n190, "DPT-N1,90");
    }
    if (isNum(l.vs) && r.ok) {
      const m = MODELS.vs;
      r.cnv = cnVS(r.svpNorm);
      r.vs1 = l.vs * r.cnv;                                                // Eq. (2)
      Object.assign(r, modelBlock("vs", m, r.vs1, r.csr, inp.mw, r.svp, r.d50, pl));
      rangeWarn(r, "vs", "vs1", r.vs1, "VS1");
    }
    out.layers.push(r);
  }

  // database ranges for the earthquake and stress terms
  for (const key of ["dpt", "vs"]) {
    const on = key === "dpt" ? dptOn : vsOn;
    if (!on) continue;
    const cand = out.layers.filter(r => r[key] && !r.gcOut && !r.piOut);
    const all = out.layers.filter(r => r[key]);
    let crit = null;
    const sel = key === "dpt" ? inp.critDPT : inp.critVS;
    let auto = !sel || sel === "auto";
    if (!auto) {
      crit = out.layers.find(r => String(r.idx) === String(sel) && r[key]) || null;
      if (!crit) { auto = true; out.warnings.push(`${key === "dpt" ? "DPT" : "VS"}: layer ${sel} is not evaluated (above the water table); the critical layer is chosen automatically.`); }
    }
    if (auto && cand.length) crit = cand.reduce((a, b) => (b[key].pli > a[key].pli ? b : a));
    out[key] = { crit, auto, n: all.length };
  }
  const st = DB_STATS.n190.range;
  if (inp.mw < st.mw[0] || inp.mw > st.mw[1]) out.warnings.push(`Mw = ${inp.mw} is outside the database range (${st.mw[0]}–${st.mw[1]}).`);
  if (isNum(inp.erDPT) && (inp.erDPT < 80 || inp.erDPT > 100)) out.warnings.push(`DPT energy ratio ${inp.erDPT}% differs from the 89–91% measured in the database.`);
  return out;
}

function modelBlock(key, m, x, csr, mw, svp, d50, pl) {
  const p = pli(m, csr, x, mw, svp, d50);
  const crr50 = Math.exp(lnCRR(m, x, mw, svp, d50, 0.5));
  const crrPL = Math.exp(lnCRR(m, x, mw, svp, d50, pl));
  const kM = K_Mw(m, mw), kS = K_sig(m, svp), kD = K_D50(m, d50);
  const db = drp(key, csr, mw, svp, x, d50);
  return { [key]: { x, pli: p, crr50, crrPL, fs: crr50 / csr, kM, kS, kD, csrRef: csr / (kM * kS * kD), crrRef: crr50 / (kM * kS * kD), dm: db.dm, drp: db.drp, worst: db.worst, worstZ: db.worstZ } };
}
function rangeWarn(r, key, field, x, label) {
  const rg = DB_STATS[field].range[field];
  if (field === "vs1") { if (x < rg[0] || x > rg[1]) r.warn.push({ lvl: "warn", t: `${label} = ${UF.vel(x)} is outside the database range (${UF.vel(rg[0])}–${UF.vel(rg[1])}).` }); }
  else if (x < rg[0] || x > rg[1]) r.warn.push({ lvl: "warn", t: `${label} = ${fmt(x, 1)} is outside the database range (${rg[0]}–${rg[1]}).` });
  const dr = DB_STATS[field].range;
  if (r.csr < dr.csr[0] || r.csr > dr.csr[1]) r.warn.push({ lvl: "warn", t: `CSR = ${fmt(r.csr, 3)} is outside the ${label} database range (${dr.csr[0]}–${dr.csr[1]}).` });
  if (r.svp < dr.svp[0] || r.svp > dr.svp[1]) r.warn.push({ lvl: "warn", t: `σ′v = ${UF.str(r.svp)} is outside the ${label} database range (${UF.str(dr.svp[0], 0)}–${UF.str(dr.svp[1], 0)}).` });
  if (isNum(r.d50In) && (r.d50In < dr.d50[0] || r.d50In > dr.d50[1])) r.warn.push({ lvl: "warn", t: `D50 = ${r.d50In} mm is outside the ${label} database range (${dr.d50[0]}–${dr.d50[1]} mm).` });
  // keep each message once
  const seen = new Set(); r.warn = r.warn.filter(w => (seen.has(w.t) ? false : seen.add(w.t)));
}

/* Vs,12m from the layer Vs values (time-averaged); null when the layers do not cover 0–12 m */
function vs12FromLayers(layers) {
  const L = layers.filter(l => isNum(l.from) && isNum(l.to) && l.to > l.from).sort((a, b) => a.from - b.from);
  let z = 0, t = 0;
  for (const l of L) {
    if (l.from > z + 1e-3) return null;   // 1 mm tolerance: depths typed in ft do not convert exactly
    const bot = Math.min(l.to, 12);
    if (bot > z) { if (!(isNum(l.vs) && l.vs > 0)) return null; t += (bot - z) / l.vs; z = bot; }
    if (z >= 12 - 1e-3) return z / t;
  }
  return null;
}

/* ---------- units of the messages (SI here; app.js switches them for Imperial input) ---------- */
const UF = {
  len: (v, d = 2) => `${fmt(v, d)} m`,
  str: (v, d = 1) => `${fmt(v, d)} kPa`,
  vel: (v, d = 0) => `${fmt(v, d)} m/s`,
};

/* ---------- small helpers ---------- */
function isNum(v) { return typeof v === "number" && isFinite(v); }
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function fmt(v, n = 3) { return isNum(v) ? v.toFixed(n) : "–"; }

if (typeof module !== "undefined") module.exports = { UF, SVP_MIN_NORM, vs12Used, drpClass, chi2cdf5, MODELS, PA, Phi, PhiInv, rdCetinSeed, pli, lnCRR, crrRef, fsAtPL, drp, analyze, vs12FromLayers, gammaDryFromD50 };
