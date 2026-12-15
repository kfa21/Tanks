# TankForge — Storage Tank Design, Estimation & Construction Suite

A complete design, estimating and construction-engineering package for atmospheric storage tanks used in
the oil & gas, petrochemical, water and process industries — delivered as a **zero-dependency web app
(GitHub Pages ready)** and a **standalone Windows 10/11 executable**.

Pick the product and the volume; TankForge sizes the tank, designs every component, prices it, lays out
the plates, draws it, writes the inspection plan and the method statement, and produces a print-ready
design report.

---

## 1. What it designs

### Tank configurations
| Type | Description |
| --- | --- |
| Fixed roof — cone | Supported / self-supporting cone roof on rafters and columns |
| Fixed roof — dome | Self-supporting spherical dome (API 650 App. G) |
| Fixed roof — flat | Flat roof on structural framing with drainage slope |
| External floating roof | Single deck + pontoon, double rim seal, rolling ladder, roof drains |
| Internal floating roof — steel | Steel floating deck under a fixed roof |
| Internal floating roof — aluminium | Lightweight aluminium full-contact / pontoon deck |

### Design basis
- **Sizing from stored product + volume**: a 28-product database supplies relative density, storage
  temperature, flash point, vapour pressure, corrosivity, corrosion allowance, recommended tank type,
  lining philosophy, foam requirement and heating requirement.
- **Automatic geometry**: volume and H/D ratio set the diameter (rounded to standard tank sizes) and the
  number of shell courses for the selected plate width — with **manual override of diameter, shell
  height, liquid level, course height, plate length and material**.
- **Manual shell course schedule**: override the number of courses and set the **width and thickness of
  every course** individually. Widths define the shell height, and each manual thickness is still checked
  against the one-foot method and the Table 5.6a minimum.
- **API 650 §5.6.3.2 one-foot method** shell course thickness, hydrostatic-test check, Table 5.6a
- **Shell release gate** a manual plate below the required thickness, or a course above the 60 mm plate stock cap, marks every output NOT FOR CONSTRUCTION and fails the shell release check
  minimum thickness, standard mill plate selection, corrosion allowance.
- Bottom, annular ring (width from Table 5.4 practice), roof plate and roof structure design, with
  **manual thickness override** for the bottom, annular and roof plates.
- **Annular ring on/off**: switch the ring off to use sketch plates at the shell junction (normal for
  small-diameter tanks), and the app states its own recommendation from diameter, bottom-course
  thickness, product density and H/D, with a one-click *Use the recommendation*.
- Wind overturning / shell stability screening and **API 650 Appendix E seismic screening** with anchor
  bolt sizing.
- **Ringwall foundation (API 650 App. B)** with concrete, rebar, formwork, sand and bituminous layers,
  bearing-pressure check and settlement monitoring.
- **Bund / dyke** sized to 110 % of the largest tank with wall, lining, sump and drainage.
- **Foam / firefighting** (NFPA 11): sub-surface, top-surface or rim-seal application, concentrate stock,
  pourers, monitors, cooling water, hydrants, ring main and storage.
- **Cathodic protection** (API RP 651/652): current demand, anode count, rectifier rating, groundbed
  resistance, test points.
- **Leak detection & overfill protection** (API 2350): double bottom with interstitial sensors,
  monitoring wells, ATG and independent high-high switch.
- **Complete attachment register**: shell cleanout D-doors, shell and roof manways, process/utility/instrument nozzles,
  API 2000 vent and emergency-relief sizing, pressure and level instruments, roof and shell ladders, stairways,
  sumps, drain and overflow piping, heating coils/nozzles/traps/tracing, mixers, foam dam, guide poles and earthing.
- **Double-deck floating roof** (EFR-DD): two 5 mm decks on a 1.2 m rim with radial bulkheads and sealed
  compartments, checked for buoyancy; single-deck pontoon EFR remains available.
- **Roof selection linked to product**: vapour pressure, flash point and product group decide the
  recommended roof (double-deck EFR, single-deck EFR, IFR or fixed), with the selected roof verdict shown
  on the Roof tab and in the compliance checks.
- **Rim seals**: primary and secondary, lengths, gap, material.
- **Weld plan**: joint-by-joint register, lengths, passes, consumables, man-hours, WPS/PQR list and NDT
  scope (RT/UT/PT/MT/vacuum box).
- **ITP** (27 activities with hold/witness points) and **QC / testing plan** (20 tests with acceptance
  criteria).
- **Construction methodology / method statement** (12 sections) with an explicit **erection-method
  recommendation — plate-by-plate (bottom-to-top) or jacking (top-to-bottom)** — with the criteria, cost
  and programme impact, a manual method override, and **construction video links for the selected tank
  type and erection method** (external YouTube search; no video is hosted in the app).
- **CPM programme**: 21 activities with durations derived from quantities, forward/backward pass, float,
  critical path, calendar dates, Gantt and resource peaks.
- **Plate layouts**: shell (per course, staggered 1/3 joints), bottom, annular, roof — with plate
  schedules and developed dimensions.
- **Drawings (SVG)**: elevation, plan, shell layout, bottom/annular layout, roof layout, foundation
  section, bund, foam schematic, CP/leak schematic, weld map, Gantt. Nozzles, manways, D-doors, vents,
  hatches, sump, drain pipes, stairways and ladders are placed from the attachment register at their real
  sizes and elevations, with hidden (far-side) openings shown dashed.
- **3D model**: parametric, orbit/zoom, no external library — solid, edge, wireframe and X-ray display;
  three quality levels; foundation ringwall, bund wall/floor, scaled attachments and labels can be
  toggled; iso, front, side, top, tank-fit and full-fit views.
- **BOQ** with editable unit rates, group totals, contingency, tax and cost per m³, plus a discipline
  split (mechanical / civil / instrument / electrical) and **rate per tonne overall and for mechanical works
  only** (civil, electrical and instrumentation excluded).
- **Brought-out items (BOI) register**: vendor-supplied manways, vents, relief devices, instruments,
  seals, foam/CP/leak-detection equipment and other proprietary assemblies, with the shop-fabricated
  items listed separately.
- **Optimised BOQ**: 55 full re-designs across H/D ratio and plate width; ranks by total installed cost
  and applies the optimum in one click.
- **AI document reader** (local model, no external AI service): reads the text layer of a PDF datasheet or
  specification, labels each line and extracts product, tank type, capacity, diameter, height, material,
  corrosion allowance, wind and insulation, then applies them to the design in one click.
- **Design basis report** and 19-document deliverable register, printable to PDF.

---

## 2. Run the web app

The app is plain ES modules — no build step, no dependencies.

```bash
bun tools/serve.js 5173        # or: bun run serve
# open http://127.0.0.1:5173/
```

Any static server works (`python -m http.server`, `npx serve`, IIS, nginx). Opening `index.html`
directly from disk will not work because browsers block ES modules on `file://` — use the desktop app or
a server.

Saved projects stay in the browser. To keep them in your own account and open them on another PC, follow
[SETUP.md](SETUP.md) — it is optional, and the app works offline without it.

### Publish on GitHub Pages

The repository includes `.github/workflows/pages.yml`, which stages `index.html`, `assets/`, `src/` and
`.nojekyll` and deploys them with the official Pages actions.

1. Push this project to `https://github.com/kfa21/Tanks`.
2. Repository **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Push to `main` (or run the workflow manually). The site appears at
   `https://kfa21.github.io/Tanks/`.

`.nojekyll` is included so that files are served verbatim.

---

## 3. Build the Windows 10/11 application

The desktop build inlines the whole app into a single HTML payload, embeds it, and compiles a
self-contained `.exe` (no installer, no Node/Bun on the target machine).

```bash
bun desktop/build.js           # or: bun run build:desktop
# -> dist/TankForge.exe
```

Run `dist/TankForge.exe`. It starts a loopback-only server on `127.0.0.1` (first free port from 4571),
opens a chromeless Edge/Chrome window when available (falling back to the default browser) and stops when
the console window is closed. Options:

```bash
TankForge.exe --no-open 4600   # do not open a browser, use a specific port
```

Data stays on the machine: saved projects live in the browser's `localStorage`, exports are downloaded
as JSON/CSV. Nothing is sent anywhere.

> The exe is a portable single file (~85 MB because it embeds the Bun runtime). Copy it to any Windows 10
> or 11 x64 machine. To produce it on another OS: `bun build --compile --target=bun-windows-x64 ...`.

---

## 4. How to use it

1. **Product & tank** — choose the stored product (this sets density, corrosion allowance, freeboard and a
   recommended tank type), the configuration and the required working volume in m³.
2. **H/D ratio** — drag to explore; the diameter snaps to standard sizes and the shell height follows the
   course height. Enter a diameter and/or height in **Geometry overrides** to fix the geometry instead.
3. Review **Design** (compliance checks), **Shell design** (course-by-course calculation, manual course
   schedule, per-course thickness), **Roof & bottom** (plate thickness overrides, annular ring on/off and
   its recommendation), **Plate layouts**, **Drawings** and the **3D model**.
4. Review **Fire / CP / leak**, **Weld plan**, **ITP & QC**, **Methodology** and **Schedule**. In **Fire / CP / leak**,
   choose the **Simplified** or **Full** scope for cathodic protection and for leak detection. Simplified is the
   default and keeps the maintenance round short. Full adds test stations with reference electrodes, more
   sensors, two sumps, four wells and more maintenance rows, and the BOQ and printed proposal follow the choice.
5. **Payment plan** sets the seven payment milestones and the retention hold. It shows what the client
   pays before dispatch and how much of the material cost that covers. Edit the retention % to see the
   hold and the net contract. The same plan prints in the proposal.
6. **Transport plan** sets the prefabrication city and the construction city (around 140 major cities).
   It computes the road or sea distance, transit time, freight, port handling, customs clearance, duty,
   cargo insurance, export documentation and the site delivery. Duty follows the route: GCC to GCC is
   duty free, other origins pay the destination duty. The estimate is separate from the quoted price.
7. **Automation** lists the robotics and automation measures for the site works, with the man-hours and
   programme days each one removes. Tick a measure, or use the recommended set. The tab shows the site
   manpower, programme, spend, savings and payback.
8. Edit rates in the **BOQ** (press Enter after each edit) and check **Optimised BOQ** for a cheaper
   geometry; click *Apply* to load it.
9. **Report** prints the full design basis, calculations, drawings, BOQ, ITP, method statement and
   schedule to PDF. **JSON** exports the design; the BOQ tab exports CSV.
10. **Save** stores the project in the browser; the dropdown reloads it later.

### AI document reader

The **AI reader** tab reads a PDF datasheet (or pasted text) and proposes design values. Nothing is
uploaded and no Gemini/OpenAI/remote model is called: a small classifier trained inside this repository
labels each line, and deterministic parsers pull the value and convert the unit (mm → m, m/s → km/h,
litres → m³, bar → kPa).

| Part | Where |
| --- | --- |
| PDF text layer | `src/ai/pdf.js` — inflates FlateDecode streams with `DecompressionStream`, walks `BT/ET`, `Tm/Td`, `Tj/TJ` operators and decodes subset fonts through their ToUnicode CMaps (1- and 2-byte codes). Glyph-spaced drawing text is rejoined. Scanned image PDFs have no text layer, so the UI asks for paste instead of guessing. |
| Classifier | `src/ai/features.js` + `src/ai/model.js` — 24 classes over hashed word/prefix/unit/bigram features |
| Weights | `src/ai/model.json` (3,600 weights, 48 kB) and the bundled copy `src/ai/weights.js` |
| Training | `src/ai/corpus.js` — 362 datasheet-style lines; `scripts/train-ai.js` fits a softmax logistic regression and reports 5-fold cross-validation accuracy (currently 89.5 %) |
| Extraction | `src/ai/extract.js` — field parsers, confidence scoring, apply-to-design, document Q&A |

Retrain after changing the corpus, then commit the regenerated weights:

```bash
bun run train:ai      # writes src/ai/model.json + src/ai/weights.js
bun run test:ai       # PDF (plain, FlateDecode, ToUnicode), extraction, apply, Q&A checks
```

The runtime tries `./src/ai/model.json` first, then
`https://raw.githubusercontent.com/kfa21/Tanks/main/src/ai/model.json`, and falls back to the bundled
weights, so a retrained model can be published by pushing the JSON alone.

---

## 5. Engineering basis & assumptions

| Item | Basis |
| --- | --- |
| Shell thickness | API 650 §5.6.3.2 one-foot method: `t = 4.9·D·(H−0.3)·G/Sd + CA`; test `t = 4.9·D·(H−0.3)/St`. §5.6.1.1: plate = greater of design + CA and test, and not less than Table 5.6a |
| Allowable stresses | API 650 14th edition Table 5.2a (metric grades) for A283-C, A36, A516-60/65/70 and A573-58; Annex S Table S.2a for 304L and 316L at the design metal temperature (40, 90, 150, 200, 260 °C, interpolated) — **verify against the edition in force** |
| Design metal temperature | Input in °C, 0 = auto (product temperature, not below 40 °C). Stainless Sd follows Table S.2a; above 260 °C Annex S does not apply. Carbon steel above 93 °C follows Annex M M.3.2: Sd = min(2/3 × Fy × factor, Table 5.2a Sd), factor from Table M.1a by yield band and temperature. St is not reduced. Above 260 °C Annex M does not apply and the package is held |
| Minimum thickness | API 650 Table 5.6a by diameter, plus corrosion allowance |
| Shell openings | API 650 §5.7.2 area replacement: A req = d × t, with t the greater of the design + CA and test thickness at the opening. A1 shell excess over one hole diameter, A2 neck wall less CA through the shell plus 4tn each side, A3 pad inside the ±d band. NPS 2 and smaller exempt. Pads are shell thickness (Table 5.7a), width rounded to 25 mm. Also checked: neck minimum (§5.7.6.4, Table 5.6a column 3 for pipe nozzles, Table 5.4a for 600/900 mm manholes), pad attaching weld strength (§5.7.2.6–5.7.2.8, 0.60 Sd shear on the throat) and weld spacing to shell seams (§5.7.3) |
| Bottom / annular | API 650 §5.4 and §5.5 / Table 5.4 practice, 50 mm projection outside the shell; §5.5.1 annular trigger tests the bottom-course material group (IV, IVA, V, VI) with the 160 / 171 MPa stress carve-out (S.3.1.3 for stainless); thickness from Table 5.1a (14th edition, checked), greater of the product and test cases per §5.5.3 |
| Roof | API 650 §5.10; fixed-roof plates 5 mm nominal + CA (§5.10.2.2, 4.8 mm only with purchaser approval per §5.3.5), floating decks 4.8 mm nominal (App. C.3.3.2); structural kg/m² allowances |
| Wind | `q = 0.613·V²`, Cf 0.7, overturning vs. dead-weight resisting moment |
| Seismic | Appendix E screening: Fa/Fv by site class, SDS/SD1, impulsive + convective base shear |
| Foundation | API 650 Appendix B ringwall; ring carries shell/roof, product carried by the subgrade |
| Bund | 110 % of tank capacity, wall ≤ 1.8 m (NFPA 30) |
| Foam | NFPA 11: 4.1 L/min/m² sub-surface/top surface; 12.2 L/min/m² rim seal |
| CP | 100 mA/m² internal water bottoms, 10 mA/m² external soil, 100 mV polarisation criterion |
| Weld metal | 60° V butt, 2 mm root, +15 % spatter; 1.35 kg/man-hour deposition |
| NDT | 10 % RT vertical, 5 % RT horizontal, 100 % UT T-joints, vacuum box on all bottom laps (all editable) |
| Programme | Calendar days excluding Sundays; productivities from tonnes, weld metres and concrete volumes |

**This is tender / preliminary-grade engineering.** Before construction, every value must be checked
against the governing code edition, the project specification, the geotechnical report, the fire
protection strategy and site-specific wind/seismic data. Seismic results are screening values only; a
detailed API 650 Appendix E analysis is required for high-seismic sites. Rates are parametric 2026
indicators, not quotations.

---

## 6. Project structure

```
index.html                 web entry point
assets/styles.css          UI theme
src/
  data/fluids.js           28 stored products with properties and recommendations
  data/standards.js        tank types, materials, plate sizes, soils, site classes, rates
  engine/core.js           sizing, API 650 shell, roof, bottom, wind/seismic, anchors, checks
  engine/systems.js        civil, bund, foam, CP, leak detection, seals, rate library
  engine/quantities.js     weights, appurtenances, BOQ, cost model
  engine/welding.js        joint register, consumables, man-hours, NDT, WPS
  engine/schedule.js       WBS, CPM, dates, Gantt data
  engine/layouts.js        shell/bottom/roof plate schedules
  engine/docs.js           design basis, ITP, QC plan, method statement, deliverables
  engine/commercial.js     payment milestones, transport costing, automation plan
  engine/index.js          orchestration + optimiser
  data/cities.js           major world cities for the transport plan
  render/drawings.js       all engineering drawings as SVG
  render/view3d.js         canvas 3D viewer
  ai/pdf.js                dependency-free PDF text-layer extraction
  ai/features.js           hashed feature extractor for the document model
  ai/model.js              model loader (repo / GitHub / bundled) and prediction
  ai/extract.js            field parsers, apply-to-design, document Q&A
  ai/corpus.js             labelled datasheet corpus
  ai/model.json            trained weights (served from the repository)
  ai/weights.js            same weights bundled for offline/desktop use
  ui/app.js                state, inputs, tabs, storage, exports
  ui/views.js              the workspace tabs
  ui/ai.js                 AI reader tab behaviour
  ui/print.js              report / drawing set / BOQ print documents
desktop/main.js            desktop launcher (serves the embedded app)
desktop/build.js           one-command Windows build
tools/serve.js             dev static server
scripts/selftest.js        engine regression checks
scripts/print-test.js      print generator checks
scripts/train-ai.js        trains the document model
scripts/ai-test.js         PDF reader / extraction checks
.github/workflows/pages.yml
```

---

## 7. Extending

- **Add a product**: append an object to `FLUIDS` in `src/data/fluids.js`.
- **Add a material**: append to `MATERIALS` with `Sd`/`St`/`Fy` from API 650 Table 5.2a.
- **Change default rates**: `RATES` in `src/data/standards.js` (INR base) — or edit individual BOQ lines
  in the app (stored per project).
- **Change NDT or foam defaults**: sidebar inputs, or `NDT_DEFAULTS` in `standards.js`.
- **Change payment milestones**: `MILESTONES` in `src/engine/commercial.js` — the Proposal tab, the
  commercial terms and the printed proposal all read that list.
- **Change transport rates**: `TRANSPORT_RATES` in `src/engine/commercial.js` (INR base per tonne or
  tonne-km).
- **Add a city**: append to `CITIES` in `src/data/cities.js` (coordinates, port, GCC flag, duty).
- **Change automation measures**: `MEASURES` in `src/engine/commercial.js` (man-hour share, days, cost
  and the applicability test).
- The engine is pure functions (`computeDesign(input) → design object`), so it can be called from Node,
  Bun or a build script to batch-generate tank packages.

---

## 8. Checks

```bash
bun scripts/selftest.js     # 5 tank types, override behaviour, optimiser
bun scripts/print-test.js   # report / drawing set / BOQ generation for every type
bun scripts/ai-test.js      # PDF text layer, field extraction, apply, document Q&A
bun scripts/train-ai.js     # retrain the document model (prints cross-validation accuracy)
```

---

## 9. License

MIT. Engineering output is provided as-is for preliminary design and estimating; the user remains
responsible for code compliance, third-party review and construction safety.
