/* Gravel Liquefaction Tool – import of inputs from JSON (saved by the tool or the JSON template)
   or from Excel/CSV (the Excel template: "Site" and "Layers" sheets; a CSV is read as the Layers sheet).
   Excel files are read with SheetJS (vendor/xlsx.mini.min.js, Apache-2.0) in the browser.
   Uses loadState, currentState, LAYER_KEYS, esc and $ from app.js. */
"use strict";

/* header aliases → layer keys (headers are compared in lower case without spaces or symbols) */
const LAYER_ALIASES = {
  from: ["from", "top", "fromm", "depthtop", "topm", "ztop"],
  to: ["to", "bottom", "tom", "depthbottom", "bottomm", "zbottom", "bot"],
  desc: ["description", "desc", "soil", "soildescription", "uscs"],
  gAbove: ["unitweightabovegwt", "gammaabove", "γabove", "gabove", "unitweightabove", "gammaabovegwt"],
  gBelow: ["unitweightbelowgwt", "gammabelow", "γbelow", "gbelow", "unitweightbelow", "gammabelowgwt"],
  d50: ["d50", "d50mm"],
  gc: ["gc", "gravelcontent", "gravel"],
  fc: ["fc", "finescontent", "fines"],
  pi: ["pi", "plasticityindex", "pipct"],
  zEval: ["evaldepth", "evaluationdepth", "zeval", "depth", "testdepth"],
  nField: ["dptnfield", "nfield", "dptn", "dpt", "dptblowcount", "n120"],
  vs: ["vs", "vsfield", "shearwavevelocity", "vsms"],
  csrUser: ["csroverride", "csr", "csruser"],
};
const SITE_ALIASES = {
  project: ["project"], site: ["siteboring", "site", "boring", "borehole"], by: ["preparedby", "by", "author"],
  date: ["date"], notes: ["notes", "note", "comments"],
  mw: ["mw", "magnitude", "momentmagnitude"], pga: ["pgarotd50", "pga", "pgag", "amax"],
  gwt: ["gwtdepth", "gwt", "watertable", "groundwatertable", "depthtogwt"],
  vs12: ["vs12m", "vs12"],
  units: ["units", "unitsystem"],
  pl: ["plforcrr", "pl", "probability"], er: ["dptenergyratioer", "dptenergyratio", "er", "energyratio"],
};
const norm = (s) => String(s ?? "").toLowerCase().replace(/\(.*?\)/g, "").replace(/[^a-z0-9γ]/g, "");
function aliasLookup(table, header) {
  const h = norm(header); if (!h) return null;
  for (const [k, list] of Object.entries(table)) if (list.includes(h)) return k;
  return null;
}
const toNum = (v) => { if (v === null || v === undefined || v === "") return null; const x = typeof v === "number" ? v : Number(String(v).replace(",", ".").trim()); return isFinite(x) ? x : null; };
function toDate(v) {
  if (v instanceof Date && !isNaN(v)) return v.toISOString().slice(0, 10);
  if (typeof v === "number" && v > 20000 && v < 80000) return new Date(Math.round((v - 25569) * 86400000)).toISOString().slice(0, 10);   // Excel serial
  return v ? String(v) : "";
}

/* ---------- JSON ---------- */
function stateFromJSON(obj) {
  if (!obj || typeof obj !== "object") throw new Error("the file is not a JSON object");
  if (!Array.isArray(obj.layers)) throw new Error('no "layers" list found');
  const s = { inp: obj.inp || {}, project: obj.project || {}, layers: obj.layers, units: obj.units };
  s.layers = s.layers.map(l => { const o = {}; for (const [k, v] of Object.entries(l || {})) { const key = LAYER_KEYS.includes(k) ? k : aliasLookup(LAYER_ALIASES, k); if (key) o[key] = v; } return o; });
  return s;
}

/* ---------- Excel / CSV ---------- */
function stateFromWorkbook(wb) {
  const sheets = wb.SheetNames;
  const rows = (name) => XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: null, blankrows: false });
  const findSheet = (re) => sheets.find(n => re.test(n));
  // layers: the "Layers" sheet, or the first sheet whose first row has From and To headers
  let lname = findSheet(/layer|profile|soil/i);
  if (!lname) lname = sheets.find(n => { const r = rows(n)[0] || []; const ks = r.map(h => aliasLookup(LAYER_ALIASES, h)); return ks.includes("from") && ks.includes("to"); });
  if (!lname) throw new Error('no "Layers" sheet with From and To columns found');
  const L = rows(lname);
  let hi = L.findIndex(r => { const ks = (r || []).map(h => aliasLookup(LAYER_ALIASES, h)); return ks.includes("from") && ks.includes("to"); });
  if (hi < 0) throw new Error(`sheet "${lname}" has no From and To columns`);
  const map = L[hi].map(h => aliasLookup(LAYER_ALIASES, h));
  const layers = [];
  for (const r of L.slice(hi + 1)) {
    if (!r) continue;
    const o = {}; map.forEach((k, j) => { if (k) o[k] = k === "desc" ? (r[j] ?? "") : toNum(r[j]); });
    if (o.from === null && o.to === null) continue;   // units row or empty row
    layers.push(o);
  }
  if (!layers.length) throw new Error(`no layers found in sheet "${lname}"`);
  // site inputs: "Site" sheet with Parameter | Value | Unit | Notes | key
  const inp = {}, project = {};
  const sname = findSheet(/site|input|earthquake|general/i);
  if (sname && sname !== lname) {
    const S = rows(sname), head = (S[0] || []).map(norm);
    const kCol = head.indexOf("key"), vCol = Math.max(1, head.indexOf("value"));
    for (const r of S.slice(1)) {
      if (!r) continue;
      const key = (kCol >= 0 && r[kCol] && SITE_ALIASES[r[kCol]] ? r[kCol] : null) || aliasLookup(SITE_ALIASES, r[0]);
      if (!key) continue;
      const v = r[vCol];
      if (["project", "site", "by", "notes"].includes(key)) project[key] = v ?? "";
      else if (key === "date") project.date = toDate(v);
      else if (key === "units") inp.units = /imp|ft|us/i.test(String(v)) ? "imp" : "si";
      else inp[key] = toNum(v);
    }
  }
  return { inp, project, layers, _sheets: { layers: lname, site: sname || null } };
}

/* ---------- entry point ---------- */
async function importFile(file) {
  const name = file.name, ext = name.split(".").pop().toLowerCase();
  let s;
  if (ext === "json") s = stateFromJSON(JSON.parse(await file.text()));
  else if (["xlsx", "xlsm", "xls", "csv", "ods"].includes(ext)) {
    if (typeof XLSX === "undefined") throw new Error("the Excel reader did not load");
    const wb = ext === "csv" ? XLSX.read(await file.text(), { type: "string", raw: true }) : XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: "array", cellDates: true });
    s = stateFromWorkbook(wb);
  } else throw new Error("use a .json, .xlsx or .csv file");
  // keep current site inputs that the file does not give
  const cur = currentState();
  // Excel/CSV: values in SI unless the Site sheet says Imperial (units row); JSON files always hold SI values
  // the display keeps the current units, except for a JSON file saved with a unit choice
  const units = s.units || cur.units;
  if (s.inp && s.inp.units) { if (s.inp.units === "imp") toSIFromImperial(s); delete s.inp.units; }
  const merged = { units, inp: Object.assign({}, cur.inp, dropNulls(s.inp)), project: Object.assign({}, cur.project, s.project), layers: s.layers };
  loadState(merged);
  importNote(`Imported ${s.layers.length} layer${s.layers.length > 1 ? "s" : ""} from ${name}.`, false);
}
/* an Excel sheet declared Imperial: convert its values to SI (loadState takes SI) */
function toSIFromImperial(s) {
  const f = { len: 0.3048, gam: 0.157087, vel: 0.3048 };
  for (const l of s.layers) for (const [k, q] of Object.entries(LAYER_Q)) if (isNum(l[k])) l[k] = +(l[k] * f[q]).toFixed(4);
  if (isNum(s.inp.gwt)) s.inp.gwt = +(s.inp.gwt * f.len).toFixed(4);
  if (isNum(s.inp.vs12)) s.inp.vs12 = +(s.inp.vs12 * f.vel).toFixed(4);
}
function dropNulls(o) { const r = {}; for (const [k, v] of Object.entries(o || {})) if (v !== null && v !== undefined && v !== "") r[k] = v; return r; }
function importNote(t, err) {
  const el = $("importMsg"); el.textContent = t; el.className = "imp-msg " + (err ? "err" : "ok"); el.hidden = false;
  clearTimeout(importNote.t); importNote.t = setTimeout(() => (el.hidden = true), err ? 9000 : 4000);
}
async function handleFiles(files) {
  const f = files && files[0]; if (!f) return;
  try { await importFile(f); } catch (e) { console.error(e); importNote(`Could not import ${f.name}: ${e.message}.`, true); }
}

$("importFile").addEventListener("change", async (e) => { await handleFiles(e.target.files); e.target.value = ""; });
const drop = $("importDrop");
["dragenter", "dragover"].forEach(ev => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); }));
["dragleave", "drop"].forEach(ev => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
drop.addEventListener("drop", (e) => handleFiles(e.dataTransfer.files));
