import { AlertTriangle, Award, CalendarCheck, Percent, Target, Users } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { GlassCard } from './GlassCard';
import { StatCard } from './StatCard';
import { MPT4_SUBJECTS, mpt4Domains, mpt4MaxTotal } from '../lib/mpt4';
import { supabase } from '../lib/supabase';

type Enrolment = { id: string; class_name: string; name: string };
type MarkRow = { enrolment_id: string; subject_id: string; score: number | null; grade: string | null };
type SectionRow = { enrolment_id: string; subject_id: string; section_key: string; mark: number | null; mastered: boolean | null };
type Names = { title: string; subtitle: string; names: string[] };

const GRADES = ['A', 'B', 'C', 'D', 'E', 'F'] as const;
const ACCENT = '#5bc0ff';
const SUBJECT_COUNT = MPT4_SUBJECTS.length;
const tooltipStyle = { background: 'rgba(5,20,39,.97)', border: '1px solid rgba(112,205,255,.38)', borderRadius: 12, color: '#fff', fontSize: 13 };
const pct = (n: number, d: number) => d ? `${(n / d * 100).toFixed(1)}%` : '0.0%';
const short: Record<string, string> = { BM: 'BM', BI: 'BI', MAT: 'MT', SN: 'SN' };

export function Mpt4Overview({ enrolments, assessmentId, showClass, onNames }: { enrolments: Enrolment[]; assessmentId: string | null; showClass: boolean; onNames: (n: Names) => void }) {
  const [subjectIdByCode, setSubjectIdByCode] = useState<Record<string, string>>({});
  const [marks, setMarks] = useState<MarkRow[]>([]);
  const [sections, setSections] = useState<SectionRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    supabase.from('v2_subjects').select('id,code').in('code', MPT4_SUBJECTS.map((s) => s.code)).then(({ data, error }) => {
      if (error) setError(error.message);
      else setSubjectIdByCode(Object.fromEntries((data || []).map((x: any) => [x.code, x.id])));
    });
  }, []);

  useEffect(() => {
    const ids = enrolments.map((e) => e.id);
    const subjectIds = Object.values(subjectIdByCode);
    if (!assessmentId || !ids.length || !subjectIds.length) { setMarks([]); setSections([]); return; }
    setLoading(true); setError('');
    Promise.all([
      supabase.from('v2_academic_marks').select('enrolment_id,subject_id,score,grade').eq('assessment_id', assessmentId).in('subject_id', subjectIds).in('enrolment_id', ids),
      supabase.from('v2_mpt4_sections').select('enrolment_id,subject_id,section_key,mark,mastered').eq('assessment_id', assessmentId).in('subject_id', subjectIds).in('enrolment_id', ids)
    ]).then(([m, s]) => {
      if (m.error) throw m.error;
      if (s.error) throw s.error;
      setMarks((m.data || []) as MarkRow[]);
      setSections((s.data || []) as SectionRow[]);
    }).catch((e) => setError(e.message || String(e))).finally(() => setLoading(false));
  }, [enrolments, assessmentId, subjectIdByCode]);

  const nameById = useMemo(() => new Map(enrolments.map((e) => [e.id, e.name])), [enrolments]);
  const codeBySubjectId = useMemo(() => new Map(Object.entries(subjectIdByCode).map(([c, id]) => [id, c])), [subjectIdByCode]);

  // Per subject: grade spread, average %, MTM and intervention.
  const subjectRows = useMemo(() => MPT4_SUBJECTS.map((s) => {
    const rows = marks.filter((m) => codeBySubjectId.get(m.subject_id) === s.code);
    const counts = Object.fromEntries(GRADES.map((g) => [g, rows.filter((r) => r.grade === g).length])) as Record<string, number>;
    const scored = rows.filter((r) => r.score !== null);
    const avg = scored.length ? scored.reduce((a, r) => a + Number(r.score), 0) / scored.length : null;
    return { code: s.code, name: s.name, sat: rows.length, counts, avg, mtm: rows.length - counts.F, f: counts.F };
  }), [marks, codeBySubjectId]);

  // Per pupil across the 4 subjects.
  const pupils = useMemo(() => enrolments.map((e) => {
    const bySubject = Object.fromEntries(MPT4_SUBJECTS.map((s) => [s.code, marks.find((m) => m.enrolment_id === e.id && codeBySubjectId.get(m.subject_id) === s.code)]));
    const taken = MPT4_SUBJECTS.filter((s) => bySubject[s.code]);
    if (!taken.length) return null;
    const subjectTotals = MPT4_SUBJECTS.map((s) => {
      const rows = sections.filter((x) => x.enrolment_id === e.id && codeBySubjectId.get(x.subject_id) === s.code);
      return rows.length ? rows.reduce((a, r) => a + Number(r.mark || 0), 0) : null;
    });
    const total = subjectTotals.reduce<number>((a, t) => a + (t || 0), 0);
    const scores = taken.map((s) => Number(bySubject[s.code]!.score ?? 0));
    const grades = taken.map((s) => bySubject[s.code]!.grade || '');
    return {
      ...e, bySubject, complete: taken.length === SUBJECT_COUNT,
      total, avg: scores.reduce((a, b) => a + b, 0) / scores.length,
      aCount: grades.filter((g) => g === 'A').length, fCount: grades.filter((g) => g === 'F').length,
      belum: sections.filter((x) => x.enrolment_id === e.id && x.mastered === false).length
    };
  }).filter(Boolean) as any[], [enrolments, marks, sections, codeBySubjectId]);

  const complete = pupils.filter((p) => p.complete);
  const overallAvg = pupils.length ? pupils.reduce((a, p) => a + p.avg, 0) / pupils.length : null;
  const noF = complete.filter((p) => p.fCount === 0);
  const anyF = pupils.filter((p) => p.fCount > 0);
  const allA = complete.filter((p) => p.aCount === SUBJECT_COUNT);
  const maxAll = MPT4_SUBJECTS.reduce((a, s) => a + mpt4MaxTotal(s), 0);

  // Bilangan A: how many pupils got 4A, 3A, ... 0A (pupils who sat all 4 subjects).
  const aBands = useMemo(() => Array.from({ length: SUBJECT_COUNT + 1 }, (_, i) => SUBJECT_COUNT - i).map((n) => ({
    label: `${n}A`, list: complete.filter((p) => p.aCount === n)
  })), [complete]);

  // Domain mastery per subject: share of section results marked Menguasai.
  const domainRows = useMemo(() => MPT4_SUBJECTS.flatMap((s) => mpt4Domains(s).map((domain) => {
    const keys = s.sections.filter((x) => x.domain === domain).map((x) => x.key);
    const rows = sections.filter((x) => codeBySubjectId.get(x.subject_id) === s.code && keys.includes(x.section_key));
    const judged = rows.filter((r) => r.mastered !== null);
    const yes = judged.filter((r) => r.mastered).length;
    return { subject: s.name, domain, sections: s.sections.filter((x) => x.domain === domain).map((x) => x.label).join(', '), judged: judged.length, yes, yesPct: judged.length ? yes / judged.length * 100 : null };
  })), [sections, codeBySubjectId]);

  const chart = subjectRows.map((r) => ({ subject: short[r.code] || r.code, avg: r.avg === null ? 0 : Number(r.avg.toFixed(1)) }));
  const names = (list: any[]) => list.map((p) => p.name).sort();

  if (error) return <div className="notice">{error}</div>;

  return <>
    <div className="stats-grid six">
      <StatCard icon={Users} label="Bilangan Murid" value={enrolments.length} />
      <StatCard icon={CalendarCheck} label="Ada Keputusan" value={pupils.length} hint={pct(pupils.length, enrolments.length)} />
      <StatCard icon={Percent} label="Purata Peratus" value={overallAvg === null ? '—' : overallAvg.toFixed(1)} hint="4 mata pelajaran" />
      <StatCard icon={Award} label={`Semua A (${SUBJECT_COUNT}A)`} value={allA.length} hint={pct(allA.length, complete.length)} />
      <StatCard icon={Target} label="Tiada Gred F" value={noF.length} hint={pct(noF.length, complete.length)} tone="amber" />
      <StatCard icon={AlertTriangle} label="Sekurang-kurangnya 1 F" value={anyF.length} hint={pct(anyF.length, pupils.length)} tone="red" />
    </div>

    <div className="mpt4-grid">
      <GlassCard className="chart-card premium-card">
        <div className="card-toolbar"><div><h2>Purata Peratus Mengikut Mata Pelajaran</h2></div></div>
        <div style={{ height: 280 }}>{loading ? <div className="empty-inline">Memuatkan…</div> : marks.length ? <ResponsiveContainer width="100%" height="100%"><BarChart data={chart} margin={{ top: 26, right: 10, bottom: 6, left: 0 }}><CartesianGrid vertical={false}/><XAxis dataKey="subject" tickLine={false} tick={{ fontSize: 14, fontWeight: 900, fill: '#c3d4e4' }}/><YAxis domain={[0, 100]} width={34} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#9fb5ca' }}/><Tooltip formatter={(v) => [`${v}%`, 'Purata']} contentStyle={tooltipStyle}/><Bar dataKey="avg" fill={ACCENT} radius={[7, 7, 2, 2]} maxBarSize={64}><LabelList dataKey="avg" position="top" formatter={(v: any) => Number(v).toFixed(1)}/></Bar></BarChart></ResponsiveContainer> : <div className="empty-inline">Tiada data.</div>}</div>
      </GlassCard>

      <GlassCard className="chart-card premium-card">
        <div className="card-toolbar"><div><h2>Bilangan Murid Mengikut Bilangan A</h2></div><span className="status-chip">Tekan bilangan untuk senarai murid</span></div>
        <div className="table-scroll"><table className="data-table mpt4-table"><thead><tr><th className="left">Pencapaian</th><th>Bilangan Murid</th><th>%</th></tr></thead>
          <tbody>{aBands.map((b) => <tr key={b.label}><td className="left"><strong>{b.label}</strong></td>
            <td><button className="mpt4-link" disabled={!b.list.length} onClick={() => onNames({ title: b.label, subtitle: 'MPT4 · 4 mata pelajaran', names: names(b.list) })}>{b.list.length}</button></td>
            <td>{pct(b.list.length, complete.length)}</td></tr>)}</tbody></table></div>
        <p className="mpt4-legend">Dikira bagi {complete.length} murid yang ada keputusan keempat-empat mata pelajaran.</p>
      </GlassCard>
    </div>

    <GlassCard className="summary-panel premium-card">
      <div className="card-toolbar"><div><h2>Analisis Gred Mengikut Mata Pelajaran</h2></div><span className="status-chip">Tekan bilangan untuk senarai murid</span></div>
      <div className="table-scroll"><table className="data-table mpt4-table"><thead><tr>
        <th className="left">Mata Pelajaran</th><th>Calon</th>{GRADES.map((g) => <th key={g}>{g}</th>)}<th>Purata %</th><th>MTM (A–E)</th><th>Intervensi (F)</th>
      </tr></thead><tbody>{subjectRows.map((r) => <tr key={r.code}>
        <td className="left"><strong>{r.name}</strong></td><td>{r.sat}</td>
        {GRADES.map((g) => <td key={g}><button className="mpt4-link" disabled={!r.counts[g]} onClick={() => onNames({ title: `${r.name} · Gred ${g}`, subtitle: 'MPT4', names: marks.filter((m) => codeBySubjectId.get(m.subject_id) === r.code && m.grade === g).map((m) => nameById.get(m.enrolment_id) || '—').sort() })}>{r.counts[g]}</button></td>)}
        <td>{r.avg === null ? '—' : r.avg.toFixed(1)}</td><td>{r.mtm} ({pct(r.mtm, r.sat)})</td><td>{r.f} ({pct(r.f, r.sat)})</td>
      </tr>)}</tbody></table></div>
    </GlassCard>

    <GlassCard className="summary-panel premium-card">
      <div className="card-toolbar"><div><h2>Penguasaan Domain Mengikut Mata Pelajaran</h2></div></div>
      <div className="table-scroll"><table className="data-table mpt4-table"><thead><tr><th className="left">Mata Pelajaran</th><th className="left">Domain</th><th className="left">Bahagian</th><th className="left">% Keputusan Menguasai</th></tr></thead>
        <tbody>{domainRows.map((d) => <tr key={d.subject + d.domain}><td className="left"><strong>{d.subject}</strong></td><td className="left">{d.domain}</td><td className="left">{d.sections}</td>
          <td className="left"><div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><div className="mpt4-meter"><span style={{ width: `${d.yesPct ?? 0}%` }}/></div><strong>{d.yesPct === null ? '—' : `${d.yesPct.toFixed(1)}%`}</strong></div></td></tr>)}</tbody></table></div>
      <p className="mpt4-legend">Peratus daripada semua keputusan bahagian dalam domain tersebut yang bertaraf Menguasai.</p>
    </GlassCard>

    <GlassCard className="summary-panel premium-card">
      <div className="card-toolbar"><div><h2>Keputusan Keseluruhan Murid</h2></div><span className="status-chip">{pupils.length} murid</span></div>
      <div className="table-scroll"><table className="data-table mpt4-table"><thead><tr>
        <th>Bil</th><th className="left">Nama Murid</th>{showClass && <th>Kelas</th>}
        {MPT4_SUBJECTS.map((s) => <th key={s.code}>{short[s.code] || s.code}<small>% · Gred</small></th>)}
        <th>Jumlah<small>/{maxAll}</small></th><th>Purata %</th><th>Bil. A</th><th>Bil. F</th><th>Bahagian Belum Dikuasai</th>
      </tr></thead><tbody>{pupils.map((p, i) => <tr key={p.id}>
        <td>{i + 1}</td><td className="name">{p.name}</td>{showClass && <td>{p.class_name.charAt(0) + p.class_name.slice(1).toLowerCase()}</td>}
        {MPT4_SUBJECTS.map((s) => { const m = p.bySubject[s.code]; return <td key={s.code}>{m ? <>{Number(m.score)} · <strong>{m.grade}</strong></> : '—'}</td>; })}
        <td><strong>{p.total}</strong></td><td>{p.avg.toFixed(1)}</td><td>{p.aCount}</td><td>{p.fCount}</td><td>{p.belum}</td>
      </tr>)}</tbody></table></div>
    </GlassCard>
  </>;
}
