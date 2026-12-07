# Gravel Liquefaction Triggering Tool

A static web tool for probabilistic liquefaction triggering assessment of gravelly soils from Dynamic Penetration Test (DPT) blow counts or shear wave velocity (V<sub>S</sub>), following:

> Cetin, K. O., Sahin, A., Zhou, Y.-G., and Xia, P. (2026). Probabilistic seismic liquefaction triggering assessment of gravelly soils. *Bulletin of Earthquake Engineering*, 24, 1259–1293. https://doi.org/10.1007/s10518-025-02348-x

The look and layout follow the CBT Tool (cbttoolngl.vercel.app). The workflow follows the CEA-26 SPT tool: earthquake and site inputs, a layered soil profile, per-layer results, triggering curves in the style of the paper figure, and Word/CSV reports. Everything runs in the browser; nothing is uploaded.

## What it does

- CSR from Eq. (4), with r<sub>d</sub> from Cetin and Seed (2004), Eq. 12, or a user value; optional CSR override per layer.
- DPT-N<sub>1,90</sub> (Eq. 1) and V<sub>S1</sub> (Eq. 2) at the test depth of each layer, with σ′v not taken below Pa/4 (C<sub>N</sub> ≤ 2.0); unit weights from Eq. (3) when blank.
- Layers that cross the water table with the test depth above it are normalized at the test depth and evaluated at the middle of their saturated part.
- P<sub>L</sub>, CRR at any P<sub>L</sub>, CRR at the reference conditions (Mw 7.5, 1 atm, D50 4.75 mm), and FS = CRR(50%)/CSR for every submerged layer with both models (Eqs. 8–13).
- Automatic or manual critical layer for each model (Auto skips GC < 20% and PI ≥ 15%).
- SI or Imperial units (ft, pcf, psf, ft/s); calculations are always in SI.
- Applicability checks (GC, FC, PI, database ranges) and the database representativeness probability (DRP) of Cetin et al. (2026, JGGE): Mahalanobis distance of (ln N1,90 or ln VS1, ln D50, ln CSR, ln σ′v, ln Mw) from the gravel database, χ² with 5 degrees of freedom.
- Plots: triggering curves redrawn after Fig. 5 (Table 4 case histories with ±1σ bars, P<sub>L</sub> curves from Eqs. 10–13) with the profile layers on top; depth profiles of resistance, CSR/CRR, P<sub>L</sub> and FS.
- Import: JSON (saved by the tool or `templates/Gravel_Liquefaction_Template.json`), Excel (`templates/Gravel_Liquefaction_Template.xlsx`, sheets *Site* and *Layers*), or CSV (layers only).
- Export: results CSV (zip with inputs and disclaimer), Word report (.docx, landscape A4), print/PDF, and saved inputs (JSON).

## Files

```
index.html            the tool
about.html            inputs, method, applicability, symbols, citation, license
css/style.css         shared stylesheet of the CBT Tool
css/gravel.css        additions for this tool
js/model.js           calculations (no DOM); testable in Node
js/data.js            Table 4 case histories and database statistics (generated from the paper)
js/app.js             interface, plots
js/import.js          JSON / Excel / CSV import
js/export.js          CSV zip, Word report, print
js/nav.js, resize.js  About menu and resizable boxes (from the CBT Tool)
templates/            Excel and JSON input templates
vendor/               Plotly.js 2.35.2 (MIT), SheetJS CE 0.18.5 (Apache-2.0)
```

## Run locally

```
python3 -m http.server 8000
```

then open http://localhost:8000. (Opening `index.html` directly from the disk also works, except for the paper figure in the Word report in some browsers.)

## Deploy on Vercel

Push the folder to a GitHub repository and import it in Vercel as a static site: framework preset *Other*, no build command, output directory `.` (the repository root). `vercel.json` sets only headers.

## Triggering-curve plots

The plots are redrawn after Fig. 5 of the paper from the case histories in `js/data.js` (Table 4 means and ±1σ) and the published model: P<sub>L</sub> curves from Eqs. (10)–(13) with σε = 0.216 (DPT) and 0.286 (V<sub>S</sub>). The published Fig. 5 is not used: its 5/20/80/95% curves are drawn with about 1.2 × σε, which does not match Eqs. (12)–(13) or the FS labels printed in the figure.

## License

BSD 3-Clause (see `LICENSE`).
