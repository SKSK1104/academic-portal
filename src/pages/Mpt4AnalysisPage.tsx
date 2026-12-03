import { AlertTriangle, CalendarCheck, Percent, Printer, Target, Users, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { GlassCard } from '../components/GlassCard';
import { PageHeader } from '../components/PageHeader';
import { StatCard } from '../components/StatCard';
import { getAssessments, getAvailableYears, getClasses } from '../lib/data';
import { MPT4_SUBJECTS, MPT4_YEAR_LEVEL, mpt4Domains, mpt4MaxTotal } from '../lib/mpt4';
import { Mpt4Overview } from '../components/Mpt4Overview';
import { supabase } from '../lib/supabase';

type Enrolment = { id: string; class_name: string; name: string };
type SectionRow = { enrolment_id: string; section_key: string; mark: number | null; mastered: boolean | null };
type MarkRow = { enrolment_id: string; score: number | null; grade: string | null };
type NameList = { title: string; subtitle: string; names: string[] } | null;

const GRADES = ['A', 'B', 'C', 'D', 'E', 'F'] as const;
const ACCENT = '#5bc0ff';
const tooltipStyle = { background: 'rgba(5,20,39,.97)', border: '1px solid rgba(112,205,255,.38)', borderRadius: 12, color: '#fff', fontSize: 13 };

export function Mpt4AnalysisPage() {
  const [years, setYears] = useState<number[]>([]);
  const [year, setYear] = useState(new Date().getFullYear());
  const [classes, setClasses] = useState<string[]>([]);
  const [className, setClassName] = useState('ALL');
  const [subjectCode, setSubjectCode] = useState('ALL');
  const [assessmentId, setAssessmentId] = useState<string | null>(null);
  const [enrolments, setEnrolments] = useState<Enrolment[]>([]);
  const [sections, setSections] = useState<SectionRow[]>([]);
  const [marks, setMarks] = useState<MarkRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [nameList, setNameList] = useState<NameList>(null);

  const isAll = subjectCode === 'ALL';
  const subject = MPT4_SUBJECTS.find((s) => s.code === subjectCode) || MPT4_SUBJECTS[0];
  const maxTotal = mpt4MaxTotal(subject);

  useEffect(() => { getAvailableYears().then((ys) => { setYears(ys); setYear(ys[0]); }).catch((e) => setError(e.message)); }, []);

  useEffect(() => {
    Promise.all([getClasses(year), getAssessments(year, 'MPT4')]).then(([cs, ass]) => {
      const t4 = cs.filter((c) => c.yearLevel === MPT4_YEAR_LEVEL).map((c) => c.className);
      setClasses(t4);
      if (className !== 'ALL' && !t4.includes(className)) setClassName('ALL');
      setAssessmentId(ass.find((a) => a.code === 'MPT4')?.id || null);
    }).catch((e) => setError(e.message));
  }, [year]);

  useEffect(() => { void load(); }, [year, className, subjectCode, assessmentId]);

  async function load() {
    setLoading(true); setError('');
    try {
      let q = supabase.from('v2_enrolments').select('id,class_name,students:v2_students!v2_enrolments_student_id_fkey(name)')
        .eq('school_year', year).eq('year_level', MPT4_YEAR_LEVEL).eq('is_active', true);
      if (className !== 'ALL') q = q.eq('class_name', className);
      const er = await q;
      if (er.error) throw er.error;
      const list = (er.data || []).map((e: any) => ({ id: e.id, class_name: e.class_name, name: e.students?.name || '—' })).sort((a, b) => a.name.localeCompare(b.name));
      setEnrolments(list);
      const ids = list.map((e) => e.id);
      if (isAll || !assessmentId || !ids.length) { setSections([]); setMarks([]); return; }
      const sub = await supabase.from('v2_subjects').select('id').eq('code', subjectCode).single();
      if (sub.error) throw sub.error;
      const [sr, mr] = await Promise.all([
        supabase.from('v2_mpt4_sections').select('enrolment_id,section_key,mark,mastered').eq('assessment_id', assessmentId).eq('subject_id', sub.data.id).in('enrolment_id', ids),
        supabase.from('v2_academic_marks').select('enrolment_id,score,grade').eq('assessment_id', assessmentId).eq('subject_id', sub.data.id).in('enrolment_id', ids)
      ]);
      if (sr.error) throw sr.error;
      if (mr.error) throw mr.error;
      setSections((sr.data || []) as SectionRow[]);
      setMarks((mr.data || []) as MarkRow[]);
    } catch (e: any) {
      setError(e.message || String(e)); setSections([]); setMarks([]);
    } finally { setLoading(false); }
  }

  const nameById = useMemo(() => new Map(enrolments.map((e) => [e.id, e.name])), [enrolments]);
  const markById = useMemo(() => new Map(marks.map((m) => [m.enrolment_id, m])), [marks]);
  const sectionByKey = useMemo(() => new Map(sections.map((s) => [`${s.enrolment_id}|${s.section_key}`, s])), [sections]);

  const sat = marks.length;
  const gradeCounts = useMemo(() => GRADES.map((g) => ({ grade: g, count: marks.filter((m) => m.grade === g).length })), [marks]);
  const mtm = sat - (gradeCounts.find((g) => g.grade === 'F')?.count || 0);
  const intervention = gradeCounts.find((g) => g.grade === 'F')?.count || 0;
  const scored = marks.filter((m) => m.score !== null);
  const avgPct = scored.length ? scored.reduce((a, m) => a + Number(m.score), 0) / scored.length : null;

  const sectionStats = useMemo(() => subject.sections.map((sec) => {
    const rows = sections.filter((s) => s.section_key === sec.key);
    const withMark = rows.filter((r) => r.mark !== null);
    const avg = withMark.length ? withMark.reduce((a, r) => a + Number(r.mark), 0) / withMark.length : null;
    const yes = rows.filter((r) => r.mastered === true);
    const no = rows.filter((r) => r.mastered === false);
    const judged = yes.length + no.length;
    return {
      ...sec, avg, avgPct: avg === null ? null : (avg / sec.max) * 100,
      yes: yes.length, no: no.length, judged,
      yesPct: judged ? (yes.length / judged) * 100 : 0,
      noNames: no.map((r) => nameById.get(r.enrolment_id) || '—').sort(),
      yesNames: yes.map((r) => nameById.get(r.enrolment_id) || '—').sort()
    };
  }), [subject, sections, nameById]);

  const domainStats = useMemo(() => mpt4Domains(subject).map((domain) => {
    const secs = subject.sections.filter((s) => s.domain === domain);
    const max = secs.reduce((a, s) => a + s.max, 0);
    const totals: number[] = [];
    enrolments.forEach((e) => {
      const vals = secs.map((s) => sectionByKey.get(`${e.id}|${s.key}`)?.mark);
      if (vals.some((v) => v !== null && v !== undefined)) totals.push(vals.reduce<number>((a, v) => a + Number(v || 0), 0));
    });
    const avg = totals.length ? totals.reduce((a, b) => a + b, 0) / totals.length : null;
    return { domain, sections: secs.map((s) => s.label).join(', '), max, avg, avgPct: avg === null ? null : (avg / max) * 100 };
  }), [subject, enrolments, sectionByKey]);

  const pupilRows = useMemo(() => enrolments.filter((e) => markById.has(e.id) || subject.sections.some((s) => sectionByKey.has(`${e.id}|${s.key}`))).map((e) => {
    const m = markById.get(e.id);
    const secs = subject.sections.map((s) => sectionByKey.get(`${e.id}|${s.key}`));
    const total = secs.some((s) => s?.mark !== null && s?.mark !== undefined) ? secs.reduce((a, s) => a + Number(s?.mark || 0), 0) : null;
    return { ...e, secs, total, pct: m?.score ?? null, grade: m?.grade || '—', belum: secs.filter((s) => s?.mastered === false).length };
  }), [enrolments, markById, sectionByKey, subject]);

  const sectionChart = sectionStats.map((s) => ({ label: s.label, pct: Number(s.yesPct.toFixed(1)) }));
  const classDisplay = className === 'ALL' ? 'Semua Kelas Tahun 4' : `4 ${formatClass(className)}`;

  return <>
    <style>{`
      .mpt4-table th,.mpt4-table td{white-space:nowrap;text-align:center}
      .mpt4-table td.left,.mpt4-table th.left{text-align:left}
      .mpt4-table td.name{white-space:normal;min-width:220px;text-align:left;line-height:1.25}
      .mpt4-table th small{display:block;font-weight:600;opacity:.7;font-size:11px}
      .mpt4-belum{color:#ff9aa8;font-weight:800}
      .mpt4-meter{height:8px;border-radius:99px;background:rgba(130,170,210,.18);overflow:hidden;min-width:90px}
      .mpt4-meter>span{display:block;height:100%;background:${ACCENT};border-radius:99px}
      .mpt4-link{background:none;border:0;color:#9feaff;font-weight:800;cursor:pointer;padding:0;text-decoration:underline;text-underline-offset:3px}
      .mpt4-link:disabled{color:inherit;text-decoration:none;cursor:default;opacity:.6}
      .mpt4-grid{display:grid;grid-template-columns:1fr 1.4fr;gap:16px}
      .mpt4-legend{font-size:12px;opacity:.8;margin:8px 0 0}
      @media(max-width:900px){.mpt4-grid{grid-template-columns:1fr}}
      @media print{.mpt4-belum{color:#000;text-decoration:underline}}
    `}</style>
    <PageHeader title="Analisis MPT4" actions={<button className="btn btn-ghost" onClick={() => window.print()}><Printer size={16}/> Cetak</button>} />

    <GlassCard className="filter-card no-print"><div className="filter-grid three">
      <label>Tahun<select value={year} onChange={(e) => setYear(Number(e.target.value))}>{years.map((y) => <option key={y}>{y}</option>)}</select></label>
      <label>Kelas<select value={className} onChange={(e) => setClassName(e.target.value)}><option value="ALL">Semua Kelas Tahun 4</option>{classes.map((c) => <option key={c} value={c}>4 {formatClass(c)}</option>)}</select></label>
      <label>Mata Pelajaran<select value={subjectCode} onChange={(e) => setSubjectCode(e.target.value)}><option value="ALL">Keseluruhan (4 mata pelajaran)</option>{MPT4_SUBJECTS.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}</select></label>
    </div></GlassCard>

    {error && <div className="notice">{error}</div>}
    {!assessmentId && !loading && <div className="notice">Tiada keputusan MPT4 untuk {year}. Muat naik PDF MPT4 di Pengisian AR / UASA (Jenis: MPT4).</div>}

    <div className="pristine-analysis-title">
      <div className="analysis-context"><h2>{classDisplay}<span>{isAll ? 'Keseluruhan' : subject.name} · MPT4</span></h2><p>Matriks Pembelajaran Tahun 4 · Tahun {year}</p></div>
      <div className="context-rule" />
    </div>

    {isAll ? <Mpt4Overview enrolments={enrolments} assessmentId={assessmentId} showClass={className === 'ALL' && classes.length > 1} onNames={setNameList} /> : <>
    <div className="stats-grid six">
      <StatCard icon={Users} label="Bilangan Murid" value={enrolments.length} />
      <StatCard icon={CalendarCheck} label="Ada Keputusan" value={sat} hint={enrolments.length ? `${(sat / enrolments.length * 100).toFixed(1)}%` : '0.0%'} />
      <StatCard icon={Percent} label="Purata Peratus" value={avgPct === null ? '—' : avgPct.toFixed(1)} hint={`Markah penuh ${maxTotal}`} />
      <StatCard icon={Target} label="MTM (A–E)" value={mtm} hint={sat ? `${(mtm / sat * 100).toFixed(1)}%` : '0.0%'} tone="amber" />
      <StatCard icon={AlertTriangle} label="Intervensi (F)" value={intervention} hint={sat ? `${(intervention / sat * 100).toFixed(1)}%` : '0.0%'} tone="red" />
      <StatCard icon={Users} label="Gred A" value={gradeCounts[0].count} hint={sat ? `${(gradeCounts[0].count / sat * 100).toFixed(1)}%` : '0.0%'} />
    </div>

    <div className="mpt4-grid">
      <GlassCard className="chart-card premium-card">
        <div className="card-toolbar"><div><h2>Taburan Gred</h2></div><span className="status-chip">Tekan bar untuk senarai murid</span></div>
        <div style={{ height: 280 }}>{loading ? <div className="empty-inline">Memuatkan…</div> : sat ? <ResponsiveContainer width="100%" height="100%"><BarChart data={gradeCounts} margin={{ top: 26, right: 10, bottom: 6, left: 0 }}><CartesianGrid vertical={false}/><XAxis dataKey="grade" tickLine={false} tick={{ fontSize: 14, fontWeight: 900, fill: '#c3d4e4' }}/><YAxis allowDecimals={false} width={30} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#9fb5ca' }}/><Tooltip formatter={(v) => [`${v} murid`, 'Bilangan']} contentStyle={tooltipStyle}/><Bar dataKey="count" fill={ACCENT} radius={[7, 7, 2, 2]} maxBarSize={54} cursor="pointer" onClick={(d: any) => { const g = String(d?.payload?.grade || d?.grade || ''); setNameList({ title: `Gred ${g}`, subtitle: `${subject.name} · MPT4`, names: marks.filter((m) => m.grade === g).map((m) => nameById.get(m.enrolment_id) || '—').sort() }); }}><LabelList dataKey="count" position="top" formatter={(v: any) => Number(v) ? String(v) : ''}/></Bar></BarChart></ResponsiveContainer> : <div className="empty-inline">Tiada data.</div>}</div>
      </GlassCard>

      <GlassCard className="chart-card premium-card">
        <div className="card-toolbar"><div><h2>Peratus Menguasai Mengikut Bahagian</h2></div></div>
        <div style={{ height: 280 }}>{sat ? <ResponsiveContainer width="100%" height="100%"><BarChart data={sectionChart} layout="vertical" margin={{ top: 6, right: 44, bottom: 6, left: 8 }}><CartesianGrid horizontal={false}/><XAxis type="number" domain={[0, 100]} tickLine={false} tick={{ fontSize: 11, fill: '#9fb5ca' }}/><YAxis type="category" dataKey="label" width={150} tickLine={false} axisLine={false} tick={{ fontSize: 12, fontWeight: 700, fill: '#c3d4e4' }}/><Tooltip formatter={(v) => [`${v}%`, 'Menguasai']} contentStyle={tooltipStyle}/><Bar dataKey="pct" fill={ACCENT} radius={[0, 6, 6, 0]} maxBarSize={26}><LabelList dataKey="pct" position="right" formatter={(v: any) => `${v}%`}/></Bar></BarChart></ResponsiveContainer> : <div className="empty-inline">Tiada data.</div>}</div>
      </GlassCard>
    </div>

    <GlassCard className="summary-panel premium-card">
      <div className="card-toolbar"><div><h2>Penguasaan Mengikut Bahagian</h2></div><span className="status-chip">Tekan bilangan untuk senarai murid</span></div>
      <div className="table-scroll"><table className="data-table mpt4-table"><thead><tr>
        <th className="left">Domain</th><th className="left">Bahagian</th><th>Markah Penuh</th><th>Purata Markah</th><th>Menguasai</th><th>Belum Menguasai</th><th className="left">% Menguasai</th>
      </tr></thead><tbody>{sectionStats.map((s) => <tr key={s.key}>
        <td className="left">{s.domain}</td><td className="left"><strong>{s.label}</strong></td><td>{s.max}</td>
        <td>{s.avg === null ? '—' : `${s.avg.toFixed(1)} (${s.avgPct!.toFixed(0)}%)`}</td>
        <td><button className="mpt4-link" disabled={!s.yes} onClick={() => setNameList({ title: `${s.label} · Menguasai`, subtitle: `${subject.name} · ${s.domain}`, names: s.yesNames })}>{s.yes}</button></td>
        <td><button className="mpt4-link" disabled={!s.no} onClick={() => setNameList({ title: `${s.label} · Belum Menguasai`, subtitle: `${subject.name} · ${s.domain}`, names: s.noNames })}>{s.no}</button></td>
        <td className="left"><div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><div className="mpt4-meter"><span style={{ width: `${s.yesPct}%` }}/></div><strong>{s.judged ? `${s.yesPct.toFixed(1)}%` : '—'}</strong></div></td>
      </tr>)}</tbody></table></div>
    </GlassCard>

    <GlassCard className="summary-panel premium-card">
      <div className="card-toolbar"><div><h2>Purata Mengikut Domain</h2></div></div>
      <div className="table-scroll"><table className="data-table mpt4-table"><thead><tr><th className="left">Domain</th><th className="left">Bahagian</th><th>Markah Penuh</th><th>Purata Markah</th><th>Purata %</th></tr></thead>
        <tbody>{domainStats.map((d) => <tr key={d.domain}><td className="left"><strong>{d.domain}</strong></td><td className="left">{d.sections}</td><td>{d.max}</td><td>{d.avg === null ? '—' : d.avg.toFixed(1)}</td><td>{d.avgPct === null ? '—' : `${d.avgPct.toFixed(1)}%`}</td></tr>)}</tbody></table></div>
    </GlassCard>

    <GlassCard className="summary-panel premium-card">
      <div className="card-toolbar"><div><h2>Keputusan Murid</h2></div><span className="status-chip">{pupilRows.length} murid</span></div>
      <div className="table-scroll"><table className="data-table mpt4-table"><thead><tr>
        <th>Bil</th><th className="left">Nama Murid</th>{className === 'ALL' && classes.length > 1 && <th>Kelas</th>}
        {subject.sections.map((s) => <th key={s.key}>{s.label}<small>/{s.max}</small></th>)}
        <th>Jumlah<small>/{maxTotal}</small></th><th>%</th><th>Gred</th><th>Bahagian Belum Dikuasai</th>
      </tr></thead><tbody>{pupilRows.map((r, i) => <tr key={r.id}>
        <td>{i + 1}</td><td className="name">{r.name}</td>{className === 'ALL' && classes.length > 1 && <td>{formatClass(r.class_name)}</td>}
        {r.secs.map((s, k) => <td key={subject.sections[k].key} className={s?.mastered === false ? 'mpt4-belum' : ''}>{s?.mark === null || s?.mark === undefined ? '—' : Number(s.mark)}</td>)}
        <td><strong>{r.total ?? '—'}</strong></td><td>{r.pct === null ? '—' : Number(r.pct)}</td><td><strong>{r.grade}</strong></td><td>{r.belum}</td>
      </tr>)}</tbody></table></div>
      <p className="mpt4-legend">Markah berwarna merah: Belum Menguasai bahagian tersebut.</p>
    </GlassCard>

    </>}

    {nameList && <div className="grade-modal-backdrop no-print" role="dialog" aria-modal="true" aria-label={nameList.title} onMouseDown={(e) => { if (e.currentTarget === e.target) setNameList(null); }}>
      <div className="grade-modal"><div className="grade-modal-head"><div><span>{nameList.subtitle}</span><h2>{nameList.title}</h2></div><button className="icon-button" onClick={() => setNameList(null)} aria-label="Tutup"><X size={18}/></button></div><div className="grade-modal-count">{nameList.names.length} murid</div>{nameList.names.length ? <ol className="grade-modal-list">{nameList.names.map((n, i) => <li key={`${n}-${i}`}>{n}</li>)}</ol> : <div className="empty-inline">Tiada murid.</div>}</div>
    </div>}
  </>;
}

function formatClass(value: string) { return value ? value.charAt(0) + value.slice(1).toLowerCase() : ''; }
