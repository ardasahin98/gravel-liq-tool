/* Gravel Liquefaction Tool – user interface.
   Calculations are in model.js; case histories in data.js; downloads in export.js. */
"use strict";

const $ = (id) => document.getElementById(id);
const LAYER_KEYS = ["from", "to", "desc", "gAbove", "gBelow", "d50", "gc", "fc", "pi", "zEval", "nField", "vs", "csrUser"];
const TEXT_KEYS = new Set(["desc"]);
const INPUT_IDS = { mw: "iMw", pga: "iPga", gwt: "iGwt", vs12: "iVs12", pl: "iPl", er: "iEr", critDPT: "iCritDPT", critVS: "iCritVS" };
const PROJECT_IDS = { project: "pProject", site: "pSite", by: "pBy", date: "pDate", notes: "pNotes" };

let layers = [];        // [{from:"0", to:"2", ...}] as typed (strings)
let RES = null;         // last analysis
let INP = null;         // last numeric inputs

/* ================= units ================= */
/* Calculations are always in SI. With Imperial units the typed values (layers, GWT, Vs,12m) are in ft, pcf and ft/s;
   they are converted to SI before the analysis and the results are converted back for display. D50 stays in mm.
   Saved JSON files always hold SI values (with "units" recording the display choice). */
const UNITS = {
  si:  { len: ["m", 1, 2], gam: ["kN/m³", 1, 1], vel: ["m/s", 1, 0], str: ["kPa", 1, 1] },
  imp: { len: ["ft", 0.3048, 1], gam: ["pcf", 0.157087, 1], vel: ["ft/s", 0.3048, 0], str: ["psf", 0.0478803, 0] },
};
const LAYER_Q = { from: "len", to: "len", zEval: "len", gAbove: "gam", gBelow: "gam", vs: "vel" };
const INPUT_Q = { iGwt: "len", iVs12: "vel" };
const TYPED_DIGITS = { len: 3, gam: 2, vel: 1 };   // rounding of typed values when the unit system is switched
let unitSys = "si";
const U = (q) => UNITS[unitSys][q][0];
const toSI = (q, v) => (isNum(v) ? v * UNITS[unitSys][q][1] : v);
const fromSI = (q, v) => (isNum(v) ? v / UNITS[unitSys][q][1] : v);
/* display of an SI value in the current units: d(q, v) uses the default digits of the unit, d(q, v, n) overrides them */
const dU = (q, v, n) => fmt(fromSI(q, v), n ?? UNITS[unitSys][q][2]);
function setUnitFormat() {
  UF.len = (v) => `${dU("len", v)} ${U("len")}`;
  UF.str = (v, n) => `${dU("str", v, unitSys === "si" ? n : 0)} ${U("str")}`;
  UF.vel = (v) => `${dU("vel", v)} ${U("vel")}`;
  document.querySelectorAll("[data-u]").forEach(e => (e.textContent = U(e.dataset.u)));
}
function switchUnits(next) {
  if (next === unitSys || !UNITS[next]) return;
  const conv = (q, str) => { const v = num(str); if (!isNum(v)) return str; const si = toSI(q, v); return String(+(si / UNITS[next][q][1]).toFixed(TYPED_DIGITS[q])); };
  layers.forEach(l => Object.entries(LAYER_Q).forEach(([k, q]) => (l[k] = conv(q, l[k]))));
  Object.entries(INPUT_Q).forEach(([id, q]) => ($(id).value = conv(q, $(id).value)));
  unitSys = next; $("iUnits").value = next;
  setUnitFormat(); renderProfile(); recompute();
}
$("iUnits").addEventListener("change", (e) => switchUnits(e.target.value));

/* ================= examples ================= */
/* Examples: synthetic profiles for demonstration (not case histories). */
const EXAMPLES = {
  1: {"inp": {"mw": 8.0, "pga": 0.4, "gwt": 1.0, "vs12": null, "pl": 50, "er": 90, "critDPT": "auto", "critVS": "auto"}, "project": {"project": "Example 1 – synthetic site, large event", "site": "Synthetic profile A (DPT and VS)", "notes": "Synthetic profile for demonstration; not a case history. Sandy gravel with a loose layer at 4.5–6.0 m, shallow water table, Mw 8.0."}, "layers": [{"from": 0, "to": 1.5, "desc": "Gravelly fill", "gAbove": 21.0, "gBelow": 21.5, "d50": 6.0, "gc": 55, "fc": 6, "vs": 110, "nField": 10}, {"from": 1.5, "to": 2.5, "desc": "Medium dense sandy gravel", "gAbove": 21.0, "gBelow": 21.5, "d50": 6.0, "gc": 55, "fc": 6, "vs": 185, "nField": 28}, {"from": 2.5, "to": 3.5, "desc": "Dense sandy gravel", "gAbove": 21.0, "gBelow": 21.5, "d50": 6.0, "gc": 55, "fc": 6, "vs": 230, "nField": 26}, {"from": 3.5, "to": 4.5, "desc": "Medium dense sandy gravel", "gAbove": 21.0, "gBelow": 21.5, "d50": 6.0, "gc": 55, "fc": 6, "vs": 160, "nField": 20}, {"from": 4.5, "to": 6.0, "desc": "Loose sandy gravel", "gAbove": 21.0, "gBelow": 21.5, "d50": 6.0, "gc": 55, "fc": 6, "vs": 165, "nField": 12}, {"from": 6.0, "to": 8.0, "desc": "Medium dense sandy gravel", "gAbove": 21.0, "gBelow": 21.5, "d50": 6.0, "gc": 55, "fc": 6, "vs": 210, "nField": 19}, {"from": 8.0, "to": 9.5, "desc": "Loose to medium dense sandy gravel", "gAbove": 21.0, "gBelow": 21.5, "d50": 6.0, "gc": 55, "fc": 6, "vs": 245, "nField": 13}, {"from": 9.5, "to": 11.0, "desc": "Dense sandy gravel", "gAbove": 21.0, "gBelow": 21.5, "d50": 6.0, "gc": 55, "fc": 6, "vs": 250, "nField": 32}, {"from": 11.0, "to": 12.0, "desc": "Dense sandy gravel", "gAbove": 21.0, "gBelow": 21.5, "d50": 6.0, "gc": 55, "fc": 6, "vs": 235, "nField": 40}]},
  2: {"inp": {"mw": 6.5, "pga": 0.4, "gwt": 0.5, "vs12": null, "pl": 50, "er": 90, "critDPT": "auto", "critVS": "auto"}, "project": {"project": "Example 2 – synthetic site, moderate event", "site": "Synthetic profile B (DPT and VS)", "notes": "Synthetic profile for demonstration; not a case history. Silty gravelly sand over gravel, very shallow water table, Mw 6.5."}, "layers": [{"from": 0, "to": 2.0, "desc": "Silty gravelly sand", "gAbove": 19.5, "gBelow": 20.0, "d50": 2.0, "gc": 32, "fc": 15, "vs": 150, "nField": 5}, {"from": 2.0, "to": 7.0, "desc": "Loose gravelly sand with silt", "gAbove": 19.5, "gBelow": 20.0, "d50": 2.0, "gc": 32, "fc": 15, "vs": 145, "nField": 9}, {"from": 7.0, "to": 12.0, "desc": "Medium dense gravelly sand", "gAbove": 19.5, "gBelow": 20.0, "d50": 2.0, "gc": 32, "fc": 15, "vs": 160, "nField": 18}]},
  3: {"inp": {"mw": 7.5, "pga": 0.3, "gwt": 4.5, "vs12": null, "pl": 50, "er": 90, "critDPT": "auto", "critVS": "auto"}, "project": {"project": "Example 3 – synthetic site, deep water table", "site": "Synthetic profile C (DPT and VS)", "notes": "Synthetic profile for demonstration; not a case history. Dense sandy gravel with a deep water table, Mw 7.5."}, "layers": [{"from": 0, "to": 1.0, "desc": "Sandy gravel", "gAbove": 21.5, "gBelow": 22.0, "d50": 9.5, "gc": 60, "fc": 2, "vs": 225, "nField": 10}, {"from": 1.0, "to": 2.0, "desc": "Sandy gravel", "gAbove": 21.5, "gBelow": 22.0, "d50": 9.5, "gc": 60, "fc": 2, "vs": 225, "nField": 16}, {"from": 2.0, "to": 3.0, "desc": "Medium dense sandy gravel", "gAbove": 21.5, "gBelow": 22.0, "d50": 9.5, "gc": 60, "fc": 2, "vs": 220, "nField": 20}, {"from": 3.0, "to": 4.0, "desc": "Medium dense sandy gravel", "gAbove": 21.5, "gBelow": 22.0, "d50": 9.5, "gc": 60, "fc": 2, "vs": 220, "nField": 23}, {"from": 4.0, "to": 5.5, "desc": "Dense sandy gravel", "gAbove": 21.5, "gBelow": 22.0, "d50": 9.5, "gc": 60, "fc": 2, "vs": 220, "nField": 38}, {"from": 5.5, "to": 8.0, "desc": "Medium dense sandy gravel", "gAbove": 21.5, "gBelow": 22.0, "d50": 9.5, "gc": 60, "fc": 2, "vs": 250, "nField": 25}, {"from": 8.0, "to": 9.0, "desc": "Dense sandy gravel", "gAbove": 21.5, "gBelow": 22.0, "d50": 9.5, "gc": 60, "fc": 2, "vs": 265, "nField": 40}, {"from": 9.0, "to": 10.0, "desc": "Dense sandy gravel", "gAbove": 21.5, "gBelow": 22.0, "d50": 9.5, "gc": 60, "fc": 2, "vs": 270, "nField": 40}, {"from": 10.0, "to": 12.0, "desc": "Very dense gravel", "gAbove": 21.5, "gBelow": 22.0, "d50": 9.5, "gc": 60, "fc": 2, "vs": 295}]},
  4: {"inp": {"mw": 7.0, "pga": 0.35, "gwt": 1.5, "vs12": null, "pl": 50, "er": 90, "critDPT": "auto", "critVS": "auto"}, "project": {"project": "Example 4 – synthetic site, VS only", "site": "Synthetic profile D (VS only)", "notes": "Synthetic profile for demonstration; not a case history. Sandy gravel with a soft layer at 1.8–3.5 m, shear wave velocity only, Mw 7.0."}, "layers": [{"from": 0, "to": 1.8, "desc": "Sandy gravel", "gAbove": 21.5, "gBelow": 22.0, "d50": 11.0, "gc": 60, "fc": 1, "vs": 155}, {"from": 1.8, "to": 3.5, "desc": "Loose sandy gravel", "gAbove": 21.5, "gBelow": 22.0, "d50": 11.0, "gc": 60, "fc": 1, "vs": 100}, {"from": 3.5, "to": 7.0, "desc": "Medium dense sandy gravel", "gAbove": 21.5, "gBelow": 22.0, "d50": 11.0, "gc": 60, "fc": 1, "vs": 205}, {"from": 7.0, "to": 10.0, "desc": "Dense sandy gravel", "gAbove": 21.5, "gBelow": 22.0, "d50": 11.0, "gc": 60, "fc": 1, "vs": 245}, {"from": 10.0, "to": 12.0, "desc": "Very dense gravel", "gAbove": 21.5, "gBelow": 22.0, "d50": 11.0, "gc": 60, "fc": 1, "vs": 390}]},
};

/* ================= soil profile table ================= */
function blankLayer(from) { const l = {}; LAYER_KEYS.forEach(k => (l[k] = "")); if (from !== undefined) l.from = String(from); return l; }
function addLayer() {
  const last = layers[layers.length - 1];
  const from = last && last.to !== "" ? last.to : (layers.length ? "" : "0");
  const l = blankLayer(from);
  if (last) ["gAbove", "gBelow", "d50", "gc", "fc", "pi"].forEach(k => (l[k] = last[k]));
  layers.push(l); renderProfile(); schedule();
  const rows = $("pBody").rows; if (rows.length) rows[rows.length - 1].querySelector('input[data-k="to"]').focus();
}
function removeLayer(i) { layers.splice(i, 1); renderProfile(); schedule(); }

function renderProfile() {
  const tb = $("pBody"); tb.innerHTML = "";
  layers.forEach((l, i) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `<td>${i + 1}</td>` + LAYER_KEYS.map(k =>
      `<td><input data-i="${i}" data-k="${k}" ${TEXT_KEYS.has(k) ? 'class="txt" type="text"' : 'type="number" step="any"'} value="${esc(l[k])}"></td>`).join("") +
      `<td class="chk" id="chk${i}"></td><td><button class="x" data-del="${i}" title="Remove layer ${i + 1}" aria-label="Remove layer ${i + 1}">×</button></td>`;
    tb.appendChild(tr);
  });
}
$("pBody").addEventListener("input", (e) => {
  const t = e.target; if (!t.dataset.k) return;
  layers[+t.dataset.i][t.dataset.k] = t.value; schedule();
});
$("pBody").addEventListener("click", (e) => { const b = e.target.closest("[data-del]"); if (b) removeLayer(+b.dataset.del); });
$("pBody").addEventListener("keydown", (e) => {   // Enter in the last row adds a layer
  if (e.key === "Enter" && e.target.dataset.i && +e.target.dataset.i === layers.length - 1) { e.preventDefault(); addLayer(); }
});
$("addLayer").addEventListener("click", addLayer);

/* ================= reading inputs ================= */
const num = (s) => { if (s === null || s === undefined) return null; const t = String(s).trim(); if (t === "") return null; const v = Number(t); return isFinite(v) ? v : null; };
function readInputs() {
  const v = (id) => num($(id).value);
  return {
    mw: v("iMw"), pga: v("iPga"), gwt: toSI("len", v("iGwt")), vs12: toSI("vel", v("iVs12")),
    plTarget: (v("iPl") ?? 50) / 100, erDPT: v("iEr"),
    critDPT: $("iCritDPT").value, critVS: $("iCritVS").value,
  };
}
function readLayers() {
  return layers.map(l => { const o = {}; LAYER_KEYS.forEach(k => (o[k] = TEXT_KEYS.has(k) ? l[k] : (LAYER_Q[k] ? toSI(LAYER_Q[k], num(l[k])) : num(l[k])))); return o; });
}

/* ================= recompute ================= */
let timer = null;
function schedule() { clearTimeout(timer); timer = setTimeout(recompute, 120); }

function recompute() {
  const inp = readInputs(), L = readLayers();
  $("ceTxt").innerHTML = `C<sub>E</sub> = ${isNum(inp.erDPT) ? (inp.erDPT / 90).toFixed(3) : "–"}`;
  markBad("iMw", !(isNum(inp.mw) && inp.mw > 0)); markBad("iPga", !(isNum(inp.pga) && inp.pga > 0)); markBad("iGwt", !(isNum(inp.gwt) && inp.gwt >= 0));
  const ready = isNum(inp.mw) && inp.mw > 0 && isNum(inp.pga) && inp.pga > 0 && isNum(inp.gwt) && inp.gwt >= 0;
  const hasLayer = L.some(l => isNum(l.from) && isNum(l.to) && l.to > l.from && (isNum(l.nField) || isNum(l.vs)));
  // layer cell checks
  L.forEach((l, i) => {
    const row = $("pBody").rows[i]; if (!row) return;
    const bad = (k, cond) => { const el = row.querySelector(`input[data-k="${k}"]`); if (el) el.classList.toggle("bad", !!cond); };
    bad("from", !isNum(l.from) || l.from < 0); bad("to", !isNum(l.to) || (isNum(l.from) && l.to <= l.from));
    bad("d50", isNum(l.d50) && l.d50 <= 0); bad("gc", isNum(l.gc) && (l.gc < 0 || l.gc > 100)); bad("fc", isNum(l.fc) && (l.fc < 0 || l.fc > 100));
    bad("pi", isNum(l.pi) && (l.pi < 0 || l.pi > 100)); bad("nField", isNum(l.nField) && l.nField < 0); bad("vs", isNum(l.vs) && l.vs <= 0); bad("csrUser", isNum(l.csrUser) && l.csrUser <= 0);
    bad("zEval", isNum(l.zEval) && isNum(l.from) && isNum(l.to) && (l.zEval < l.from || l.zEval > l.to));
    // placeholders = defaults used when blank
    const d50 = isNum(l.d50) && l.d50 > 0 ? l.d50 : D50_REF, gd = gammaDryFromD50(d50);
    setPh(row, "gAbove", dU("gam", gd)); setPh(row, "gBelow", dU("gam", gd + 2)); setPh(row, "d50", "4.75"); setPh(row, "pi", "NP");
    setPh(row, "zEval", isNum(l.from) && isNum(l.to) ? dU("len", (l.from + l.to) / 2) : "");
  });
  updateCritSelects(L);
  if (!ready || !hasLayer) {
    RES = null; INP = null;
    $("emptyState").hidden = false; $("resView").hidden = true;
    L.forEach((_, i) => { const c = $("chk" + i); if (c) c.innerHTML = ""; });
    setExport(false); return;
  }
  const vsProf = vs12FromLayers(L);
  inp.vs12Src = isNum(inp.vs12) ? "entered" : (vsProf ? "profile" : "default");
  if (!isNum(inp.vs12)) inp.vs12 = vsProf ? Math.round(vsProf) : VS12_DEFAULT;
  $("iVs12").placeholder = vsProf ? `${dU("vel", Math.round(vsProf))} (from profile)` : `${dU("vel", VS12_DEFAULT)} (default)`;
  INP = inp; RES = analyze(inp, L);
  $("emptyState").hidden = true; $("resView").hidden = false;
  renderChecks(); renderSummary("dpt"); renderSummary("vs"); renderWarnings(); renderTable(); renderEquations();
  renderPlots();
  setExport(true);
}
function setPh(row, k, v) { const el = row.querySelector(`input[data-k="${k}"]`); if (el) el.placeholder = v; }
function markBad(id, b) { $(id).classList.toggle("bad", !!b); }
function setExport(on) { ["expCsv", "expDocx", "expPrint"].forEach(id => ($(id).disabled = !on)); }

function updateCritSelects(L) {
  for (const [id, key] of [["iCritDPT", "nField"], ["iCritVS", "vs"]]) {
    const s = $(id), cur = s.value;
    const opts = ['<option value="auto">Auto (highest PL)</option>'];
    L.forEach((l, i) => { if (isNum(l[key]) && isNum(l.from) && isNum(l.to)) opts.push(`<option value="${i + 1}">Layer ${i + 1} (${dU("len", l.from)}–${dU("len", l.to)} ${U("len")})</option>`); });
    const html = opts.join("");
    if (s.innerHTML !== html) { s.innerHTML = html; s.value = [...s.options].some(o => o.value === cur) ? cur : "auto"; }
  }
}

/* ================= rendering: checks per layer ================= */
function renderChecks() {
  layers.forEach((_, i) => { const c = $("chk" + i); if (c) c.innerHTML = ""; });
  const critD = RES.dpt && RES.dpt.crit ? RES.dpt.crit.idx : null, critV = RES.vs && RES.vs.crit ? RES.vs.crit.idx : null;
  [...$("pBody").rows].forEach((tr, i) => tr.classList.toggle("crit", i + 1 === critD || i + 1 === critV));
  for (const r of RES.layers) {
    const c = $("chk" + (r.idx - 1)); if (!c) continue;
    const flags = [];
    if (r.idx === critD) flags.push(`<span class="flag err" title="Critical layer of the DPT model">★ DPT</span>`);
    if (r.idx === critV) flags.push(`<span class="flag err" title="Critical layer of the VS model">★ V<sub>S</sub></span>`);
    const worst = r.warn.length ? r.warn : [];
    for (const w of worst) flags.push(`<span class="flag ${w.lvl}" title="${esc(w.t)}">${shortFlag(w.t)}</span>`);
    if (!worst.length && r.ok) flags.push(`<span class="flag ok" title="Within the database ranges">OK</span>`);
    if (r.gAuto) flags.push(`<span class="flag info" title="Unit weight from Eq. (3): γ = 18.5 + 3·log10(D50) above the water table, +2.0 kN/m³ below it">γ Eq. 3</span>`);
    c.innerHTML = flags.join("");
  }
}
function shortFlag(t) {
  if (t.startsWith("Above the water")) return "dry";
  if (t.startsWith("GC <")) return "GC < 20%";
  if (t.startsWith("Gravel content not")) return "GC?";
  if (t.startsWith("D50 not")) return "D50?";
  if (t.startsWith("FC >")) return "FC > 30%";
  if (t.startsWith("σ′v at the test depth")) return "C_N = 2.0";
  if (t.startsWith("Test depth")) return "depth?";
  if (t.startsWith("PI ≥")) return "PI ≥ 15%";
  if (t.startsWith("PI >")) return "PI > 7%";
  const m = t.match(/^(\S+(?: \S+)?) = .* outside/); if (m) return m[1].replace("σ′v", "σ′v") + " range";
  return "check";
}

/* ================= rendering: summary cards ================= */
function renderSummary(key) {
  const el = $(key === "dpt" ? "sumDPT" : "sumVS");
  const m = MODELS[key], label = key === "dpt" ? "DPT model" : "V<sub>S</sub> model", eq = key === "dpt" ? "Eq. 10" : "Eq. 11";
  const R = RES[key];
  let html = `<h2><span>${label} <span class="muted" style="font-weight:400">(${eq})</span></span>`;
  if (!R) { el.innerHTML = html + `</h2><div class="none">No ${key === "dpt" ? "DPT blow counts" : "V<sub>S</sub> values"} entered.</div>`; return; }
  const r = R.crit;
  if (!r) { el.innerHTML = html + `</h2><div class="none">No submerged layer with GC ≥ 20%, PI &lt; 15% and ${key === "dpt" ? "DPT data" : "V<sub>S</sub>"} to evaluate.</div>`; return; }
  const b = r[key], plTxt = Math.round(INP.plTarget * 100);
  html += `<span class="sub">${R.auto ? "auto" : "selected"}: layer ${r.idx} · ${dU("len", r.from)}–${dU("len", r.to)} ${U("len")}</span></h2>`;
  const liq = b.pli > 0.5;
  html += `<div class="big"><span class="v">${pct(b.pli)}</span><span class="l ${liq ? "liq" : "non"}">${liq ? "Liquefaction likely" : "Liquefaction unlikely"}</span></div>`;
  html += `<div class="gauge"><div class="track"></div><div class="med" style="left:${(b.pli * 100).toFixed(2)}%"></div></div>`;
  html += `<div class="gauge-labels"><span>P<sub>L</sub> 0%</span><span>50%</span><span>100%</span></div>`;
  const resLbl = key === "dpt" ? "DPT-N<sub>1,90</sub>" : `V<sub>S1</sub> (${U("vel")})`;
  const kv = [
    ["CSR", fmt(r.csr, 3), "Cyclic stress ratio, Eq. (4)" + (r.csrSrc === "user" ? " – user override" : "")],
    [resLbl, key === "dpt" ? fmt(b.x, 1) : dU("vel", b.x), key === "dpt" ? "Energy- and overburden-corrected DPT blow count, Eq. (1)" : "Overburden-corrected shear wave velocity, Eq. (2)"],
    ["CRR<sub>PL=50%</sub>", fmt(b.crr50, 3), "Cyclic resistance ratio at PL = 50%, Eq. (9)"],
    ["FS", fmt(b.fs, 2), "Factor of safety, CRR(PL = 50%) / CSR"],
    ["CRR<sub>ref</sub>", fmt(b.crrRef, 3), "CRR at PL = 50% under the reference conditions of Fig. 5 (Mw = 7.5, σ′v = 1 atm, D50 = 4.75 mm) = CRR / (K_Mw · K_σ · K_D50)"],
    [`σ′<sub>v</sub> (${U("str")})`, unitSys === "si" ? fmt(r.svp, 1) : dU("str", r.svp), "Vertical effective stress at the evaluation depth"],
    [`z (${U("len")})`, dU("len", r.z), "Test depth, where the layer is evaluated"],
  ];
  if (plTxt !== 50) kv.splice(3, 0, [`CRR<sub>PL=${plTxt}%</sub>`, fmt(b.crrPL, 3), `Cyclic resistance ratio at PL = ${plTxt}%`]);
  html += `<div class="kv">` + kv.map(([a, v, t]) => `<span class="tip" title="${esc(t)}">${a}</span><span>${v}</span>`).join("") + `</div>`;
  html += `<div class="row small" style="margin-top:8px;gap:6px"><span class="tip" title="Database representativeness probability, DRP = 1 − F_χ²(5)(dM²), with dM the Mahalanobis distance of (ln ${m.res}, ln D50, ln CSR, ln σ′v, ln Mw) from the gravel case-history database (method of Cetin et al. 2026, JGGE). Largest deviation: ${b.worst} (${b.worstZ >= 0 ? "+" : ""}${fmt(b.worstZ, 1)} SD)">DRP</span>${drpChip(b.drp)}<span class="muted">d<sub>M</sub> = ${fmt(b.dm, 2)}</span></div>`;
  if (b.drp < 0.5) html += `<div class="muted small" style="margin-top:2px">Largest deviation from the database: ${b.worst.replace("ln ", "")} (${b.worstZ >= 0 ? "+" : ""}${fmt(b.worstZ, 1)} SD).</div>`;
  el.innerHTML = html;
}
function drpChip(v) { const k = drpClass(v); return `<span class="drpchip ${k.c}">${pct(v)} · ${k.t}</span>`; }

function renderWarnings() {
  const items = RES.warnings.map(t => ({ lvl: "warn", t }));
  for (const key of ["dpt", "vs"]) {
    const R = RES[key]; if (!R || !R.crit) continue;
    const other = key === "dpt" ? /VS1|V_S1/ : /DPT-N1,90|C_N/;   // keep only the warnings of this model
    for (const w of R.crit.warn) if (w.lvl !== "info" && !other.test(w.t)) items.push({ lvl: w.lvl, t: `${key === "dpt" ? "DPT" : "VS"}, layer ${R.crit.idx}: ${w.t}` });
  }
  const gcOut = RES.layers.filter(r => r.gcOut).map(r => r.idx);
  if (gcOut.length) items.push({ lvl: "warn", t: `Layer${gcOut.length > 1 ? "s" : ""} ${gcOut.join(", ")}: GC < 20%, excluded from the automatic critical-layer choice.` });
  const piOut = RES.layers.filter(r => r.piOut).map(r => r.idx);
  if (piOut.length) items.push({ lvl: "warn", t: `Layer${piOut.length > 1 ? "s" : ""} ${piOut.join(", ")}: PI ≥ 15%, outside the scope of the method and excluded from the automatic critical-layer choice.` });
  if (RES.dpt && RES.vs && RES.dpt.crit && RES.vs.crit && RES.dpt.crit.idx !== RES.vs.crit.idx) items.push({ lvl: "warn", t: `The DPT and VS models identify different critical layers (${RES.dpt.crit.idx} and ${RES.vs.crit.idx}).` });
  if (INP.vs12Src === "default") items.push({ lvl: "info", t: `rd uses Vs,12m = ${UF.vel(VS12_DEFAULT)} (default of the gravel database), because the layer VS values do not cover 0–12 m.` });
  if (INP.vs12 > 230) items.push({ lvl: "info", t: `rd uses Vs,12m = ${UF.vel(230)} instead of ${UF.vel(INP.vs12)} (upper bound for forward analyses, Cetin et al. 2026, JGGE).` });
  if (INP.vs12 < 90) items.push({ lvl: "warn", t: `Vs,12m = ${UF.vel(INP.vs12)} is below ${UF.vel(90)}, softer than the sites used to develop the rd model.` });
  for (const key of ["dpt", "vs"]) {
    const R = RES[key]; if (!R || !R.crit) continue; const b = R.crit[key];
    if (b.drp < 0.001) items.push({ lvl: "err", t: `${key === "dpt" ? "DPT" : "VS"}: DRP = ${pct(b.drp)} – the case is poorly represented in the database; use of the model is discouraged.` });
    else if (b.drp < 0.05) items.push({ lvl: "warn", t: `${key === "dpt" ? "DPT" : "VS"}: DRP = ${pct(b.drp)} – outlier; largest deviation in ${b.worst.replace("ln ", "")}.` });
  }
  const seen = new Set();
  const uniq = items.filter(w => (seen.has(w.t) ? false : seen.add(w.t)));
  $("warnList").innerHTML = uniq.length
    ? `<ul>${uniq.map(w => `<li class="${w.lvl}">${esc(w.t)}</li>`).join("")}</ul>`
    : `<div class="okline">The critical layers are within the database ranges.</div>`;
  $("warnList").insertAdjacentHTML("beforeend", `<p class="muted small" style="margin:6px 0 0">Free-field, level-ground sites (slope ≤ 3%) only. Results use median coefficients and the model error σ<sub>ε</sub>; input uncertainty is not propagated.</p>`);
}

/* ================= rendering: results table ================= */
function renderTable() {
  const pl = Math.round(INP.plTarget * 100), extra = pl !== 50;
  const critD = RES.dpt && RES.dpt.crit ? RES.dpt.crit.idx : null, critV = RES.vs && RES.vs.crit ? RES.vs.crit.idx : null;
  const mcols = (lbl) => [lbl, "K<sub>σ</sub>", "K<sub>D50</sub>", "CRR<sub>50%</sub>"].concat(extra ? [`CRR<sub>${pl}%</sub>`] : []).concat(["CRR<sub>ref</sub>", "FS", "P<sub>L</sub>", "DRP"]);
  const dCols = ["C<sub>N</sub>"].concat(mcols("N<sub>1,90</sub>")), vCols = ["C<sub>N</sub>"].concat(mcols(`V<sub>S1</sub> (${U("vel")})`));
  const common = ["#", `Layer (${U("len")})`, `z (${U("len")})`, `σ<sub>v</sub> (${U("str")})`, `σ′<sub>v</sub> (${U("str")})`, "r<sub>d</sub>", "CSR", "K<sub>Mw</sub>"];
  let h = `<thead><tr class="grp"><th colspan="${common.length}"></th><th colspan="${dCols.length}">DPT model</th><th colspan="${vCols.length}">V<sub>S</sub> model</th></tr><tr>`;
  h += common.concat(dCols, vCols).map(c => `<th>${c}</th>`).join("") + "</tr></thead><tbody>";
  for (const r of RES.layers) {
    const off = !r.ok;
    const zc = dU("len", r.z);
    h += `<tr class="${off ? "off" : ""}"><td>${r.idx}</td><td>${dU("len", r.from)}–${dU("len", r.to)}</td><td>${zc}</td><td>${dU("str", r.sv)}</td><td>${dU("str", r.svp)}</td>`;
    if (off) { h += `<td colspan="${3 + dCols.length + vCols.length}" class="na">above the water table – not evaluated</td></tr>`; continue; }
    h += `<td>${fmt(r.rd, 3)}</td><td>${fmt(r.csr, 3)}${r.csrSrc === "user" ? "*" : ""}</td><td>${fmt(MODELS.dpt && K_Mw(MODELS.dpt, INP.mw), 3)}</td>`;
    for (const [key, star, cn, dig] of [["dpt", critD, r.cn, 1], ["vs", critV, r.cnv, 0]]) {
      const b = r[key];
      if (!b) { h += `<td colspan="${key === "dpt" ? dCols.length : vCols.length}" class="na">–</td>`; continue; }
      h += `<td>${fmt(cn, 3)}</td><td class="${star === r.idx ? "star" : ""}">${star === r.idx ? "★ " : ""}${key === "vs" ? dU("vel", b.x) : fmt(b.x, dig)}</td><td>${fmt(b.kS, 3)}</td><td>${fmt(b.kD, 3)}</td><td>${fmt(b.crr50, 3)}</td>`;
      if (extra) h += `<td>${fmt(b.crrPL, 3)}</td>`;
      h += `<td>${fmt(b.crrRef, 3)}</td>`;
      h += `<td class="${b.fs < 1 ? "hi" : "lo"}">${fmt(b.fs, 2)}</td><td class="${b.pli > 0.5 ? "hi" : "lo"}">${pct(b.pli)}</td><td>${pct(b.drp)}</td>`;
    }
    h += "</tr>";
  }
  $("rTable").innerHTML = h + "</tbody>";
}

/* ================= equations ================= */
function renderEquations() {
  if ($("eqList").dataset.done) return;
  $("eqList").dataset.done = "1";
  $("eqList").innerHTML = EQUATIONS_HTML;
}
const EQUATIONS_HTML = `
<h3>Cyclic stress ratio, Eq. (4)</h3>
<div class="eq">CSR<sub>σ′v,Mw</sub> = 0.65 · (PGA<sub>RotD50</sub> / g) · (σ<sub>v</sub> / σ′<sub>v</sub>) · r<sub>d</sub></div>
<p>r<sub>d</sub> from Cetin and Seed (2004), Eq. 12 (median, d in m, V<sub>S,12m</sub> in m/s), with V<sub>S,12m</sub> = 160 m/s when it is not known. Values above 230 m/s are capped at 230 m/s (Cetin et al. 2026, JGGE).</p>
<h3>Corrected resistance, Eqs. (1) and (2)</h3>
<div class="eq">DPT-N<sub>1,90</sub> = DPT-N<sub>field</sub> · (P<sub>a</sub> / σ′<sub>v</sub>)<sup>0.5</sup> · (ER / 90%)</div>
<div class="eq">V<sub>S1</sub> = V<sub>S</sub> · (P<sub>a</sub> / σ′<sub>v</sub>)<sup>0.25</sup></div>
<p>σ′<sub>v</sub> is taken at the test depth and not below P<sub>a</sub>/4 = 25.3 kPa, so C<sub>N</sub> ≤ 2.0 (the database has σ′<sub>v</sub> ≥ 27 kPa). V<sub>S1</sub> is computed in m/s, as calibrated. A layer whose test depth is above the water table is not evaluated.</p>
<h3>Unit weight when not given, Eq. (3)</h3>
<div class="eq">γ<sub>d</sub> = 18.5 + 3 · log<sub>10</sub>(D<sub>50</sub>) &nbsp; (kN/m³, D<sub>50</sub> in mm); the tool adds 2.0 kN/m³ below the water table</div>
<h3>DPT model, Eq. (10)</h3>
<div class="eq">P<sub>L</sub> = Φ{ −[ −ln CSR − 1.07 ln M<sub>w</sub> + 0.34 ln(σ′<sub>v</sub>/P<sub>a</sub>) − 0.034 ln D<sub>50</sub> + 0.444 + 0.021 · DPT-N<sub>1,90</sub><sup>1.176</sup> ] / 0.216 }</div>
<div class="eq">CRR = exp[ −1.07 ln M<sub>w</sub> + 0.34 ln(σ′<sub>v</sub>/P<sub>a</sub>) − 0.034 ln D<sub>50</sub> + 0.444 + 0.021 · DPT-N<sub>1,90</sub><sup>1.176</sup> + 0.216 · Φ<sup>−1</sup>(P<sub>L</sub>) ]</div>
<h3>V<sub>S</sub> model, Eq. (11)</h3>
<div class="eq">P<sub>L</sub> = Φ{ −[ −ln CSR − 1.07 ln M<sub>w</sub> + 0.254 ln(σ′<sub>v</sub>/P<sub>a</sub>) − 0.008 ln D<sub>50</sub> − 2.13 + 0.217 · V<sub>S1</sub><sup>0.486</sup> ] / 0.286 }</div>
<div class="eq">CRR = exp[ −1.07 ln M<sub>w</sub> + 0.254 ln(σ′<sub>v</sub>/P<sub>a</sub>) − 0.008 ln D<sub>50</sub> − 2.13 + 0.217 · V<sub>S1</sub><sup>0.486</sup> + 0.286 · Φ<sup>−1</sup>(P<sub>L</sub>) ]</div>
<h3>Factor of safety, Eqs. (12) and (13)</h3>
<div class="eq">FS = CRR(P<sub>L</sub> = 50%) / CSR; &nbsp; CRR(50%) / CRR(P<sub>L</sub>) = exp[−σ<sub>ε</sub> · Φ<sup>−1</sup>(P<sub>L</sub>)], σ<sub>ε</sub> = 0.216 (DPT), 0.286 (V<sub>S</sub>)</div>
<h3>Adjustment factors (reference: M<sub>w</sub> = 7.5, σ′<sub>v</sub> = 1 atm, D<sub>50</sub> = 4.75 mm)</h3>
<div class="eq">K<sub>Mw</sub> = (M<sub>w</sub>/7.5)<sup>−1.07</sup>; &nbsp; K<sub>σ</sub> = (σ′<sub>v</sub>/P<sub>a</sub>)<sup>θ2</sup>; &nbsp; K<sub>D50</sub> = (D<sub>50</sub>/4.75)<sup>−θ3</sup>; &nbsp; CSR<sub>ref</sub> = CSR / (K<sub>Mw</sub> K<sub>σ</sub> K<sub>D50</sub>); &nbsp; CRR<sub>ref</sub> = CRR<sub>PL=50%</sub> / (K<sub>Mw</sub> K<sub>σ</sub> K<sub>D50</sub>)</div>
<p>θ2 = 0.34 and θ3 = 0.034 (DPT); θ2 = 0.254 and θ3 = 0.008 (V<sub>S</sub>). CSR<sub>ref</sub> is the ordinate of the triggering-curve plots; CRR<sub>ref</sub> is the 50% curve at the layer's N<sub>1,90</sub> or V<sub>S1</sub>.</p>
<h3>Applicability</h3>
<p>Only submerged layers are evaluated. Layers with GC &lt; 20% or PI ≥ 15% are outside the scope of the method: they are flagged and left out of the automatic choice of the critical layer. 7% &lt; PI &lt; 15% is flagged because the estimated response may be conservatively biased.</p>
<h3>Units</h3>
<p>All calculations are in SI (P<sub>a</sub> = 101.325 kPa, V<sub>S1</sub> in m/s). With Imperial units, inputs are converted to SI (1 ft = 0.3048 m, 1 pcf = 0.157087 kN/m³, 1 psf = 0.0478803 kPa) and results back, so both give the same results. The triggering-curve plots stay in SI, as in Fig. 5 of the paper.</p>
<h3>Database representativeness probability (method of Cetin et al. 2026, JGGE, Eqs. 21–22)</h3>
<div class="eq">d<sub>M</sub> = √[(x − μ)<sup>T</sup> Σ<sup>−1</sup> (x − μ)], &nbsp; x = (ln N<sub>1,90</sub> or ln V<sub>S1</sub>, ln D<sub>50</sub>, ln CSR, ln σ′<sub>v</sub>, ln M<sub>w</sub>); &nbsp; DRP = 1 − F<sub>χ²(5)</sub>(d<sub>M</sub>²)</div>
<p>μ and Σ: mean and covariance of the Table 4 case histories with the same resistance measurement. DRP &gt; 50%: well represented; 5–50%: check the variables that contribute most to d<sub>M</sub>; 0.1–5%: outlier; &lt; 0.1%: poorly represented, use discouraged.</p>`;

/* ================= plots ================= */
const FONT = { family: "-apple-system, Segoe UI, Roboto, Arial, sans-serif", size: 12, color: "#1b2430" };
const ax = (title, extra) => Object.assign({ title: { text: title, font: { size: 13 } }, zeroline: false, gridcolor: "#eef0f3", linecolor: "#c9cfd8", mirror: true, ticks: "outside", tickcolor: "#c9cfd8" }, extra || {});
const CFG = { displaylogo: false, responsive: true, modeBarButtonsToRemove: ["lasso2d", "select2d", "autoScale2d"], toImageButtonOptions: { format: "png", scale: 2 } };
const PL_LEVELS = [0.05, 0.2, 0.5, 0.8, 0.95];

/* Triggering curves, redrawn in the style of Fig. 5 of the paper from the Table 4 case histories (js/data.js)
   and the published model (Eqs. 10–13, σε = 0.216 DPT, 0.286 VS). Axes as in Fig. 5. */
const FIG = {
  dpt: { x: [0, 62], cap: 60, y: [0, 0.83], ycap: 0.8, dtick: 10, aspect: 0.744, curveFrom: 4.5 },   // curves start where they start in Fig. 5
  vs: { x: [0, 600], cap: 600, y: [0, 0.83], ycap: 0.8, dtick: 100, aspect: 0.744, curveFrom: 100 },
};
const COL = { liq: "#e03b3b", non: "#6b9be8", liqBar: "rgba(214,40,40,0.75)", nonBar: "rgba(70,130,230,0.75)", liqBarB: "rgba(214,40,40,0.22)", nonBarB: "rgba(70,130,230,0.22)" };

function curveTraces(key, xr, yr) {
  const m = MODELS[key], tr = [], F = FIG[key];
  // case histories of Table 4, with ±1σ error bars (Class A: large and darker bars; Class B: small and light bars)
  if ($("showCases").checked) {
    const bars = $("showBars").checked;
    for (const cls of ["B", "A"]) for (const liq of [1, 0]) {
      const P = [];
      for (const c of CASES) {
        const [label, cl, lq, csr, mw, svp, d50, gc, n190, vs1, csrSd, nSd, vSd] = c;
        if (cl !== cls || lq !== liq) continue;
        const x = key === "dpt" ? n190 : vs1; if (x === null) continue;
        const k = K_Mw(m, mw) * K_sig(m, svp) * K_D50(m, d50 || D50_REF), y = csr / k;
        const xs = key === "dpt" ? nSd : vSd, ys = csrSd ? csrSd / k : null;
        P.push({ x: Math.min(x, F.cap), y: Math.min(y, F.ycap), up: y > F.ycap, xs, ys });

      }
      const barCol = liq ? (cls === "A" ? COL.liqBar : COL.liqBarB) : (cls === "A" ? COL.nonBar : COL.nonBarB);
      tr.push({
        x: P.map(p => p.x), y: P.map(p => p.y), hoverinfo: "skip", mode: "markers",
        name: liq ? "Liquefied" : "Nonliquefied", legendgroup: liq ? "liq" : "non", showlegend: cls === "A",
        marker: { symbol: P.map(p => (p.up ? "triangle-up" : "circle")), size: cls === "A" ? 12 : 8, color: liq ? COL.liq : COL.non, line: { color: "#1a1a1a", width: 1 } },
        error_x: bars ? { type: "data", array: P.map(p => p.xs || 0), visible: true, color: barCol, thickness: cls === "A" ? 1.4 : 1, width: 0 } : undefined,
        error_y: bars ? { type: "data", array: P.map(p => (p.up ? 0 : p.ys || 0)), visible: true, color: barCol, thickness: cls === "A" ? 1.4 : 1, width: 0 } : undefined,
      });
    }
  }
  // PL curves (Eqs. 10–13): 50% solid, others dashed
  if ($("showContours").checked) {
    const xs = key === "dpt" ? range(F.curveFrom, 70, 0.25) : range(F.curveFrom, 700, 2);
    for (const p of PL_LEVELS) {
      const pts = xs.map(x => [x, crrRef(m, x, p)]).filter(([, y]) => y <= yr[1] * 1.01);
      tr.push({ x: pts.map(q => q[0]), y: pts.map(q => q[1]), mode: "lines", hoverinfo: "skip", showlegend: false, line: { color: "#000", width: 2.2, dash: p === 0.5 ? "solid" : "dash" } });
    }
  }
  // this profile
  const R = RES[key];
  if (R) {
    const L = RES.layers.filter(r => r[key]);
    const crit = R.crit ? R.crit.idx : null;
    const out = (r) => r[key].x > F.cap || r[key].csrRef > F.ycap;
    tr.push({ x: L.map(r => Math.min(r[key].x, F.cap)), y: L.map(r => Math.min(r[key].csrRef, F.ycap)), text: L.map(r => String(r.idx)),
      customdata: L.map(r => [r.idx, fmt(r.csr, 3), fmt(r[key].crr50, 3), pct(r[key].pli), fmt(r[key].fs, 2), dU("len", r.z), fmt(r[key].x, 1), fmt(r[key].csrRef, 3), out(r) ? "<br>(outside the axes; drawn on the edge)" : ""]),
      hovertemplate: `Layer %{customdata[0]} · z = %{customdata[5]} ${U("len")}<br>${key === "dpt" ? "N<sub>1,90</sub>" : "V<sub>S1</sub>"} = %{customdata[6]}<br>CSR = %{customdata[1]} · CSR<sub>ref</sub> = %{customdata[7]}<br>CRR<sub>50%</sub> = %{customdata[2]} · FS = %{customdata[4]}<br>P<sub>L</sub> = %{customdata[3]}%{customdata[8]}<extra></extra>`,
      mode: "markers+text", textposition: "middle right", textfont: { size: 13, color: "#14283f", family: "Arial Black, Arial, sans-serif" }, name: "This profile",
      marker: { symbol: L.map(r => (out(r) ? "triangle-up" : "diamond")), size: L.map(r => (r.idx === crit ? 18 : 13)), color: L.map(r => (r.idx === crit ? "#f5c518" : "#14283f")), line: { color: "#000", width: 1.5 } } });
  }
  return tr;
}
/* FS labels rounded as printed in Fig. 5 of the paper (same for both models) */
const FS_LABEL = { 0.95: "0.7", 0.8: "0.8", 0.5: "1.0", 0.2: "1.2", 0.05: "1.5" };
/* header above the plot, as in Fig. 5: FS ≈ and P_L = at the points where each curve leaves the top */
function contourLabels(key, xr, yr) {
  if (!$("showContours").checked) return [];
  const m = MODELS[key], x0 = FIG[key].curveFrom, top = yr[1];
  const ann = [];
  PL_LEVELS.forEach((p, i) => {
    let lo = x0, hi = xr[1] * 1.3;
    if (crrRef(m, hi, p) < top) return;
    for (let k = 0; k < 50; k++) { const mid = (lo + hi) / 2; if (crrRef(m, mid, p) > top) hi = mid; else lo = mid; }
    if (lo > xr[1]) return;
    const up = i % 2 ? 12 : 0;   // stagger as in the paper
    const f = { size: 11, color: "#000", family: "Arial, sans-serif" };
    ann.push({ x: lo, y: top, yanchor: "bottom", text: `<b>${Math.round(p * 100)}%</b>`, showarrow: false, yshift: 2 + up, font: f });
    ann.push({ x: lo, y: top, yanchor: "bottom", text: `<b>${FS_LABEL[p]}</b>`, showarrow: false, yshift: 34 + up, font: f });
  });
  const f = { size: 11, color: "#000" };
  ann.push({ xref: "paper", x: 0, y: top, xanchor: "right", yanchor: "bottom", text: "<b>P<sub>L</sub> =</b>", showarrow: false, yshift: 2, xshift: -2, font: f });
  ann.push({ xref: "paper", x: 0, y: top, xanchor: "right", yanchor: "bottom", text: "<b>FS ≈</b>", showarrow: false, yshift: 34, xshift: -2, font: f });
  return ann;
}
function renderCurves() {
  for (const key of ["dpt", "vs"]) {
    const id = key === "dpt" ? "cDPT" : "cVS", div = $(id), F = FIG[key];
    const xr = F.x.slice(), yr = F.y.slice();
    const M = { l: 66, r: 16, t: 78, b: 56 };
    const pw = Math.max(260, Math.min(div.clientWidth || 480, 560) - M.l - M.r), ph = pw / F.aspect;
    const axs = { ticks: "inside", ticklen: 7, tickwidth: 1.3, minor: { ticks: "inside", ticklen: 4, showgrid: false }, mirror: "allticks", showline: true, linecolor: "#000", linewidth: 1.6, showgrid: false, zeroline: false, tickfont: { size: 12, color: "#000" } };
    const xaxis = Object.assign({ title: { text: key === "dpt" ? "<b>DPT − N<sub>1,90</sub></b>" : "<b>V<sub>S1</sub></b> <i>(m/s)</i>", font: { size: 14, color: "#000" } }, range: xr, dtick: F.dtick }, axs);
    if (key === "dpt") { xaxis.tickvals = [0, 10, 20, 30, 40, 50, 60]; xaxis.ticktext = ["0", "10", "20", "30", "40", "50", "60+"]; }
    const layout = {
      font: { family: "Arial, Helvetica, sans-serif", size: 12, color: "#000" }, paper_bgcolor: "#fff", plot_bgcolor: "#fff", hovermode: "closest",
      width: pw + M.l + M.r, height: ph + M.t + M.b, margin: M,
      xaxis, yaxis: Object.assign({ title: { text: "<b>CSR<sub>σ′v = 1 atm, Mw = 7.5, D50 = 4.75 mm</sub></b>", font: { size: 14, color: "#000" } }, range: yr, dtick: 0.1, tickformat: ".1f" }, axs),
      annotations: contourLabels(key, xr, yr).concat([{ xref: "paper", yref: "paper", x: 0.05, y: 0.96, xanchor: "left", yanchor: "top", text: `<b>(${key === "dpt" ? "a" : "b"})</b>`, showarrow: false, font: { size: 15, color: "#000" } }]),
      showlegend: true,
      legend: { x: 0.98, y: 0.02, xanchor: "right", yanchor: "bottom", bgcolor: "rgba(255,255,255,.92)", bordercolor: "#bbb", borderwidth: 1, font: { size: 12, color: "#000" } },
    };
    if (!RES[key]) layout.annotations.push({ text: `No ${key === "dpt" ? "DPT" : "V<sub>S</sub>"} data in the profile`, xref: "paper", yref: "paper", x: 0.5, y: 0.9, showarrow: false, bgcolor: "rgba(255,255,255,.9)", font: { size: 13, color: "#7a8494" } });
    Plotly.react(id, curveTraces(key, xr, yr), layout, Object.assign({}, CFG, { responsive: false }));
  }
}
function renderDepth() {
  const L = RES.layers, zU = (z) => fromSI("len", z), zmax = zU(Math.max(...L.map(r => r.to))) * 1.02, gwtU = zU(INP.gwt);
  const bounds = [...new Set(L.flatMap(r => [r.from, r.to]))].map(zU);
  const shapes = bounds.map(z => ({ type: "line", xref: "paper", x0: 0, x1: 1, y0: z, y1: z, line: { color: "#e2e6ec", width: 1 } }))
    .concat([{ type: "line", xref: "paper", x0: 0, x1: 1, y0: gwtU, y1: gwtU, line: { color: "#2468a8", width: 1.4, dash: "dash" } }]);
  const gwtNote = [{ xref: "paper", x: 0.98, y: gwtU, xanchor: "right", yanchor: "bottom", text: "GWT", showarrow: false, font: { size: 10, color: "#2468a8" } }];
  // critical layer of each model: shaded band over its depth range, labelled at the left edge
  const critD = RES.dpt && RES.dpt.crit, critV = RES.vs && RES.vs.crit;
  const bands = [];
  if (critD && critV && critD.idx === critV.idx) bands.push({ r: critD, txt: "★ Critical (DPT, V<sub>S</sub>)", fill: "rgba(245,197,24,0.28)", col: "#8a6d00" });
  else {
    if (critD) bands.push({ r: critD, txt: "★ Critical (DPT)", fill: "rgba(192,57,43,0.13)", col: "#c0392b" });
    if (critV) bands.push({ r: critV, txt: "★ Critical (V<sub>S</sub>)", fill: "rgba(36,104,168,0.13)", col: "#2468a8" });
  }
  bands.forEach(b => {
    const top = Math.max(b.r.from, INP.gwt);   // the critical layer is the submerged part only: band starts at the GWT
    shapes.unshift({ type: "rect", xref: "paper", x0: 0, x1: 1, y0: zU(top), y1: zU(b.r.to), fillcolor: b.fill, line: { width: 0 }, layer: "below" });
    gwtNote.push({ xref: "paper", x: 0.02, y: zU(top), xanchor: "left", yanchor: "top", text: `<b>${b.txt}</b>`, showarrow: false, font: { size: 10, color: b.col } });
  });
  const critIdx = { dpt: critD ? critD.idx : null, vs: critV ? critV.idx : null };
  const yax = ax(`Depth (${U("len")})`, { range: [zmax, 0] });
  const base = (title, xt, extra) => ({ title: { text: title, font: { size: 13 }, x: 0.02, xanchor: "left" }, font: FONT, paper_bgcolor: "#fff", plot_bgcolor: "#fff", hovermode: "closest",
    margin: { l: 52, r: 12, t: 36, b: 96 }, xaxis: ax(xt, extra), yaxis: yax, shapes, annotations: gwtNote,
    showlegend: true, legend: { orientation: "h", x: 0, xanchor: "left", y: -0.16, yanchor: "top", font: { size: 10.5 } } });
  const ser = (key, f) => { const P = L.filter(r => r[key]); return { y: P.map(r => zU(r.z)), x: P.map(r => f(r)), idx: P.map(r => r.idx) }; };
  const DCOL = "#c0392b", VCOL = "#2468a8";
  // critical-layer points: drawn again on top, larger with a gold outline (key: "dpt", "vs" or "both" for the CSR series)
  const isCrit = (key, i) => (key === "both" ? i === critIdx.dpt || i === critIdx.vs : i === critIdx[key]);
  const withCrit = (list) => list.concat(list.filter(t => t._key).map(t => {
    const k = t.y.map((_, j) => j).filter(j => isCrit(t._key, t._idx[j]));
    return Object.assign({ x: k.map(j => t.x[j]), y: k.map(j => t.y[j]), mode: "markers", showlegend: false, hoverinfo: "skip",
      marker: { color: t.marker.color, size: 14, symbol: t.marker.symbol, line: { color: "#f5c518", width: 2.5 } } }, t.xaxis ? { xaxis: t.xaxis } : {});
  }));
  const tr = (s, name, col, sym, axis, dash, key) => Object.assign({ x: s.x, y: s.y, _key: key, _idx: s.idx, text: s.idx.map(i => "Layer " + i + (isCrit(key, i) ? " (critical)" : "")), name, mode: "markers",
    marker: { color: col, size: 9, symbol: sym, line: { color: "#1a1a1a", width: 0.8 } }, hovertemplate: "%{text}<br>z = %{y:.2f} " + U("len") + "<br>%{x:.3f}<extra>" + name + "</extra>" }, axis ? { xaxis: axis } : {});
  // resistance (two x axes)
  const d = ser("dpt", r => r.dpt.x), v = ser("vs", r => fromSI("vel", r.vs.x));
  const l1 = base("Corrected resistance", "DPT-N<sub>1,90</sub>", { rangemode: "tozero", color: DCOL });
  l1.xaxis2 = ax(`V<sub>S1</sub> (${U("vel")})`, { overlaying: "x", side: "top", rangemode: "tozero", color: VCOL, mirror: false, showgrid: false });
  l1.margin.t = 78; l1.title.y = 0.985; l1.title.yanchor = "top";
  Plotly.react("dRes", withCrit([tr(d, "N<sub>1,90</sub>", DCOL, "circle", null, null, "dpt"), tr(v, "V<sub>S1</sub>", VCOL, "square", "x2", null, "vs")]), l1, CFG);
  // CSR and CRR
  const csr = { y: L.filter(r => r.ok).map(r => zU(r.z)), x: L.filter(r => r.ok).map(r => r.csr), idx: L.filter(r => r.ok).map(r => r.idx) };
  Plotly.react("dCsr", withCrit([tr(csr, "CSR", "#14283f", "diamond", null, null, "both"), tr(ser("dpt", r => r.dpt.crr50), "CRR<sub>50%</sub> DPT", DCOL, "circle", null, "dot", "dpt"), tr(ser("vs", r => r.vs.crr50), "CRR<sub>50%</sub> V<sub>S</sub>", VCOL, "square", null, "dot", "vs")]),
    base("CSR and CRR", "CSR, CRR", { rangemode: "tozero" }), CFG);
  // PL
  const lp = base("Probability of liquefaction", "P<sub>L</sub>", { range: [-0.04, 1.04], tickvals: [0, 0.25, 0.5, 0.75, 1], tickformat: ".0%" });
  lp.shapes = shapes.concat([{ type: "line", x0: 0.5, x1: 0.5, yref: "paper", y0: 0, y1: 1, line: { color: "#7a8494", width: 1, dash: "dot" } }]);
  Plotly.react("dPl", withCrit([tr(ser("dpt", r => r.dpt.pli), "DPT", DCOL, "circle", null, null, "dpt"), tr(ser("vs", r => r.vs.pli), "V<sub>S</sub>", VCOL, "square", null, null, "vs")]), lp, CFG);
  // FS
  const fsAll = L.flatMap(r => [r.dpt && r.dpt.fs, r.vs && r.vs.fs]).filter(isNum);
  const lf = base("Factor of safety", "FS = CRR<sub>50%</sub> / CSR", { range: [0, Math.min(4, Math.max(2, ...fsAll) * 1.08)] });
  lf.shapes = shapes.concat([{ type: "line", x0: 1, x1: 1, yref: "paper", y0: 0, y1: 1, line: { color: "#7a8494", width: 1, dash: "dot" } }]);
  Plotly.react("dFs", withCrit([tr(ser("dpt", r => r.dpt.fs), "DPT", DCOL, "circle", null, null, "dpt"), tr(ser("vs", r => r.vs.fs), "V<sub>S</sub>", VCOL, "square", null, null, "vs")]), lf, CFG);
}
let activeTab = "curves";
function renderPlots() { if (activeTab === "curves") renderCurves(); else if (activeTab === "depth") renderDepth(); }
$("tabs").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-tab]"); if (!b) return;
  activeTab = b.dataset.tab;
  document.querySelectorAll("#tabs button").forEach(x => x.classList.toggle("on", x === b));
  document.querySelectorAll(".tabpane").forEach(p => p.classList.toggle("on", p.id === "tab-" + activeTab));
  if (RES) renderPlots();
});
["showBars", "showCases", "showContours"].forEach(id => $(id).addEventListener("change", () => RES && renderCurves()));
window.addEventListener("resize", () => {
  clearTimeout(window.__rz); window.__rz = setTimeout(() => { if (!RES) return; if (activeTab === "curves") renderCurves(); else document.querySelectorAll(".tabpane.on .plot").forEach(p => p.data && Plotly.Plots.resize(p)); }, 150);
});

/* ================= inputs, examples, JSON ================= */
Object.values(INPUT_IDS).forEach(id => $(id).addEventListener("input", schedule));
Object.values(INPUT_IDS).forEach(id => $(id).addEventListener("change", schedule));
function flash(b, t) { const o = b.textContent; b.textContent = t; b.disabled = true; setTimeout(() => { b.textContent = o; b.disabled = false; }, 1600); }

/* o and the layers of loadState hold SI values; they are shown in the current units */
const showSI = (q, v) => (isNum(v) ? String(+fromSI(q, v).toFixed(TYPED_DIGITS[q])) : v);
function setInputs(o) {
  const set = (id, v) => { $(id).value = v === null || v === undefined ? "" : v; };
  set("iMw", o.mw); set("iPga", o.pga); set("iGwt", showSI("len", o.gwt)); set("iVs12", showSI("vel", o.vs12));
  set("iPl", o.pl ?? 50); set("iEr", o.er ?? 90);
}
function setProject(p) { Object.entries(PROJECT_IDS).forEach(([k, id]) => ($(id).value = (p && p[k]) || "")); }
function loadState(s) {
  if (s.units && UNITS[s.units] && s.units !== unitSys) { unitSys = s.units; $("iUnits").value = unitSys; setUnitFormat(); }
  setInputs(s.inp || {}); setProject(s.project || {});
  layers = (s.layers || []).map(l => { const o = blankLayer(); LAYER_KEYS.forEach(k => { const v = l[k]; o[k] = v === null || v === undefined ? "" : String(LAYER_Q[k] && isNum(v) ? showSI(LAYER_Q[k], v) : v); }); return o; });
  if (!layers.length) layers.push(blankLayer(0));
  renderProfile();
  updateCritSelects(readLayers());
  $("iCritDPT").value = (s.inp && s.inp.critDPT) || "auto"; if (!$("iCritDPT").value) $("iCritDPT").value = "auto";
  $("iCritVS").value = (s.inp && s.inp.critVS) || "auto"; if (!$("iCritVS").value) $("iCritVS").value = "auto";
  recompute();
}
function currentState() {
  const g = (id) => $(id).value;
  return {
    tool: "Gravel Liquefaction Tool", version: "1.1.0", saved: new Date().toISOString(), units: unitSys,
    note: "All values in SI (m, kN/m3, m/s, kPa; D50 in mm); 'units' is only the display choice.",
    inp: { mw: num(g("iMw")), pga: num(g("iPga")), gwt: rnd(toSI("len", num(g("iGwt"))), 3), vs12: rnd(toSI("vel", num(g("iVs12"))), 1), pl: num(g("iPl")), er: num(g("iEr")), critDPT: g("iCritDPT"), critVS: g("iCritVS") },
    project: Object.fromEntries(Object.entries(PROJECT_IDS).map(([k, id]) => [k, $(id).value])),
    layers: layers.map(l => Object.fromEntries(LAYER_KEYS.map(k => [k, TEXT_KEYS.has(k) ? l[k] : (LAYER_Q[k] ? rnd(toSI(LAYER_Q[k], num(l[k])), TYPED_DIGITS[LAYER_Q[k]]) : num(l[k]))]))),
  };
}
document.querySelectorAll("[data-example]").forEach(b => b.addEventListener("click", () => {
  const ex = JSON.parse(JSON.stringify(EXAMPLES[b.dataset.example]));
  ex.project.date = new Date().toISOString().slice(0, 10);
  loadState(ex);
}));
$("saveJson").addEventListener("click", () => {
  const s = currentState();
  saveBlob(fileStem() + "_inputs.json", new Blob([JSON.stringify(s, null, 2)], { type: "application/json" }));
});
$("clearAll").addEventListener("click", () => { loadState({ units: unitSys, inp: { mw: 7.5, pga: 0.3, gwt: 1.5, vs12: null, pl: 50, er: 90 }, project: {}, layers: [] }); });
Object.values(PROJECT_IDS).forEach(id => $(id).addEventListener("input", () => {}));
$("resetSizes").addEventListener("click", (e) => { e.preventDefault(); if (window.toolResetSizes) window.toolResetSizes(); });

/* ================= helpers ================= */
function esc(s) { return String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }
function pct(v) { if (!isNum(v)) return "–"; const p = v * 100; return p >= 99.95 ? ">99.9%" : p < 0.05 ? "<0.1%" : (p < 1 || p > 99 ? p.toFixed(1) : p.toFixed(0)) + "%"; }
function rnd(v, n) { return isNum(v) ? +v.toFixed(n) : v; }
function range(a, b, s) { const o = []; for (let x = a; x <= b + 1e-9; x += s) o.push(+x.toFixed(6)); return o; }
function fileStem() {
  const p = ($("pProject").value + " " + $("pSite").value).trim().replace(/[^\w\-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60);
  return p || "gravel_liquefaction";
}
function saveBlob(name, blob) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }

/* start with one empty layer */
$("pDate").value = new Date().toISOString().slice(0, 10);
layers = [blankLayer(0)];
$("iUnits").value = "si"; setUnitFormat();
renderProfile(); recompute();
