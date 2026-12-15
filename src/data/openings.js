// Shell openings that need an API 650 5.7.2 reinforcement check. The fixed
// layout data (azimuth, elevation fraction, size) matches the drawings in
// src/render/attachments.js. d is the finished hole size in mm, tn the nominal
// neck wall of the code schedule and tn40 the wall of Schedule 40 pipe.
// tn40 = Schedule 40 pipe. The code schedule uses Schedule 80 up to NPS 8, where
// its wall equals the Table 5.6a column 3 minimum (NPS 2 5.54, NPS 3 7.62,
// NPS 4 8.56, NPS 6 10.97, NPS 8 12.7 mm). Above NPS 8 the table minimum stays
// at 12.7 mm, so a 12.7 mm plate neck meets 5.7.6.4 and is lighter than
// Schedule 80. The manway and D-door use 12 mm plate necks, above the Table
// 5.4a minimum for these sizes. Schedule 40 is still selectable, and 5.7.6.4
// then fails for every pipe nozzle.
export const SHELL_OPENINGS = [
  { code: 'APP-01', kind: 'manway', nps: 24, d: 600, tn: 12, tn40: 12, neck: 'Plate 12', frac: 0.55 },
  { code: 'APP-03', kind: 'door', nps: 24, d: 900, tn: 12, tn40: 12, neck: 'Plate 12', frac: 0, elev: 0.40 },
  { code: 'APP-07', kind: 'nozzle', nps: 12, d: 304.8, tn: 12.7, tn40: 9.53, neck: 'Plate 12.7', frac: 0.55 },
  { code: 'APP-08', kind: 'nozzle', nps: 12, d: 304.8, tn: 12.7, tn40: 9.53, neck: 'Plate 12.7', frac: 0.25 },
  { code: 'APP-09', kind: 'nozzle', nps: 6, d: 154.1, tn: 10.97, tn40: 7.11, neck: 'Sch 80', frac: 0.05, minY: 0.35 },
  { code: 'APP-11', kind: 'nozzle', nps: 4, d: 102.3, tn: 8.56, tn40: 6.02, neck: 'Sch 80', frac: 0.82 },
  { code: 'APP-12', kind: 'nozzle', nps: 4, d: 102.3, tn: 8.56, tn40: 6.02, neck: 'Sch 80', frac: 0.45 },
  { code: 'APP-14', kind: 'nozzle', nps: 2, d: 52.5, tn: 5.54, tn40: 3.91, neck: 'Sch 80', frac: 0.32 },
  { code: 'APP-15', kind: 'nozzle', nps: 6, d: 154.1, tn: 10.97, tn40: 7.11, neck: 'Sch 80', frac: 0.65 },
  { code: 'APP-16', kind: 'nozzle', nps: 8, d: 202.7, tn: 12.7, tn40: 8.18, neck: 'Sch 80', frac: 0.35 },
  { code: 'APP-17', kind: 'nozzle', nps: 6, d: 154.1, tn: 10.97, tn40: 7.11, neck: 'Sch 80', frac: 0.20 },
  { code: 'APP-18', kind: 'nozzle', nps: 3, d: 77.9, tn: 7.62, tn40: 5.49, neck: 'Sch 80', frac: 0.40 },
  { code: 'APP-20', kind: 'nozzle', nps: 2, d: 52.5, tn: 5.54, tn40: 3.91, neck: 'Sch 80', frac: 0.75 },
  { code: 'APP-21', kind: 'nozzle', nps: 12, d: 304.8, tn: 12.7, tn40: 9.53, neck: 'Plate 12.7', frac: 0.90 },
  { code: 'APP-53', kind: 'nozzle', nps: 8, d: 202.7, tn: 12.7, tn40: 8.18, neck: 'Sch 80', frac: 0.30 },
  { code: 'APP-54', kind: 'nozzle', nps: 6, d: 154.1, tn: 10.97, tn40: 7.11, neck: 'Sch 80', frac: 0.22 },
];
