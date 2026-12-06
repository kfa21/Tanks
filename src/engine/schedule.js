// Construction programme with CPM (forward/backward pass), calendar dates and Gantt data.
import { r2 } from './core.js';

function workdayAdd(startISO, days) {
  const d = new Date(startISO + 'T00:00:00');
  if (isNaN(d.getTime())) return '';
  let added = 0;
  while (added < days) {
    d.setDate(d.getDate() + 1);
    if (d.getDay() !== 0) added++;      // Sundays off
  }
  return d.toISOString().slice(0, 10);
}

export function buildSchedule(d, inp) {
  const { geo, shell, roof, bottom, civil, quantities, weld, bund, fire, cp } = d;
  const steelT = quantities.totalSteel;
  const start = inp.startDate || new Date().toISOString().slice(0, 10);

  const dur = {
    eng: Math.max(15, Math.round(18 + steelT * 0.03)),
    proc: Math.round(42 + geo.D * 0.25),
    mob: 10,
    exc: Math.max(4, Math.round(civil.excavation / 180)),
    pcc: Math.max(2, Math.round(civil.pccVolume / 25)),
    ring: Math.max(8, Math.round(civil.ringVolume / 12) + 10),
    cure: 7,
    sand: 5,
    bottom: Math.max(8, Math.round((quantities.bottomT * 1000) / 8000)),
    shellFab: Math.max(12, Math.round((quantities.shellT * 1000) / 9000)),
    shellErec: Math.max(10, Math.round((quantities.shellT * 1000) / 12000)),
    roof: Math.max(10, Math.round((quantities.roofT * 1000) / 6500) + 6),
    app: 12,
    weld: Math.max(10, Math.round(weld.totalMH / (18 * 8))),
    intPaint: Math.max(6, Math.round(quantities.paintIntArea / 320)),
    hydro: 12,
    extPaint: Math.max(6, Math.round(quantities.paintExtArea / 280)),
    systems: Math.max(14, Math.round((fire.pipeLength + cp.internalAnodes * 3) / 8) + 10),
    comm: 8,
    handover: 5,
  };

  const tasks = [
    { id: 'T01', name: 'Engineering, design & statutory approvals', dur: dur.eng, pred: [], trade: 'Engineering', milestone: false },
    { id: 'T02', name: 'Material procurement & plate delivery', dur: dur.proc, pred: ['T01'], trade: 'Procurement', milestone: false },
    { id: 'T03', name: 'Site mobilisation, survey & setting out', dur: dur.mob, pred: ['T01'], trade: 'Site', milestone: false },
    { id: 'T04', name: 'Excavation & ground preparation', dur: dur.exc, pred: ['T03'], trade: 'Civil', milestone: false },
    { id: 'T05', name: 'PCC levelling course', dur: dur.pcc, pred: ['T04'], trade: 'Civil', milestone: false },
    { id: 'T06', name: 'Ringwall foundation - rebar, formwork & concrete', dur: dur.ring, pred: ['T05'], trade: 'Civil', milestone: false },
    { id: 'T07', name: 'Concrete curing & acceptance of foundation', dur: dur.cure, pred: ['T06'], trade: 'Civil', milestone: true },
    { id: 'T08', name: 'Sand cushion & bituminous sand layer', dur: dur.sand, pred: ['T07'], trade: 'Civil', milestone: false },
    { id: 'T09', name: 'Bottom plate fabrication & laying', dur: dur.bottom, pred: ['T08'], trade: 'Mechanical', milestone: false },
    { id: 'T10', name: 'Shop fabrication of shell plates & appurtenances', dur: dur.shellFab, pred: ['T02'], trade: 'Fabrication', milestone: false },
    { id: 'T11', name: 'Shell erection & alignment (course by course)', dur: dur.shellErec, pred: ['T09', 'T10'], trade: 'Mechanical', milestone: false },
    { id: 'T12', name: 'Roof erection / floating roof installation', dur: dur.roof, pred: ['T11'], trade: 'Mechanical', milestone: false },
    { id: 'T13', name: 'Nozzles, manholes, stairway & appurtenances', dur: dur.app, pred: ['T12'], trade: 'Mechanical', milestone: false },
    { id: 'T14', name: 'Welding completion, NDT & dimensional survey', dur: dur.weld, pred: ['T13'], trade: 'Welding/QC', milestone: true },
    { id: 'T15', name: 'Internal surface preparation & coating', dur: dur.intPaint, pred: ['T14'], trade: 'Painting', milestone: false },
    { id: 'T16', name: 'Hydrostatic test, settlement survey & leak check', dur: dur.hydro, pred: ['T15'], trade: 'Testing', milestone: true },
    { id: 'T17', name: 'External painting, insulation & cladding', dur: dur.extPaint, pred: ['T16'], trade: 'Painting', milestone: false },
    { id: 'T18', name: 'Fire/foam, CP, leak detection & instrumentation', dur: dur.systems, pred: ['T16'], trade: 'E&I', milestone: false },
    { id: 'T19', name: 'Bund/dyke completion & drainage', dur: Math.max(10, Math.round(bund.wallVolume / 12)), pred: ['T08'], trade: 'Civil', milestone: false },
    { id: 'T20', name: 'Commissioning, purging & performance test', dur: dur.comm, pred: ['T17', 'T18', 'T19'], trade: 'Commissioning', milestone: false },
    { id: 'T21', name: 'Documentation, punch list close-out & handover', dur: dur.handover, pred: ['T20'], trade: 'Management', milestone: true },
  ];

  const byId = Object.fromEntries(tasks.map((t) => [t.id, t]));
  tasks.forEach((t) => { t.ES = 0; t.EF = 0; t.LS = 0; t.LF = 0; t.float = 0; });
  for (const t of tasks) {
    t.ES = t.pred.reduce((m, p) => Math.max(m, byId[p].EF), 0);
    t.EF = t.ES + t.dur;
  }
  const projectDur = Math.max(...tasks.map((t) => t.EF));
  for (let i = tasks.length - 1; i >= 0; i--) {
    const t = tasks[i];
    const succ = tasks.filter((s) => s.pred.includes(t.id));
    t.LF = succ.length ? Math.min(...succ.map((s) => s.LS)) : projectDur;
    t.LS = t.LF - t.dur;
    t.float = t.LS - t.ES;
    t.critical = t.float <= 0;
    t.start = workdayAdd(start, t.ES);
    t.finish = workdayAdd(start, t.EF);
    t.week = Math.ceil(t.ES / 7) + 1;
  }
  const critical = tasks.filter((t) => t.critical).map((t) => t.id);

  const phases = [...new Set(tasks.map((t) => t.trade))].map((tr) => ({
    trade: tr,
    tasks: tasks.filter((t) => t.trade === tr).map((t) => t.id),
    from: Math.min(...tasks.filter((t) => t.trade === tr).map((t) => t.ES)),
    to: Math.max(...tasks.filter((t) => t.trade === tr).map((t) => t.EF)),
  }));

  const months = Math.ceil(projectDur / 30);
  return {
    tasks, projectDur, projectWeeks: Math.ceil(projectDur / 7), critical, phases, months,
    start, end: workdayAdd(start, projectDur),
    manhours: r2(weld.totalMH + civil.rebarKg * 0.08 + (quantities.totalSteel * 1000) * 0.11, 0),
    peakManpower: Math.max(24, Math.round(geo.D * 2.2 + geo.nCourses * 4)),
  };
}
