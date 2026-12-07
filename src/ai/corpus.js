// Training corpus for the mini document model.
// Lines are synthetic but written the way datasheets, design bases and tank
// specifications actually read: label variants, units, casing and noise.
// The trainer splits this corpus into train/test splits and reports held-out
// accuracy in the model card so the number shown in the UI is measured, not asserted.

const PROJECTS = [
  'Sitra Tank Farm Expansion',
  'Al Hidd Terminal Upgrade',
  'Jazan Refinery Package 4',
  'Ras Laffan Storage Project',
  'Fujairah Oil Terminal Phase II',
  'Mina Al Ahmadi Tankage',
  'Ruwais Refinery West',
  'Duqm Refinery Offsites',
  'Basrah Crude Storage',
  'Paradip Tank Farm',
];

const CLIENTS = [
  'Bahrain Petroleum Company',
  'ADNOC Distribution',
  'Saudi Aramco',
  'Kuwait National Petroleum Co',
  'QatarEnergy',
  'Bapco Refining',
  'Indian Oil Corporation',
  'Shell Overseas Holdings',
  'TotalEnergies Marketing',
  'Petronas Trading',
];

const LOCATIONS = [
  'Sitra, Kingdom of Bahrain',
  'Ras Laffan Industrial City, Qatar',
  'Mina Al Ahmadi, Kuwait',
  'Jazan Economic City, KSA',
  'Ruwais, Abu Dhabi',
  'Fujairah Oil Terminal',
  'Duqm, Oman',
  'Paradip, Odisha, India',
];

const TAGS = ['TK-101', 'T-205A', '12-TK-004', 'TK-3301', 'TQ-07', 'TK-2101', 'FT-320', 'TK-1005A'];

const DOCNOS = ['TF-DES-001', '4471-ENG-TK-0001', 'TK-101-GA-001', 'P2214-CAL-012', 'SPC-650-01', 'ADNOC-4471-MEC-0021'];

const FLUID_LINES = [
  'Stored Product: Diesel / HSD',
  'Service: Crude Oil',
  'Product: Gasoline (Motor Spirit)',
  'Contents: Jet A-1',
  'Fluid: Kerosene',
  'Stored liquid - Furnace Oil',
  'Medium: Sulphuric Acid 98%',
  'Product stored: Naphtha',
  'Service fluid: Water',
  'Liquid: Ethanol',
  'Tank contents: Palm Oil',
  'Product: Lube Oil',
  'Stored medium: Gas Condensate',
  'Service: Caustic Soda 50%',
  'Product: Fuel Oil',
  'Handled fluid: Methanol',
  'Stored product - Bitumen',
  'Fluid service: Brine',
  'Service: Hydrochloric Acid 32%',
  'Product: MEG / Glycol',
  'Tank service: Fire Water',
  'Stored product: Biodiesel (FAME)',
];

const TANKTYPE_LINES = [
  'Tank Type: Fixed Roof - Cone',
  'Type of Tank: External Floating Roof',
  'Roof Type: Double Deck External Floating Roof',
  'Configuration: Internal Floating Roof (steel)',
  'Tank configuration: fixed dome roof',
  'Type: Open top floating roof tank',
  'Roof: cone roof, supported',
  'Design: double deck floating roof',
  'Tank type - aluminium internal floating roof',
  'Configuration: fixed flat roof',
  'Tank: external floating roof, single deck pontoon',
  'Type of construction: self supporting dome',
  'Roof arrangement: double deck',
  'Tank type: fixed cone roof with internal floating deck',
];

const MATERIAL_LINES = [
  'Material: ASTM A283 Gr C',
  'Shell Material: A516 Gr 70',
  'Plate Material - ASTM A36',
  'Material of Construction: SS 304L',
  'MOC: Carbon Steel ASTM A283-C',
  'Roof material: A240 Type 316L',
  'Shell plates to ASTM A573 Gr 58',
  'Material specification: A516-65',
  'Material: ASTM A516 Gr 60',
  'Plate: A283 Grade C',
  'Shell and bottom: carbon steel A36',
  'Material of shell: stainless steel 316L',
];

function lines(list, n) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(list[i % list.length]);
  return out;
}

export function trainingData() {
  const rows = [];
  const add = (label, list) => list.forEach((text) => rows.push({ text, label }));

  add('project', [
    'Project: Sitra Tank Farm Expansion',
    'Project Name: Al Hidd Terminal Upgrade',
    'PROJECT  Bahrain LNG Storage',
    'Client Project No TF-2201 - Das Island',
    'Project / Contract: Jazan Refinery Package 4',
    'Job No: 2214  Project: Ras Laffan Storage Project',
    'Project title: Fujairah Oil Terminal Phase II',
    'Name of project - Mina Al Ahmadi Tankage',
    'Project: Ruwais Refinery West Offsites',
    'Project No. 4471  Duqm Refinery Offsites',
    'PROJECT INFORMATION SHEET',
    'Project: Basrah Crude Storage',
  ]);

  add('client', [
    'Client: Bahrain Petroleum Company',
    'Owner: ADNOC Distribution',
    'Client / Owner: Kuwait National Petroleum Co',
    'End User: Saudi Aramco',
    'Purchaser: QatarEnergy',
    'Client Name : Bapco Refining',
    'Owner Company: Indian Oil Corporation',
    'Client: Shell Overseas Holdings',
    'Operator: TotalEnergies Marketing',
    'Client / Consultant: Petronas Trading',
    'Employer: Bahrain Petroleum Company',
  ]);

  add('location', [
    'Location: Sitra, Kingdom of Bahrain',
    'Site: Ras Laffan Industrial City',
    'Plant / Site: Mina Al Ahmadi',
    'Site Location: Jazan Economic City',
    'Facility: Ruwais Refinery West',
    'Installation site - Fujairah Oil Terminal',
    'Site address: Duqm, Oman',
    'Plant location: Paradip, Odisha',
    'Tank farm: Sitra North Plot 4',
    'Site: Ras Laffan Industrial City, Qatar',
  ]);

  add('tag', [
    'Tank Tag No: TK-101',
    'Tag No.: T-205A',
    'Tank Number: 12-TK-004',
    'Equipment Tag: TK-3301',
    'TAG: TQ-07',
    'Tank tag: TK-2101',
    'Equipment number: FT-320',
    'Tag number TK-1005A',
    'Vessel tag no. TK-101',
  ]);

  add('docno', [
    'Document No: TF-DES-001',
    'Doc. No.: 4471-ENG-TK-0001',
    'Drawing No: TK-101-GA-001',
    'Document Number : P2214-CAL-012',
    'Specification No. SPC-650-01',
    'Document no: ADNOC-4471-MEC-0021',
    'Calc. No. TF-CAL-0088',
    'Report number: 4471-ENG-TK-0001',
    'Drawing number: TK-101-GA-001',
  ]);

  add('rev', [
    'Rev: 3',
    'Revision: B',
    'Rev. No. 0',
    'Document Revision - C',
    'Revision : 02',
    'Rev: A',
    'Issued for construction, Rev 1',
  ]);

  add('date', [
    'Date: 12 March 2026',
    'Issued: 2026-03-12',
    'Date of Issue: 04/06/2025',
    'Rev Date 2026-01-08',
    'Prepared on 22 Feb 2026',
    'Issue date: 2025-11-30',
    'Date printed: 12/03/2026',
  ]);

  add('fluid', [
    ...FLUID_LINES,
    'Stored Product: HSD',
    'Product: Motor Spirit',
    'Service: AGO',
    'Fluid: MOGAS',
    'Product stored: ATF',
    'Service: Sea Water',
    'Stored product: Firewater',
    'Product: Vegetable Oil',
  ]);

  add('roof', [
    ...TANKTYPE_LINES,
    'Tank type: cone roof',
    'Type: EFR',
    'Type: IFR aluminium',
    'Roof: self supporting cone',
    'Tank type: fixed roof, cone, self supporting',
    'Configuration: external floating roof with double deck',
    'Tank type: internal floating roof, stainless steel deck',
    'Type of roof: aluminium internal floating roof',
    'Tank configuration: fixed dome (spherical)',
    'Roof: supported cone with centre column',
    'Tank type: open top, external floating roof',
    'Tank & roof: double deck floating roof',
    'Type of tank: flat bottom, cone roof',
    'Tank type: IFR with fixed cone roof cover',
  ]);

  add('volume', [
    'Nominal Capacity: 5000 m³',
    'Capacity: 20,000 m3',
    'Gross Volume 15000 cubic metres',
    'Tank Volume: 2,500 m³',
    'Storage capacity of 50000 m3',
    'Working volume: 4,800 m³',
    'Volume: 1000000 litres',
    'Design capacity 35,000 m³',
    'Net capacity: 3,200 m3',
    'Nominal volume 12,000 cubic meters',
    'Tank capacity: 60,000 m³',
    'Geometric volume 8,500 m3',
  ]);

  add('diameter', [
    'Diameter: 30 m',
    'Tank Diameter = 24,000 mm',
    'Dia: 18.5 m',
    'Inside diameter 30,000 mm',
    'ID: 42 m',
    'Ø 12 m',
    'Shell diameter: 21 m',
    'Nominal diameter: 15,000 mm',
    'D = 9000 mm',
    'Tank dia. 26 m',
    'Diameter 36,000 mm',
  ]);

  add('height', [
    'Height: 14 m',
    'Tank Height = 12,000 mm',
    'Shell Height: 18 m',
    'Overall height 16.5 m',
    'H = 9000 mm',
    'Cylindrical height: 20 m',
    'Straight shell height 12 m',
    'Tank height 14,400 mm',
    'Shell height: 9 m',
    'Total height 11.5 m',
  ]);

  add('material', MATERIAL_LINES);

  add('standard', [
    'Design Code: API 650',
    'Code: API STD 650 13th Edition',
    'Design standard API 620',
    'Governing code: API 650 Appendix E',
    'Standard: BS EN 14015',
    'Design and construction to API 650',
    'Code of construction: API 650, Addendum 1',
  ]);

  add('pressure', [
    'Design Pressure: 2.5 kPa',
    'Internal design pressure 0.5 bar',
    'Pressure: atmospheric',
    'Design pressure: 1.0 kPa(g)',
    'Max. design pressure 5 mbar',
    'Operating pressure: 0.2 kPa',
    'Design pressure 500 mm WC',
  ]);

  add('temp', [
    'Design Temperature: 60 °C',
    'Operating temperature: 45 deg C',
    'Design temp 80 C',
    'Temp: 150 °C',
    'MDMT: -10 °C',
    'Maximum design temperature 95 °C',
    'Design temperature range 0 to 60 C',
  ]);

  add('corrosion', [
    'Corrosion Allowance: 3 mm',
    'CA: 1.5 mm',
    'Corrosion allowance 2.0 mm on shell',
    'Allowance for corrosion: 4 mm',
    'Internal corrosion allowance 2.5 mm',
    'Corrosion allowance (shell) : 3.0 mm',
  ]);

  add('roof', [
    'Roof: self supporting cone',
    'Roof type: double deck',
    'Roof slope 1:16',
    'Roof construction: supported cone roof with rafters',
    'Deck: single deck pontoon',
    'Roof plate thickness: 5 mm',
    'Roof slope: 1 in 16',
    'Roof: aluminium internal floating deck',
    'Roof drain: 4 nos, 6 inch',
    'Roof slope 1:12',
    'Roof arrangement: double deck external floating roof',
    'Roof type: cone, self-supporting, 1:16 slope',
    'Tank roof: single deck pontoon floating roof',
    'Roof: internal floating deck inside fixed cone roof',
  ]);

  add('foundation', [
    'Foundation: RCC ring wall on compacted fill',
    'Foundation type: ring beam with sand pad',
    'Type of foundation: concrete ringwall',
    'Substructure: pile supported raft',
    'Foundations: reinforced concrete ring beam',
    'Civil: tank pad on 300 mm compacted sand',
  ]);

  add('insulation', [
    'Insulation: 50 mm mineral wool',
    'Thermal insulation provided',
    'Tank is insulated',
    'Insulated: yes',
    'No insulation required',
    'Cladding: aluminium sheet over PUF',
    'Side wall insulation 75 mm rockwool',
    'Tank shall be insulated on shell only',
  ]);

  add('wind', [
    'Wind Speed: 150 km/h',
    'Design wind speed 45 m/s',
    'Basic wind speed: 160 km/h',
    'Wind load: 3-second gust 47 m/s',
    'Wind velocity 130 km/h',
    'Design wind 38 m/s',
  ]);

  add('seismic', [
    'Seismic: Ss 0.36, S1 0.15',
    'Seismic design category D',
    'Ss = 0.5 g, S1 = 0.2 g',
    'Site class C, importance factor 1.0',
    'Seismic zone 2A',
    'Spectral acceleration Ss 0.44, S1 0.18',
  ]);

  add('nozzle', [
    'Inlet nozzle: 12 inch, elevation 500 mm',
    'Outlet: 8" at shell bottom',
    'Manway: 24 inch on shell',
    'Nozzle schedule attached',
    'Roof nozzle 6 inch for vent',
    'Drain nozzle 4 inch with sump',
    'Shell manway 600 mm dia',
  ]);

  add('boqline', [
    'Supply and install shell plates, qty 120,000 kg',
    'Excavation 250 m3',
    'Reinforcement steel 18,500 kg',
    'Painting internal 1,200 m2',
    'Hydrotest 4,800 m3',
    'Structural steel 24,000 kg',
    'Fire proofing 350 m2',
    'Sand fill 180 m3',
  ]);

  add('other', [
    'Page 1 of 12',
    'This document is uncontrolled when printed',
    'Table of contents',
    'Notes: all dimensions in mm unless noted',
    'Approved by: J. Smith',
    'Checked by: A. Rahman',
    'Confidential - for internal use only',
    'Item',
    '1.0 Scope',
    'General arrangement drawing',
    'Disclaimer: preliminary design only',
    'Signature',
    'Attachment 1 - datasheet',
    'Security classification: restricted',
    'Fig. 2 tank outline',
    'PAGE 3 OF 18',
  ]);

  // Paraphrase variants that separate the close pairs (project vs location,
  // tag vs document number, roof type vs roof hardware) and widen the noise class.
  add('project', [
    'Project description: Sitra Tank Farm Expansion',
    'Scheme: Ras Laffan Storage Project',
    'Contract title: Jazan Refinery Package 4',
    'Project reference: Duqm Refinery Offsites',
    'Bid package: Fujairah Oil Terminal Phase II',
    'Works: Mina Al Ahmadi Tankage',
  ]);
  add('client', [
    'Owner Company: Kuwait National Petroleum Co',
    'Client organisation: Bahrain Petroleum Company',
    'Operator / end user: Saudi Aramco',
    'Purchaser name: QatarEnergy',
    'Employer: Indian Oil Corporation',
    'Issued for: ADNOC Distribution',
  ]);
  add('location', [
    'Tank farm location: Sitra North Plot 4',
    'Facility name: Ruwais Refinery West',
    'Depot: Jazan Economic City',
    'Terminal: Fujairah Oil Terminal',
    'Site address: Duqm, Oman',
    'Plant site: Paradip, Odisha',
    'Refinery location: Ras Laffan Industrial City',
    'Storage terminal: Mina Al Ahmadi',
  ]);
  add('tag', [
    'Tank no: TK-101',
    'Equipment number: FT-320',
    'Vessel tag no. TK-1005A',
    'Tank identification: 12-TK-004',
    'Item tag: T-205A',
    'Equipment tag number TK-2101',
  ]);
  add('docno', [
    'Calc. No. TF-CAL-0088',
    'Document reference: 4471-ENG-TK-0001',
    'Spec No: SPC-650-01',
    'Drawing reference TK-101-GA-001',
    'Report No. P2214-CAL-012',
    'Doc number ADNOC-4471-MEC-0021',
  ]);
  add('rev', ['Rev 02', 'Revision no. 1', 'Rev. B', 'Document rev: 0']);
  add('date', ['Issued on 22 Feb 2026', 'Date prepared: 2026-02-22', 'Rev date: 04/06/2025', 'Issue 30 Nov 2025']);
  add('diameter', [
    'Tank internal diameter: 30 m',
    'Shell ID 24,000 mm',
    'Diameter of tank = 18 m',
    'Dia. (mm) 15000',
  ]);
  add('height', [
    'Tank shell height: 12 m',
    'Height of shell = 14,400 mm',
    'Cylinder height 9.5 m',
    'H (mm) 12000',
  ]);
  add('volume', [
    'Tank gross capacity 7,500 m³',
    'Usable volume: 4,600 m3',
    'Capacity (m3) 30000',
    'Total volume 1,200,000 litres',
  ]);
  add('corrosion', ['Corrosion allowance: 1.5 mm', 'CA (mm) 2.0', 'Allowance 3 mm for corrosion']);
  add('wind', ['Wind speed 47 m/s', 'Design wind velocity: 140 km/h', 'Wind (km/h) 160']);
  add('insulation', ['Insulation thickness: 50 mm', 'Tank insulated with rockwool', 'No thermal insulation']);
  add('pressure', ['Design pressure: 0.3 kPa', 'Pressure (kPa) 2.0', 'Internal pressure atmospheric']);
  add('temp', ['Design temp.: 65 °C', 'Temperature (C) 80', 'Operating temp 45 C']);
  add('standard', ['Code: API 650', 'Design basis: API 620', 'Construction code API 650 Ed. 13']);
  add('material', ['Shell plate: ASTM A516 Gr 70', 'Material: A240 304L', 'Bottom plate A283 Gr C']);
  add('seismic', ['Seismic: Ss 0.4, S1 0.18', 'Site class D, importance 1.0', 'Seismic design per ASCE 7']);
  add('nozzle', ['Nozzle: 10 inch inlet', 'Shell manway 24 inch', 'Vent nozzle 8 inch on roof']);
  add('boqline', ['Bolts and nuts 450 kg', 'Excavation 320 m3', 'Blasting and painting 900 m2']);
  add('other', [
    'Table of Contents',
    'Page 2 of 9',
    'Document status: issued for review',
    'Signatures',
    'Witnessed by',
    'Notes:',
    'All dimensions in millimetres',
    'Revision history',
    'Distribution list',
    'Annex A',
    'Checked',
    'Approved',
    'Remarks',
    'Reference documents',
    'Abbreviations',
    'Printed copy is uncontrolled',
    'End of document',
    'Header',
    'TOC',
  ]);

  // Guard against duplicate templates creating lopsided priors.
  const seen = new Set();
  return rows.filter((r) => {
    const k = r.label + '|' + r.text.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
