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
- **API 650 §5.6.3.2 one-foot method** shell course thickness, hydrostatic-test check, Table 5.6a
  minimum thickness, standard mill plate selection, corrosion allowance.
- Bottom, annular ring (width from Table 5.4 practice), roof plate and roof structure design.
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
- **Rim seals**: primary and secondary, lengths, gap, material.
- **Weld plan**: joint-by-joint register, lengths, passes, consumables, man-hours, WPS/PQR list and NDT
  scope (RT/UT/PT/MT/vacuum box).
- **ITP** (27 activities with hold/witness points) and **QC / testing plan** (20 tests with acceptance
  criteria).
- **Construction methodology / method statement** (12 sections) with erection method selected from
  geometry.
- **CPM programme**: 21 activities with durations derived from quantities, forward/backward pass, float,
  critical path, calendar dates, Gantt and resource peaks.
- **Plate layouts**: shell (per course, staggered 1/3 joints), bottom, annular, roof — with plate
  schedules and developed dimensions.
- **Drawings (SVG)**: elevation, plan, shell layout, bottom/annular layout, roof layout, foundation
  section, bund, foam schematic, CP/leak schematic, weld map, Gantt.
- **3D model**: parametric, orbit/zoom, no external library.
- **BOQ** with editable unit rates, group totals, contingency, tax and cost per m³.
- **Optimised BOQ**: 55 full re-designs across H/D ratio and plate width; ranks by total installed cost
  and applies the optimum in one click.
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
3. Review **Design** (compliance checks), **Shell design** (course-by-course calculation), **Roof &
   bottom**, **Plate layouts**, **Drawings** and the **3D model**.
4. Review **Fire / CP / leak**, **Weld plan**, **ITP & QC**, **Methodology** and **Schedule**.
5. Edit rates in the **BOQ** (press Enter after each edit) and check **Optimised BOQ** for a cheaper
   geometry; click *Apply* to load it.
6. **Report** prints the full design basis, calculations, drawings, BOQ, ITP, method statement and
   schedule to PDF. **JSON** exports the design; the BOQ tab exports CSV.
7. **Save** stores the project in the browser; the dropdown reloads it later.

---

## 5. Engineering basis & assumptions

| Item | Basis |
| --- | --- |
| Shell thickness | API 650 §5.6.3.2 one-foot method: `t = 4.9·D·(H−0.3)·G/Sd + CA`; test `t = 4.9·D·(H−0.3)/St + CA` |
| Allowable stresses | API 650 Table 5.2a values for A283-C, A36, A516-60/65/70, A573-58, 304L, 316L — **verify against the edition in force** |
| Minimum thickness | API 650 Table 5.6a by diameter, plus corrosion allowance |
| Bottom / annular | API 650 §5.4 and §5.5 / Table 5.4 practice, 50 mm projection outside the shell |
| Roof | API 650 §5.10 and Appendix G; minimum 4.8 mm + CA, structural kg/m² allowances |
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
  engine/index.js          orchestration + optimiser
  render/drawings.js       all engineering drawings as SVG
  render/view3d.js         canvas 3D viewer
  ui/app.js                state, inputs, tabs, storage, exports
  ui/views.js              the 15 workspace tabs
  ui/print.js              report / drawing set / BOQ print documents
desktop/main.js            desktop launcher (serves the embedded app)
desktop/build.js           one-command Windows build
tools/serve.js             dev static server
scripts/selftest.js        engine regression checks
scripts/print-test.js      print generator checks
.github/workflows/pages.yml
```

---

## 7. Extending

- **Add a product**: append an object to `FLUIDS` in `src/data/fluids.js`.
- **Add a material**: append to `MATERIALS` with `Sd`/`St`/`Fy` from API 650 Table 5.2a.
- **Change default rates**: `RATES` in `src/data/standards.js` (INR base) — or edit individual BOQ lines
  in the app (stored per project).
- **Change NDT or foam defaults**: sidebar inputs, or `NDT_DEFAULTS` in `standards.js`.
- The engine is pure functions (`computeDesign(input) → design object`), so it can be called from Node,
  Bun or a build script to batch-generate tank packages.

---

## 8. Checks

```bash
bun scripts/selftest.js     # 5 tank types, override behaviour, optimiser
bun scripts/print-test.js   # report / drawing set / BOQ generation for every type
```

---

## 9. License

MIT. Engineering output is provided as-is for preliminary design and estimating; the user remains
responsible for code compliance, third-party review and construction safety.
