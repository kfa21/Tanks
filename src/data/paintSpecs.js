// Client protective-coating specifications for above-ground storage tanks.
//
// Every row gives the surface preparation, the external system and the internal
// system the plan builds from. `verified` says where the numbers come from:
//   true  - the coat schedule or the preparation grade is taken from a public
//           copy of the named client document (confirm the controlled revision)
//   false - the document could not be read, so the row uses the ISO 12944 C5-M
//           family with the client name as a reminder to check the project spec
// The plan labels an unverified row as indicative on the page.
//
// Internet copies are not controlled documents. Always buy against the client's
// current specification, tank data sheet and approved product data sheets.

export const PAINT_CLIENTS = [
  {
    id: 'iso',
    name: 'ISO 12944 C5-M (generic)',
    short: 'ISO 12944 C5-M',
    reference: 'ISO 12944-5:2019, C5-M, high durability',
    verified: true,
    source: 'ISO 12944-5:2019',
    prep: { grade: 'Sa 2½ (SSPC-SP 10 / NACE No. 2)', profile: '50–85 µm', salt: 'Chloride < 20 mg/m² (ISO 8502-6 / -9)' },
    external: {
      system: 'Zinc phosphate epoxy primer + high-build MIO epoxy + aliphatic polyurethane',
      coats: [
        { product: 'Epoxy zinc phosphate primer', dft: 75 },
        { product: 'High-build MIO epoxy intermediate', dft: 125 },
        { product: 'High-build MIO epoxy intermediate', dft: 125 },
        { product: 'Aliphatic polyurethane finish', dft: 50 },
      ],
    },
    internal: { prep: { grade: 'Sa 2½', profile: '50–75 µm' }, note: 'Two or three coats, light colour for inspection.' },
    notes: [
      'C5-M is the very-high-corrosivity category for coastal and industrial sites.',
      'Durability band "high" (H) gives 15 to 25 years to first major maintenance.',
    ],
  },
  {
    id: 'aramco',
    name: 'Saudi Aramco — SAES-H-001 (APCS-1 / APCS-2)',
    short: 'Saudi Aramco',
    reference: 'SAES-H-001 coating selection; SAES-H-101 and SAES-H-101V product data',
    verified: true,
    source: 'SAES-H-001 / SAES-H-101 (public copies)',
    prep: { grade: 'Sa 2½, SSPC-SP 10', profile: '40–65 µm', salt: 'Per SAES-H-001; soluble salt test before prime' },
    external: {
      system: 'APCS-1 family: inorganic zinc primer + epoxy build coat + polyurethane finish',
      coats: [
        { product: 'Inorganic zinc silicate primer', dft: 75 },
        { product: 'High-build epoxy intermediate', dft: 125 },
        { product: 'Aliphatic polyurethane finish', dft: 50 },
      ],
    },
    internal: { prep: { grade: 'Sa 3, SSPC-SP 5 (APCS-2A)', profile: '40–65 µm' }, note: 'APCS-2A: three-coat epoxy, 270–375 µm total, two topcoats to 125 µm each.' },
    notes: [
      'APCS-1 is the atmospheric external family. The APCS number alone does not fix the coat schedule: SAES-H-101V governs the product and DFT.',
      'Tank internals: SAES-H-001 selects APCS-2A, 2C, 2E or 2H by service. APCS-2A is the three-coat epoxy for light hydrocarbon.',
      '09-SAMSS-089 is shop-applied FBE on line pipe, not a tank system.',
    ],
  },
  {
    id: 'bapco',
    name: 'BAPCO — BMPS-B5',
    short: 'BAPCO',
    reference: 'BMPS-B5 Rev. 0 (2015), external coating of equipment and structures',
    verified: true,
    source: 'BMPS-B5 (public copy)',
    prep: { grade: 'Sa 2½ minimum', profile: 'As recommended by the paint maker', salt: 'Clean and dry before prime' },
    external: {
      system: 'Two-pack anticorrosive primer + intermediate + weatherable finish, 240 µm minimum',
      coats: [
        { product: 'Two-pack epoxy anticorrosive primer', dft: 60 },
        { product: 'Two-pack epoxy intermediate', dft: 100 },
        { product: 'Weatherable polyurethane finish', dft: 80 },
      ],
    },
    internal: { prep: { grade: 'Sa 2½', profile: '50–75 µm' }, note: 'BMPS-B5 is an external specification; take the internal system from the project specification.' },
    notes: [
      'BMPS-B5 gives 240 µm as the minimum total for carbon steel below 100 °C, with at least a 60 µm anticorrosive primer.',
      'The original table maps rows to systems; confirm the tank row in the controlled copy.',
    ],
  },
  {
    id: 'koc',
    name: 'KOC — KOC-P-001',
    short: 'KOC',
    reference: 'KOC-P-001 Rev. 3, painting of external metal surfaces (system D1-1)',
    verified: true,
    source: 'KOC-P-001 Rev. 3 (public copy)',
    prep: { grade: 'Sa 2½', profile: '50–75 µm', salt: 'Soluble salt test before prime' },
    external: {
      system: 'D1-1 atmospheric system for uninsulated carbon steel up to 120 °C',
      coats: [
        { product: 'Build primer', dft: 75 },
        { product: 'Build coat', dft: 125 },
        { product: 'Build coat', dft: 125 },
        { product: 'Finish coat', dft: 50 },
      ],
    },
    internal: { prep: { grade: 'Sa 2½', profile: '50–75 µm' }, note: 'KOC-MV-007 refers the tank lining to the data sheet and KOC-P-002 Part 2 (glass-flake lining on the bottom).' },
    notes: [
      'D1-1 total is 375 µm from the extracted schedule; confirm the layer types against the controlled table.',
      'Wet crude tanks: lining 0.5 m above the oil / water interface (KOC-MV-007).',
    ],
  },
  {
    id: 'qp',
    name: 'QatarEnergy — QP-SPC-L-002',
    short: 'QatarEnergy',
    reference: 'QP-SPC-L-002 Rev. 1, coating schedule 1 (new, uninsulated external)',
    verified: true,
    source: 'QP-SPC-L-002 Rev. 1 (public copy)',
    prep: { grade: 'Sa 3 (SSPC-SP 5)', profile: '50–75 µm', salt: 'Soluble salt test before prime' },
    external: {
      system: 'Zinc-rich epoxy primer + two MIO epoxy midcoats + aliphatic polyurethane gloss',
      coats: [
        { product: 'Zinc-rich epoxy primer', dft: 75 },
        { product: 'MIO high-build epoxy midcoat', dft: 125 },
        { product: 'MIO high-build epoxy midcoat', dft: 125 },
        { product: 'Aliphatic polyurethane gloss finish', dft: 50 },
      ],
    },
    internal: { prep: { grade: 'Sa 3', profile: '50–75 µm' }, note: 'Schedule 6 covers the tank floor and the lower 1.8 m of shell in hydrocarbon service.' },
    notes: [
      'QP asks for Sa 3, not Sa 2½: the blast cost and the media quantity are higher.',
      'The public copy does not keep every per-coat DFT. The DFT values here are the typical band for this schedule.',
    ],
  },
  {
    id: 'adnoc',
    name: 'ADNOC — DGS 6600-010 (indicative)',
    short: 'ADNOC',
    reference: 'ADNOC DGS 6600-010 Painting; DGS 6600-020 Internal lining',
    verified: false,
    source: 'ADNOC specification index only',
    prep: { grade: 'Sa 2½', profile: '50–75 µm', salt: 'Soluble salt test before prime' },
    external: {
      system: 'Indicative: zinc-rich epoxy primer + epoxy build coats + polyurethane finish',
      coats: [
        { product: 'Zinc-rich epoxy primer', dft: 75 },
        { product: 'High-build epoxy intermediate', dft: 125 },
        { product: 'High-build epoxy intermediate', dft: 125 },
        { product: 'Aliphatic polyurethane finish', dft: 50 },
      ],
    },
    internal: { prep: { grade: 'Sa 2½', profile: '50–75 µm' }, note: 'DGS 6600-020 governs the internal lining; check the project data sheet.' },
    notes: [
      'The current AGES tank schedule could not be read. This row is ISO 12944 C5-M practice with the ADNOC numbers as a reminder.',
      'Take the system, the DFT and the colours from the project specification before order.',
    ],
  },
  {
    id: 'sabic',
    name: 'SABIC (indicative)',
    short: 'SABIC',
    reference: 'SABIC project painting specification — number not published',
    verified: false,
    source: 'No public SABIC tank coating schedule found',
    prep: { grade: 'Sa 2½', profile: '50–85 µm', salt: 'Soluble salt test before prime' },
    external: {
      system: 'Indicative ISO 12944 C5-M system',
      coats: [
        { product: 'Epoxy zinc phosphate primer', dft: 75 },
        { product: 'High-build MIO epoxy intermediate', dft: 125 },
        { product: 'High-build MIO epoxy intermediate', dft: 125 },
        { product: 'Aliphatic polyurethane finish', dft: 50 },
      ],
    },
    internal: { prep: { grade: 'Sa 2½', profile: '50–75 µm' }, note: 'Product and client lining schedule govern; confirm with the project specification.' },
    notes: ['SABIC controls coatings by project specification. This row is a placeholder, not a quoted SABIC system.'],
  },
  {
    id: 'maaden',
    name: "Ma'aden (indicative)",
    short: "Ma'aden",
    reference: 'Ma’aden MD-402-1000-EG-ME-SPC-00026, Painting and Coating Specification',
    verified: false,
    source: 'Document code found; the coating schedule could not be read',
    prep: { grade: 'Sa 2½', profile: '50–85 µm', salt: 'Soluble salt test before prime' },
    external: {
      system: 'Indicative ISO 12944 C5-M system',
      coats: [
        { product: 'Epoxy zinc phosphate primer', dft: 75 },
        { product: 'High-build MIO epoxy intermediate', dft: 125 },
        { product: 'High-build MIO epoxy intermediate', dft: 125 },
        { product: 'Aliphatic polyurethane finish', dft: 50 },
      ],
    },
    internal: { prep: { grade: 'Sa 2½', profile: '50–75 µm' }, note: 'Confirm the lining for the stored product against the Ma’aden specification.' },
    notes: ['The specification code is public but its tables are not. This row is indicative only.'],
  },
  {
    id: 'knpc',
    name: 'KNPC (indicative)',
    short: 'KNPC',
    reference: 'KNPC project painting specification — number not published',
    verified: false,
    source: 'No public KNPC storage-tank coating schedule found',
    prep: { grade: 'Sa 2½', profile: '50–75 µm', salt: 'Soluble salt test before prime' },
    external: {
      system: 'Indicative ISO 12944 C5-M system',
      coats: [
        { product: 'Epoxy zinc phosphate primer', dft: 75 },
        { product: 'High-build MIO epoxy intermediate', dft: 125 },
        { product: 'High-build MIO epoxy intermediate', dft: 125 },
        { product: 'Aliphatic polyurethane finish', dft: 50 },
      ],
    },
    internal: { prep: { grade: 'Sa 2½', profile: '50–75 µm' }, note: 'Confirm against the KNPC project specification and tank data sheet.' },
    notes: ['Do not use a road-tanker coating schedule for a fixed storage tank. This row is indicative only.'],
  },
];

// The country decides which client document usually governs the site.
const COUNTRY_DEFAULT = {
  BH: 'bapco', SA: 'aramco', AE: 'adnoc', KW: 'koc', QA: 'qp',
};

// Words in the client name that point to a client document. The first match
// wins, so a long company name only needs the operator in it.
const CLIENT_WORDS = [
  { id: 'bapco', words: ['bapco', 'bahrain petroleum'] },
  { id: 'aramco', words: ['aramco', 'saudi aramco', 'saudi arabian oil'] },
  { id: 'adnoc', words: ['adnoc', 'adco', 'adgas', 'al dhafra'] },
  { id: 'koc', words: ['koc', 'kuwait oil'] },
  { id: 'knpc', words: ['knpc', 'kuwait national petroleum'] },
  { id: 'qp', words: ['qatarenergy', 'qatar petroleum', 'qp-spec', 'qgpc'] },
  { id: 'sabic', words: ['sabic'] },
  { id: 'maaden', words: ["ma'aden", 'maaden', 'ma’aden'] },
];

// Match the client name typed in the project. A word boundary keeps "KOC" in
// "KOC-P-001" and stops "ADCO" matching inside another word.
export function paintClientFromName(client) {
  const text = String(client || '').toLowerCase();
  if (!text.trim()) return null;
  // Whole words only, so "ADCO" never matches inside another word and "KOC"
  // still matches in "KOC-P-001". A multi-word name is matched as a phrase.
  const tokens = text.split(/[^a-z0-9']+/).filter(Boolean);
  for (const row of CLIENT_WORDS) {
    const hit = row.words.some((w) => (w.includes(' ') ? text.includes(w) : tokens.includes(w)));
    if (hit) return PAINT_CLIENTS.find((c) => c.id === row.id) || null;
  }
  return null;
}

// Order of selection: the engineer's pick, then the client name, then the site
// country, then the ISO 12944 generic system.
export function findPaintClient(id, country, client) {
  if (id && id !== 'auto') {
    const found = PAINT_CLIENTS.find((c) => c.id === id);
    if (found) return { ...found, auto: false, pickedBy: 'engineer' };
  }
  const byName = paintClientFromName(client);
  if (byName) return { ...byName, auto: true, pickedBy: 'client name' };
  const autoId = COUNTRY_DEFAULT[String(country || '').toUpperCase()] || 'iso';
  const found = PAINT_CLIENTS.find((c) => c.id === autoId) || PAINT_CLIENTS[0];
  return { ...found, auto: true, pickedBy: 'country' };
}
