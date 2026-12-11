// Project documentation sets: design basis, ITP, QC/testing plan,
// construction methodology / method statement, deliverable register.
import { r2, recommendErection } from './core.js';

export function buildDocs(d) {
  const { geo, tt, mat, shell, bottom, roof, civil, bund, fire, cp, leak, seals, inspection, quantities, weld, boq, fluid, inp, anchor, loads } = d;
  const fixed = tt.fixed;

  const basis = [
    {
      h: '1. Scope of the package',
      p: [{
        fixed: `Design, engineering, estimation and construction package for one ${tt.name} storage tank, ${geo.D} m diameter x ${geo.H} m shell height, nominal capacity ${r2(geo.capacity, 0)} m3 for ${fluid.name}.`,
        floating: `Design, engineering, estimation and construction package for one ${tt.name} storage tank, ${geo.D} m diameter x ${geo.H} m shell height, nominal capacity ${r2(geo.capacity, 0)} m3 for ${fluid.name}.`,
      }[fixed ? 'fixed' : 'floating']],
    },
    {
      h: '2. Codes and standards',
      bullets: [
        'API 650 - Welded Tanks for Oil Storage (shell, bottom, roof, annular plates, wind and seismic appendices).',
        'API 653 - Tank Inspection, Repair, Alteration and Reconstruction (in-service and acceptance criteria).',
        'ASME BPVC Section IX - Welding, Brazing and Fusing Qualifications (WPS/PQR/welder qualification).',
        'AWS D1.1 - Structural Welding Code (roof framing, stairways, platforms).',
        'NFPA 11 - Low-, Medium- and High-Expansion Foam Systems; NFPA 30 - Flammable and Combustible Liquids Code.',
        'API 2350 - Overfill Protection for Storage Tanks in Petroleum Facilities.',
        'API RP 651 / RP 652 - Cathodic Protection of Aboveground Storage Tank Bottoms / Linings.',
        'ASCE 7 and API 650 Appendix E - wind and seismic loading (site-specific spectra to be confirmed).',
        'IS 803 / IS 456 / IS 1786 where Indian codes are invoked for civil works; local statutory rules govern.',
      ],
    },
    {
      h: '3. Design data',
      bullets: [
        `Stored product: ${fluid.name} (${fluid.group}), relative density G = ${inp.G}, storage temperature ${fluid.tempC} C, flash point ${fluid.flashC === null ? 'not applicable' : fluid.flashC + ' C'}, vapour pressure ${fluid.vpKPa} kPa.`,
        `Design liquid level: ${geo.liquidLevel} m (freeboard ${geo.freeboard} m), design head at base ${r2(loads.designPressure, 1)} kPa.`,
        `Corrosion allowance: ${inp.ca} mm on all product-wetted surfaces (${fluid.corr} corrosivity).`,
        `Shell material: ${mat.name} (Sd = ${mat.Sd} MPa, St = ${mat.St} MPa); shell plates in ${geo.nCourses} courses, maximum ${shell.maxT} mm.`,
        `Design wind speed: ${loads.wind.vKmh} km/h (${r2(loads.wind.q, 0)} Pa); seismic: Ss = ${loads.seismic.Ss}, S1 = ${loads.seismic.S1}, site class ${loads.seismic.siteClass}.`,
        `Design internal pressure: atmospheric (vented); design external pressure: wind + partial vacuum as noted.`,
        `Design life: 30 years; corrosion allowance and coating system selected accordingly.`,
      ],
    },
    {
      h: '4. Principal dimensions',
      table: {
        head: ['Parameter', 'Value', 'Basis'],
        rows: [
          ['Inside diameter', `${geo.D} m`, inp.overrideD > 0 ? 'Client override' : 'Optimised for volume / H:D ratio'],
          ['Shell height', `${geo.H} m`, `${geo.nCourses} courses x ${inp.plateWidth} mm plate width`],
          ['Nominal capacity', `${r2(geo.capacity, 0)} m3`, 'π/4 D2 H'],
          ['Working capacity', `${r2(geo.working, 0)} m3`, `HHLL at ${geo.liquidLevel} m`],
          ['Shell plate thickness', `${shell.courses.map((c) => c.t).join(' / ')} mm (bottom to top)`, 'API 650 5.6.3.2 one-foot method'],
          ['Bottom / annular', bottom.annular ? `${bottom.tBottom} mm / ${bottom.tAnn} mm x ${bottom.wAnn} mm` : `${bottom.tBottom} mm bottom, sketch plates only (no annular ring)`, 'API 650 5.4 / 5.5'],
          ['Roof', roof.shape, tt.desc],
          ['Total steel', `${quantities.totalSteel} t`, `${quantities.steelPerM3} kg per m3 of working capacity`],
          ['Foundation', `Ringwall ${civil.ringW} m wide x ${civil.ringH} m deep`, 'API 650 Appendix B'],
          ['Anchors', anchor.required ? `${anchor.n} x ${anchor.dia}` : 'Not required by screening', 'Wind + seismic uplift'],
        ],
      },
    },
    {
      h: '5. Loads and load combinations',
      bullets: [
        'Dead load: self weight of shell, roof, bottom, appurtenances and insulation.',
        'Live load on roof: 1.2 kN/m2 (or 100 kg concentrated at any point) per API 650 5.2.1.',
        'Product load: hydrostatic head at design liquid level, G = ' + inp.G + '.',
        'Wind load: ' + loads.wind.vKmh + ' km/h, exposure C, external pressure coefficient 0.7, roof uplift included.',
        'Seismic: API 650 Appendix E screening with SDS = ' + loads.seismic.SDS + ', SD1 = ' + loads.seismic.SD1 + ', importance factor ' + loads.seismic.I + '.',
        'Thermal: design temperature range -5 C to ' + Math.max(60, fluid.tempC + 15) + ' C, with insulation where required.',
        'Test load: hydrostatic test to design liquid level with fresh water, G = 1.0.',
      ],
    },
    {
      h: '6. Assumptions and exclusions',
      bullets: [
        'Site is level and free from flooding; geotechnical investigation confirming the assumed bearing capacity is a prerequisite.',
        'No allowance for snow, ice, blast overpressure or site-specific wind tunnel effects unless stated.',
        'Seismic values are screening-level; a detailed Appendix E analysis is required for final construction in high-seismic zones.',
        'Electrical, lighting, civil roads, fire station buildings and utility tie-ins beyond the battery limit are excluded.',
        'Statutory approvals, third-party inspection charges and land acquisition are excluded.',
        'Rates are parametric (2026 basis) and must be replaced by vendor quotations before contract award.',
      ],
    },
    {
      h: '7. Deliverable register',
      table: {
        head: ['Doc. No.', 'Document', 'Status'],
        rows: (d.deliverables || []).map((x) => [x.no, x.title, x.status]),
      },
    },
  ];

  const itp = [
    { no: 'ITP-01', act: 'Review of design calculations & drawings', ref: 'API 650 5.x, App. B/E/G', insp: 'Document review', freq: '100%', acc: 'Approved for construction, no open comments', pt: 'H', rec: 'Approved calc set + drawing transmittal' },
    { no: 'ITP-02', act: 'Material test certificates (plates, structural, consumables)', ref: 'API 650 5.2 / 5.2.3, EN 10204 3.1', insp: 'MTC verification, PMI if SS', freq: '100% heat numbers', acc: 'Chemistry & mechanicals within spec; impact test where T < 0 C', pt: 'H', rec: 'MTC dossier, PMI report' },
    { no: 'ITP-03', act: 'Plate thickness & dimensional check on receipt', ref: 'API 650 5.2, ASTM A6', insp: 'UT thickness, visual', freq: '100% plates', acc: 'Thickness >= ordered minus rolling tolerance; no laminations', pt: 'S', rec: 'Inspection report' },
    { no: 'ITP-04', act: 'Welding procedure qualification (PQR) and WPS approval', ref: 'ASME IX QW-200', insp: 'Document + mechanical tests', freq: 'Each WPS', acc: 'Tensile >= 515 MPa, bend & impact pass', pt: 'H', rec: 'PQR, WPS, lab certificates' },
    { no: 'ITP-05', act: 'Welder performance qualification', ref: 'ASME IX QW-300', insp: 'Witness test coupon', freq: 'Each welder / process', acc: 'Visual + RT/UT acceptance, continuity every 6 months', pt: 'W', rec: 'Welder qualification register' },
    { no: 'ITP-06', act: 'Foundation excavation & bearing stratum', ref: 'API 650 App. B, geotech report', insp: 'Visual, level survey, plate load test', freq: '100%', acc: 'Bearing capacity as designed, level +/- 25 mm', pt: 'H', rec: 'Excavation checklist, survey record' },
    { no: 'ITP-07', act: 'Ringwall reinforcement & formwork', ref: 'IS 456 / structural drawings', insp: 'Rebar spacing, cover, laps', freq: '100%', acc: 'As drawn, cover 50 mm, no displaced bars', pt: 'H', rec: 'Rebar checklist' },
    { no: 'ITP-08', act: 'Ringwall concrete placement & curing', ref: 'IS 456, M30 design mix', insp: 'Slump, cube tests, temperature', freq: 'Every 25 m3 / pour', acc: '28-day cube >= 30 MPa, slump within design', pt: 'W', rec: 'Cube test reports, pour card' },
    { no: 'ITP-09', act: 'Foundation top level & flatness', ref: 'API 650 5.4.1, App. B', insp: 'Optical level survey', freq: '16 points minimum', acc: 'Within +/- 6 mm over 10 m, no ponding', pt: 'H', rec: 'Survey report' },
    { no: 'ITP-10', act: 'Bottom plate laying, laps & welds', ref: 'API 650 5.4 / 7.1', insp: 'Visual, lap width, vacuum box', freq: '100% welds', acc: 'Lap >= 5t or 25 mm; no leaks under vacuum', pt: 'H', rec: 'Vacuum test report' },
    { no: 'ITP-11', act: 'Shell course fit-up & plumbness', ref: 'API 650 7.5', insp: 'Plumb, roundness, lap width', freq: 'Each course, 8 points', acc: 'Out-of-plumb <= 1/200 of height, radius +/- 13 mm', pt: 'H', rec: 'Erection checklist' },
    { no: 'ITP-12', act: 'Shell vertical seam welding', ref: 'API 650 5.6 / 7.2, ASME IX', insp: 'Visual, RT, weld profile', freq: '100% visual, ' + weld.rtPct + '% RT', acc: 'ASME VIII Div.1 UW-51 (RT), flush profile', pt: 'W', rec: 'RT films & report' },
    { no: 'ITP-13', act: 'Shell horizontal seam welding', ref: 'API 650 7.2', insp: 'Visual, spot RT/PT', freq: '100% visual, 5% RT', acc: 'No cracks, undercut <= 0.8 mm or 10% t', pt: 'S', rec: 'NDT register' },
    { no: 'ITP-14', act: 'Shell-to-bottom corner weld', ref: 'API 650 5.1.3 / 7.2.4', insp: 'Visual, PT/MT 100%, vacuum', freq: '100%', acc: 'No crack/porosity; continuous seal weld both sides', pt: 'H', rec: 'PT/MT report' },
    { no: 'ITP-15', act: 'Nozzle, manhole & reinforcing pad welds', ref: 'API 650 5.7', insp: 'Visual, PT/MT', freq: '100%', acc: 'Full penetration, no undercut, reinforcement >= t', pt: 'W', rec: 'NDT report, nozzle orientation record' },
    { no: 'ITP-16', act: 'Roof structure & plate welding', ref: 'API 650 5.10, AWS D1.1', insp: 'Visual, PT on butt welds', freq: '100% visual', acc: 'No leaks, correct slope, no ponding', pt: 'S', rec: 'Roof leak test record' },
    { no: 'ITP-17', act: 'Floating roof deck, pontoon & rim seal installation', ref: 'API 650 5.10 / App. C, seal vendor spec', insp: 'Visual, pontoon leak test, gap measurement', freq: 'All pontoons', acc: 'No leaks, rim gap within +100/-0 mm, seal continuous', pt: 'H', rec: 'Pontoon test, seal installation report' },
    { no: 'ITP-18', act: 'Dimensional survey of completed shell', ref: 'API 653 10.5 (as-built)', insp: 'Total station / laser', freq: 'Full circumference', acc: 'Radius tolerance +/- 13 mm, plumb 1/200, no local dents > 13 mm', pt: 'H', rec: 'As-built survey' },
    ...(boq.coating && boq.coating.internal !== 'none'
      ? [{ no: 'ITP-19', act: 'Surface preparation & coating (internal)', ref: 'SSPC-SP10 / Sa 2.5, coating data sheet', insp: 'Surface profile, DFT, holiday test', freq: 'Per square metre / 1 per 10 m2 DFT', acc: 'Sa 2.5, 50-75 um profile, DFT per spec, no holidays', pt: 'H', rec: 'Coating report, DFT log' }]
      : []),
    { no: 'ITP-20', act: 'Hydrostatic test', ref: 'API 650 7.3.6', insp: 'Fill to design level, hold 24 h', freq: '100%', acc: 'No leakage, no deformation, settlement within limits', pt: 'H', rec: 'Hydrotest report' },
    { no: 'ITP-21', act: 'Foundation settlement survey during test', ref: 'API 650 App. B.5 / API 653', insp: 'Level survey at 8-16 points', freq: 'Before, during and after test', acc: 'Differential settlement <= 13 mm, total <= 50 mm', pt: 'H', rec: 'Settlement plot' },
    { no: 'ITP-22', act: 'External coating & insulation', ref: 'Coating spec, CINI / ASTM C 795', insp: 'DFT, adhesion, cladding fit', freq: '100% visual, 1 per 10 m2', acc: 'DFT per system, no gaps at penetrations', pt: 'S', rec: 'Paint & insulation report' },
    ...(fire.needsFoam
      ? [{ no: 'ITP-23', act: 'Foam system installation & proportioning test', ref: 'NFPA 11, NFPA 16', insp: 'Flow test, expansion ratio, 25% drain time', freq: '100% system', acc: 'Design solution rate achieved, expansion 6-8:1 for AFFF', pt: 'H', rec: 'Foam system commissioning report' }]
      : []),
    { no: 'ITP-24', act: 'Cathodic protection commissioning', ref: 'API RP 651 / RP 652, NACE SP0169', insp: 'Structure-to-electrolyte potential, current output', freq: 'All test points', acc: 'Polarised potential -850 to -1200 mV CSE, 100 mV shift', pt: 'H', rec: 'CP commissioning report' },
    ...(leak.flammable
      ? [{ no: 'ITP-25', act: 'Leak detection & overfill protection functional test', ref: 'API 2350, API 653 App. C', insp: 'Simulated alarm & trip test', freq: '100%', acc: 'Alarm and independent trip at HH level, sensor response within 60 s', pt: 'H', rec: 'Loop check & functional test record' }]
      : []),
    { no: 'ITP-26', act: 'Mechanical completion & punch list', ref: 'Project specification', insp: 'Walk-down', freq: '100%', acc: 'All A-punch items closed, B items scheduled', pt: 'H', rec: 'Completion certificate' },
    { no: 'ITP-27', act: 'Final documentation & as-built dossier', ref: 'API 650 / API 653 record requirements', insp: 'Document audit', freq: '100%', acc: 'All ITP records signed, as-builts issued', pt: 'H', rec: 'Handover dossier' },
    ...(inspection
      ? [{ no: 'ITP-28', act: 'Tank calibration & capacity table by water fill', ref: 'API MPMS 2.2E, API 650 7.3', insp: 'Gauge, ATG and dip tape read at 100 mm steps', freq: `All ${inspection.calibration.steps} steps to design level`, acc: 'Capacity table within 0.5% of the water volume; gauge and ATG agree within 3 mm', pt: 'H', rec: 'Calibration report & capacity table' }]
      : []),
  ];

  const qc = [
    { no: 'QC-01', test: 'Plate thickness verification', std: 'ASTM A6 / API 650 5.2', stage: 'Receipt', acc: 'Within rolling tolerance, min 90% of nominal at any point', freq: '100% plates (UT)' },
    { no: 'QC-02', test: 'Chemical & mechanical properties', std: 'ASTM A283/A36/A516, EN 10204 3.1', stage: 'Receipt', acc: 'C, Mn, P, S within limits; Fy/Su per grade; Charpy if T < 0 C', freq: 'Each heat' },
    { no: 'QC-03', test: 'Weld visual inspection', std: 'API 650 8.1, AWS D1.1', stage: 'Welding', acc: 'No cracks, undercut <= 0.8 mm, reinforcement <= 3 mm', freq: '100%' },
    { no: 'QC-04', test: 'Radiographic testing (vertical seams)', std: 'ASME VIII Div.1 UW-51, API 650 8.1.2', stage: 'Welding', acc: 'No crack, incomplete fusion; porosity per UW-51 acceptance', freq: weld.rtPct + '% of length' },
    { no: 'QC-05', test: 'Radiographic testing (horizontal seams)', std: 'API 650 8.1.2', stage: 'Welding', acc: 'Spot RT at T-junctions; rejectable defects repaired & re-tested', freq: '5% of length' },
    { no: 'QC-06', test: 'Ultrasonic testing of T-joints', std: 'ASME VIII UW-53, API 650 8.1.3', stage: 'Welding', acc: 'No planar reflector > 3 mm; full fusion at intersections', freq: '100% T-joints' },
    { no: 'QC-07', test: 'Penetrant / magnetic particle testing', std: 'ASME V Art. 6/7, API 650 8.1.4', stage: 'Welding', acc: 'No linear indication > 1.5 mm; no relevant rounded indication', freq: 'Corner welds, nozzle necks, T-joint roots' },
    { no: 'QC-08', test: 'Vacuum box test (bottom)', std: 'API 650 7.2.4', stage: 'Bottom', acc: 'No bubble formation at 25-35 kPa vacuum, 15 s dwell', freq: '100% lap welds' },
    { no: 'QC-09', test: 'Pontoon / deck leak test (floating roof)', std: 'API 650 App. C', stage: 'Roof', acc: 'No leak under 0.3 m water head or air test at 20 kPa', freq: 'Each pontoon compartment' },
    { no: 'QC-10', test: 'Plumbness & roundness survey', std: 'API 650 7.5.2 - 7.5.5', stage: 'Erection', acc: 'Radius +/- 13 mm, plumb <= 1/200 H, local peaking <= 13 mm', freq: '8 points per course' },
    { no: 'QC-11', test: 'Hydrostatic test', std: 'API 650 7.3.6', stage: 'Testing', acc: 'Hold at design liquid level 24 h, no leak, no permanent distortion', freq: '100% (once per tank)' },
    { no: 'QC-12', test: 'Settlement monitoring', std: 'API 650 App. B, API 653 App. B', stage: 'Testing', acc: 'Differential <= 13 mm; rate of settlement stabilising over 24 h', freq: '8-16 points, 3 readings' },
    { no: 'QC-13', test: 'Coating DFT & holiday test', std: 'SSPC-PA2, NACE SP0188', stage: 'Coating', acc: 'DFT 90% of specified minimum, no holidays at 1.5 kV/mm', freq: '1 reading per 10 m2' },
    { no: 'QC-14', test: 'Seal gap & rim space', std: 'API 650 App. C, vendor manual', stage: 'Mechanical', acc: 'Gap +100/-0 mm; seal contact continuous; shunts <= 3 m spacing', freq: 'Full circumference' },
    ...(fire.needsFoam
      ? [{ no: 'QC-15', test: 'Foam proportioning & expansion', std: 'NFPA 11, UL 162', stage: 'Commissioning', acc: 'Solution rate within -10% of design, expansion 6-8:1, drain time >= 25%', freq: 'Each riser / pourer' }]
      : []),
    { no: 'QC-16', test: 'CP potential survey', std: 'NACE SP0169, API RP 651', stage: 'Commissioning', acc: 'Instant-off potential -850 to -1200 mV CSE; 100 mV polarisation', freq: 'All test points, annual thereafter' },
    ...(leak.flammable
      ? [{ no: 'QC-17', test: 'Overfill protection trip test', std: 'API 2350', stage: 'Commissioning', acc: 'Independent high-high trips at set point; alarm tested end-to-end', freq: '100% (annual)' }]
      : []),
    { no: 'QC-18', test: 'Bund integrity & drainage', std: 'NFPA 30, local rules', stage: 'Civil', acc: 'No leakage, sump valve operable and normally closed, lining holiday-free', freq: '100%' },
    { no: 'QC-19', test: 'Earthing & bonding resistance', std: 'IEEE 80 / IS 3043', stage: 'Electrical', acc: '<= 1 ohm tank-to-grid, shunts continuous', freq: 'All lugs' },
    { no: 'QC-20', test: 'Final dimensional & nameplate verification', std: 'API 650 5.1.6, API 653', stage: 'Handover', acc: 'Nameplate data matches as-built; drawings marked up', freq: '100%' },
  ];

  const erectionRec = d.erection || recommendErection(geo, inp);

  const methodology = [
    {
      no: 'MS-01', title: 'Scope and sequence overview',
      paras: [`This method statement covers shop fabrication and site construction of the ${tt.name} tank (${geo.D} m x ${geo.H} m) including foundation interface, bottom, shell, roof, appurtenances, testing, coating and commissioning.`],
      bullets: [
        'Sequence: foundation acceptance -> bottom -> shell course erection -> roof -> appurtenances -> NDT -> internal coating -> hydrotest -> external coating -> fire/CP/instrumentation -> commissioning.',
        'All work proceeds under approved drawings, WPS and ITP hold points; no hold point is released without the client/TPI signature.',
        'Erection method: ' + erectionRec.name + '.',
      ],
    },
    {
      no: 'MS-02', title: 'Pre-construction and mobilisation',
      paras: ['Establish site facilities, laydown area, fabrication yard, power and water; verify benchmarks and survey grid.'],
      bullets: [
        'Confirm foundation dimensions, top level, anchor bolt positions and concrete cube results against API 650 Appendix B tolerances.',
        'Calibrate all measuring and NDT equipment; verify welder qualifications are current (ASME IX, 6-month continuity).',
        'Issue approved-for-construction drawings, WPS/PQR, ITP and lifting plan; conduct toolbox talk and JSA.',
      ],
    },
    {
      no: 'MS-03', title: 'Foundation and bottom preparation',
      paras: ['The ringwall foundation is constructed to API 650 Appendix B with a compacted sand cushion and hot bituminous sand layer under the bottom plates.'],
      bullets: [
        `Ringwall ${civil.ringW} m wide x ${civil.ringH} m deep, M30 concrete, ${r2(civil.rebarKg, 0)} kg reinforcement; top level within +/- 6 mm.`,
        `Lay ${r2(civil.sandVolume, 1)} m3 compacted sand and ${r2(civil.bitumenVolume, 1)} m3 bituminous sand; verify density and level.`,
        'Mark the tank centre, 0/90/180/270 degree centrelines and shell radius on the sand layer.',
      ],
    },
    {
      no: 'MS-04', title: 'Bottom plate fabrication and welding',
      paras: [bottom.annular
        ? 'Bottom plates are laid from the centre outwards, with annular plates set last to allow shell fit-up.'
        : 'Bottom plates are laid from the centre outwards to the shell line; sketch plates at the shell junction replace the annular ring for this diameter.'],
      bullets: [
        'Lay centre plates on the prepared bed, clamp laps, and weld short-arc sequence from the centre to the periphery to control distortion.',
        bottom.annular
          ? 'Lap width >= 5 times plate thickness (min 25 mm); butt-weld annular ring with sketch plates at corners.'
          : `Lap width >= 5 times plate thickness (min 25 mm); fit ${bottom.sketchPlates} sketch plates at the shell junction and butt-weld them to the lap plates.`,
        `Bottom plate: ${bottom.tBottom} mm${bottom.annular ? `, annular ring ${bottom.wAnn} mm wide x ${bottom.tAnn} mm` : ', no annular ring'}.`,
        'Vacuum box test all lap welds before shell erection; repair and re-test any leak.',
        'Mark shell radius and course centrelines; check the bottom for high spots (max 3 mm gap under a 1 m straight edge).',
      ],
    },
    {
      no: 'MS-05', title: 'Shell fabrication and erection',
      paras: [`Shell plates are rolled to the correct radius, with vertical seams staggered by at least one-third of plate length between adjacent courses.`],
      bullets: [
        `Course heights: ${shell.courses.map((c) => c.height + ' m').join(' / ')}; plate thickness ${shell.courses.map((c) => c.t + ' mm').join(' / ')} bottom to top.`,
        'Set out and mark plate numbers, rolling direction and seam locations; edge preparation by machine bevel to WPS.',
        'Erect course 1 on the bottom, align to radius and plumb, tack weld, then complete vertical seams before lifting the next course.',
        'Use ' + erectionRec.equipment + '; check plumbness at 8 points after each course.',
        'Complete horizontal seams after two adjacent courses are aligned; balance welding around the circumference.',
      ],
    },
    {
      no: 'MS-06', title: 'Roof construction',
      paras: [roof.description],
      bullets: fixed
        ? [
          `Erect roof structure (${roof.columns} column(s), ${roof.rafters} rafters) on the shell; check slope ${roof.slope} deg and camber.`,
          `Lay ${roof.deckT} mm roof plates from the periphery inwards, weld radial seams then circumferential seams, leave closure to the shell last.`,
          'Check roof for ponding with a water spray test; verify roof drains and vents are clear.',
        ]
        : [
          'Assemble the floating roof on the bottom (or on temporary supports), including pontoon compartments, deck plates and fittings.',
          `Install the ${roof.rimSpace * 1000} mm rim seal system: primary seal first, then secondary seal, with shunts at <= 3 m spacing.`,
          'Leak test each pontoon compartment; install roof drains with swing joints and check full travel of legs and rolling ladder.',
          'Lower the roof into the shell, check free movement over the full height and seal contact before hydrotest.',
        ],
    },
    {
      no: 'MS-07', title: 'Appurtenances, nozzles and internals',
      paras: [`Nozzles, manholes, ${fire.needsFoam ? 'foam inlets, ' : ''}instruments and stairs are installed with reinforcing pads and full-penetration welds per API 650 5.7.`],
      bullets: [
        'Set out nozzle orientations and elevations from the approved drawing; cut openings by mechanical means, no flame cutting of the shell.',
        'Fit reinforcing pads with a vent hole; weld root, fill and cap; PT/MT the completed joint.',
        `Install shell manholes, roof manholes, gauge hatch${fire.needsFoam ? ', foam dam/pourers' : ''}, earthing lugs and nameplate.`,
        `Install staircase (${r2(quantities.stairsKg, 0)} kg) and roof handrail; check clearances and guard heights.`,
      ],
    },
    {
      no: 'MS-08', title: 'Welding, NDT and dimensional control',
      paras: ['All welding follows qualified WPS with consumables controlled by baking/holding and issue records.'],
      bullets: [
        `Total weld length approximately ${weld.totalLength} m; consumables ${weld.consumablesKg} kg; welding man-hours ${weld.weldingMH}.`,
        `NDT: ${weld.rtLength} m RT (${weld.rtPct}% of vertical seams, 5% horizontal), ${weld.utLength} m UT on T-joints, PT/MT on corner and nozzle welds.`,
        weld.preheat ? 'Preheat 100 C for thickness > 38 mm; maintain interpass temperature per WPS.' : 'No preheat required for the selected thickness at ambient temperature above 5 C.',
        'Repair rate target < 3%; each repair re-tested by the original method and recorded in the NDT register.',
      ],
    },
    {
      no: 'MS-09', title: 'Surface preparation and coating',
      paras: [boq.coating && boq.coating.internal === 'none' && boq.coating.external === 'stainless'
        ? 'Stainless surfaces are left mill finish: no blast cleaning, lining or paint on either side.'
        : 'Surfaces that carry a coating are blast cleaned to Sa 2.5 and coated per the specified system, with stripe coats at welds and edges.'],
      bullets: [
        boq.coating && boq.coating.internal === 'none' && boq.coating.external === 'stainless'
          ? 'No internal lining and no external paint: protect the surface during handling and passivate welds where the specification requires it.'
          : `Internal coating ${boq.coating && boq.coating.internal === 'none' ? 'not required' : `${quantities.paintIntArea} m2`}, external ${boq.coating && boq.coating.external === 'stainless' ? 'no paint (mill finish)' : `${quantities.paintExtArea} m2`}; verify dew point (min 3 C above) and relative humidity (< 85%).`,
        'DFT checked per SSPC-PA2; holiday test at 1.5 kV/mm for immersed linings; repairs by same system.',
        'No coating within 50 mm of a weld that will be heat treated or tested; coat after NDT acceptance.',
      ],
    },
    {
      no: 'MS-10', title: 'Hydrostatic testing and settlement survey',
      paras: ['The completed tank is filled with water to the design liquid level and held for 24 hours per API 650 7.3.6.'],
      bullets: [
        `Test volume ${r2(geo.working, 0)} m3; fill rate controlled to allow settlement observation; hold 24 h at design level.`,
        inspection
          ? `Test water supplied by the ${inspection.waterBy}; fill time about ${inspection.water.fillHours} h and drain about ${inspection.water.drainHours} h.`
          : 'Test water supplied by the contractor; fill rate controlled to allow settlement observation.',
        `Settlement measured at ${civil.settlementPoints} points before fill, at 50% and 100% level, and after emptying (${inspection ? inspection.settlement.readings : civil.settlementPoints * 4} readings); differential limit 13 mm.`,
        'Dimensional survey of the settled shell, then the capacity table and gauge calibration by water fill at 100 mm steps.',
        'Inspect all welds, foundation and shell for leaks; any leak is drained, repaired and the test repeated.',
        'Test water treated (pH, oil & grease, chlorides) before disposal; no disposal to storm drains.',
      ],
    },
    {
      no: 'MS-11', title: 'Fire, foam, CP and instrumentation',
      paras: ['Ancillary systems are installed and commissioned in parallel with coating and testing.'],
      bullets: [
        fire.needsFoam
          ? `${fire.pourers} foam pourer(s), ${fire.monitors} monitor(s), ${r2(fire.pipeLength, 0)} m ring main and ${fire.hydrants} hydrants; proportioning test per NFPA 11.`
          : `No foam system for this product: ${r2(fire.pipeLength, 0)} m ring main and ${fire.hydrants} hydrants, fed from the site main.`,
        `${cp.internalAnodes + cp.externalAnodes} CP anodes with ${cp.rectifierA} A / ${cp.rectifierV} V rectifier; potential survey at all test points.`,
        leak.flammable
          ? `Leak detection: ${leak.sensors} interstitial sensors, ${leak.wells} monitoring wells, ATG with independent high-high per API 2350.`
          : 'No leak detection or overfill switch: the product is not flammable. The ATG gives level control.',
      ],
    },
    {
      no: 'MS-12', title: 'Commissioning, handover and HSE',
      paras: ['Mechanical completion is followed by functional testing, purging/inerting where required, and handover of the as-built dossier.'],
      bullets: [
        'Punch list walk-down with client and TPI; A-items closed before handover, B-items with agreed schedule.',
        `Functional tests: gauging${leak.flammable ? ', overfill trip, leak detection' : ''}${fire.needsFoam ? ', foam system' : ''}, CP, earthing, valves and stairs.`,
        'HSE: permit-to-work, confined space entry with gas testing, hot work permit, working-at-height > 1.8 m with full body harness, lifting plan for all crane lifts.',
        'Handover documents: as-built drawings, WPS/PQR, NDT and test records, coating reports, O&M manual, spare parts list.',
      ],
    },
  ];

  const deliverables = [
    { no: 'D-01', title: 'Design basis & calculation report (this document)', status: 'Issued' },
    { no: 'D-02', title: 'General arrangement - elevation, plan & sections', status: 'Issued' },
    { no: 'D-03', title: 'Shell plate layout & course schedule', status: 'Issued' },
    { no: 'D-04', title: 'Bottom & annular plate layout', status: 'Issued' },
    { no: 'D-05', title: 'Roof plate layout / floating roof arrangement', status: 'Issued' },
    { no: 'D-06', title: 'Foundation (ringwall) drawing & design', status: 'Issued' },
    { no: 'D-07', title: 'Dyke / bund wall arrangement & lining', status: 'Issued' },
    { no: 'D-08', title: 'Weld plan, joint register & WPS/PQR schedule', status: 'Issued' },
    { no: 'D-09', title: 'Inspection & Test Plan (ITP)', status: 'Issued' },
    { no: 'D-10', title: 'QC / testing plan & acceptance criteria', status: 'Issued' },
    { no: 'D-11', title: 'Construction methodology / method statement', status: 'Issued' },
    { no: 'D-12', title: 'Project schedule, resource histogram & critical path', status: 'Issued' },
    { no: 'D-13', title: 'Bill of Quantities (BOQ)', status: 'Issued' },
    { no: 'D-14', title: 'Optimised BOQ & value engineering comparison', status: 'Issued' },
    { no: 'D-15', title: 'Fire & foam system design', status: 'Issued' },
    { no: 'D-16', title: 'Cathodic protection design', status: 'Issued' },
    { no: 'D-17', title: 'Leak detection & overfill protection scheme', status: 'Issued' },
    { no: 'D-18', title: '3D model views & nozzle orientation isometrics', status: 'Issued' },
    { no: 'D-19', title: 'O&M manual, spare parts & as-built dossier outline', status: 'Issued' },
  ];

  return { basis, itp, qc, methodology, deliverables, erection: erectionRec };
}
