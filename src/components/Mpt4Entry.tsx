import { CloudUpload, FileUp, Save, Users, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { GlassCard } from './GlassCard';
import { PageHeader } from './PageHeader';
import { ensureMpt4, getAssessments, getAvailableYears, getClasses } from '../lib/data';
import { gradeFromScore } from '../lib/grade';
import { MPT4_SUBJECTS, MPT4_YEAR_LEVEL, mpt4MaxTotal, mpt4Pct, readMpt4Pdf, type Mpt4ParseResult } from '../lib/mpt4';
import { normName, saveMpt4Subject, type Mpt4SaveRow } from '../lib/mpt4Data';
import { supabase } from '../lib/supabase';

type Cell = { mark: string; mastered: '' | 'Y' | 'N' };
type EntryRow = { enrolmentId: string; name: string; cells: Record<string, Cell> };
type ImportPreview = {
  fileName: string;
  parsed: Mpt4ParseResult;
  matched: Array<{ enrolmentId: string; subjectCode: string; row: Mpt4ParseResult['rows'][number] }>;
  unmatched: string[];
  pupils: number;
};

export function Mpt4Entry({ modeSelect }: { modeSelect: ReactNode }) {
  const [years, setYears] = useState<number[]>([]);
  const [year, setYear] = useState(new Date().getFullYear());
  const [classes, setClasses] = useState<string[]>([]);
  const [className, setClassName] = useState('');
  const [subjectCode, setSubjectCode] = useState(MPT4_SUBJECTS[0].code);
  const [subjectIds, setSubjectIds] = useState<Record<string, string>>({});
  const [rows, setRows] = useState<EntryRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const subject = MPT4_SUBJECTS.find((s) => s.code === subjectCode)!;

  useEffect(() => {
    getAvailableYears().then((ys) => { setYears(ys); setYear(ys[0]); }).catch((e) => setMessage(e.message));
    supabase.from('v2_subjects').select('id,code').in('code', MPT4_SUBJECTS.map((s) => s.code)).then(({ data, error }) => {
      if (error) { setMessage(error.message); return; }
      setSubjectIds(Object.fromEntries((data || []).map((s: any) => [s.code, s.id])));
    });
  }, []);

  useEffect(() => {
    getClasses(year).then((cs) => {
      const t4 = cs.filter((c) => c.yearLevel === MPT4_YEAR_LEVEL).map((c) => c.className);
      setClasses(t4);
      setClassName((cur) => t4.includes(cur) ? cur : (t4[0] || ''));
    }).catch((e) => setMessage(e.message));
  }, [year]);

  useEffect(() => { if (className && subjectIds[subjectCode]) void loadRows(); else setRows([]); }, [year, className, subjectCode, subjectIds]);

  async function loadRows() {
    setLoading(true); setMessage('');
    try {
      const { data: enrolments, error } = await supabase.from('v2_enrolments')
        .select('id,students:v2_students!v2_enrolments_student_id_fkey(name)')
        .eq('school_year', year).eq('class_name', className).eq('is_active', true);
      if (error) throw error;
      const ids = (enrolments || []).map((e: any) => e.id);
      const mpt4 = (await getAssessments(year, 'MPT4')).find((a) => a.code === 'MPT4');
      let sections: any[] = [];
      if (mpt4 && ids.length) {
        const r = await supabase.from('v2_mpt4_sections').select('enrolment_id,section_key,mark,mastered')
          .eq('assessment_id', mpt4.id).eq('subject_id', subjectIds[subjectCode]).in('enrolment_id', ids);
        if (r.error) throw r.error;
        sections = r.data || [];
      }
      const byKey = new Map(sections.map((s) => [`${s.enrolment_id}|${s.section_key}`, s]));
      setRows((enrolments || []).map((e: any) => ({
        enrolmentId: e.id,
        name: e.students?.name || '—',
        cells: Object.fromEntries(subject.sections.map((sec) => {
          const s = byKey.get(`${e.id}|${sec.key}`);
          return [sec.key, { mark: s?.mark === null || s?.mark === undefined ? '' : String(Number(s.mark)), mastered: s?.mastered === true ? 'Y' : s?.mastered === false ? 'N' : '' } as Cell];
        }))
      })).sort((a, b) => a.name.localeCompare(b.name)));
    } catch (e: any) { setMessage(e.message || String(e)); }
    finally { setLoading(false); }
  }

  function updateCell(index: number, key: string, patch: Partial<Cell>) {
    setRows((prev) => prev.map((r, i) => i === index ? { ...r, cells: { ...r.cells, [key]: { ...r.cells[key], ...patch } } } : r));
  }

  function setMark(index: number, key: string, max: number, value: string) {
    if (value === '') { updateCell(index, key, { mark: '' }); return; }
    const n = Math.max(0, Math.min(max, Math.round(Number(value))));
    if (Number.isFinite(n)) updateCell(index, key, { mark: String(n) });
  }

  function rowTotal(r: EntryRow) {
    const marks = subject.sections.map((s) => r.cells[s.key]?.mark).filter((m) => m !== '' && m !== undefined);
    if (!marks.length) return null;
    return marks.reduce((a, m) => a + Number(m), 0);
  }

  async function save() {
    const subjectId = subjectIds[subjectCode];
    if (!subjectId) return;
    setSaving(true); setMessage('');
    try {
      const assessment = await ensureMpt4(year);
      const payload: Mpt4SaveRow[] = rows.map((r) => ({
        enrolmentId: r.enrolmentId,
        sections: Object.fromEntries(subject.sections.map((s) => {
          const c = r.cells[s.key];
          return [s.key, { mark: c.mark === '' ? null : Number(c.mark), mastered: c.mastered === '' ? null : c.mastered === 'Y' }];
        }))
      }));
      await saveMpt4Subject(assessment.id, subjectId, subject, payload, 'manual');
      setMessage(`Markah MPT4 ${subject.name} berjaya disimpan.`);
    } catch (e: any) { setMessage(e.message || String(e)); }
    finally { setSaving(false); }
  }

  async function readPdf(file: File) {
    setMessage(''); setPreview(null);
    try {
      const parsed = await readMpt4Pdf(file);
      if (!parsed.rows.length) { setMessage('PDF ini bukan Analisis Penguasaan Murid MPT4, atau tiada rekod murid dapat dibaca.'); return; }
      const pdfYear = parsed.year || year;
      const { data: enrolments, error } = await supabase.from('v2_enrolments')
        .select('id,class_name,students:v2_students!v2_enrolments_student_id_fkey(name)')
        .eq('school_year', pdfYear).eq('year_level', MPT4_YEAR_LEVEL).eq('is_active', true);
      if (error) throw error;
      const byName = new Map<string, string>();
      (enrolments || []).forEach((e: any) => { if (e.students?.name) byName.set(normName(e.students.name), e.id); });
      const matched: ImportPreview['matched'] = [];
      const unmatched = new Set<string>();
      parsed.rows.forEach((row) => {
        const id = byName.get(normName(row.name));
        if (id) matched.push({ enrolmentId: id, subjectCode: row.subjectCode, row });
        else unmatched.add(row.name);
      });
      if (pdfYear !== year) setYear(pdfYear);
      setPreview({ fileName: file.name, parsed, matched, unmatched: [...unmatched], pupils: new Set(matched.map((m) => m.enrolmentId)).size });
    } catch (e: any) { setMessage(e.message || String(e)); }
    finally { if (fileRef.current) fileRef.current.value = ''; }
  }

  async function confirmImport() {
    if (!preview) return;
    setSaving(true); setMessage('');
    try {
      const assessment = await ensureMpt4(preview.parsed.year || year);
      let saved = 0;
      for (const s of MPT4_SUBJECTS) {
        const subjectId = subjectIds[s.code];
        const items = preview.matched.filter((m) => m.subjectCode === s.code);
        if (!subjectId || !items.length) continue;
        const payload: Mpt4SaveRow[] = items.map((m) => ({
          enrolmentId: m.enrolmentId,
          grade: m.row.grade,
          sections: Object.fromEntries(m.row.sections.map((x) => [x.key, { mark: x.mark, mastered: x.mastered }]))
        }));
        saved += (await saveMpt4Subject(assessment.id, subjectId, s, payload, 'pdf')).saved;
      }
      setPreview(null);
      setMessage(`Import MPT4 berjaya: ${saved} keputusan mata pelajaran disimpan.`);
      await loadRows();
    } catch (e: any) { setMessage(e.message || String(e)); }
    finally { setSaving(false); }
  }

  const subjectsInPreview = useMemo(() => preview ? MPT4_SUBJECTS.filter((s) => preview.matched.some((m) => m.subjectCode === s.code)).map((s) => s.name) : [], [preview]);
  const max = mpt4MaxTotal(subject);

  return <>
    <style>{`
      .mpt4-entry-table{width:max-content!important;min-width:100%!important}
      .mpt4-entry-table th,.mpt4-entry-table td{white-space:nowrap!important;text-align:center}
      .mpt4-entry-table td.student-name,.mpt4-entry-table th.student-name{text-align:left;min-width:230px;max-width:230px;white-space:normal!important;line-height:1.25}
      .mpt4-entry-table input{width:58px!important;min-width:58px!important;text-align:center!important}
      .mpt4-entry-table select{width:118px!important;min-width:118px!important;padding:6px 8px!important;font-size:12px!important}
      .mpt4-entry-table th small{display:block;font-weight:600;opacity:.7;font-size:11px}
      .mpt4-entry-table .mpt4-sec-cell{display:flex;gap:6px;align-items:center;justify-content:center}
      .mpt4-entry-table .mpt4-total{font-weight:900}
    `}</style>
    <PageHeader title="Pengisian AR / UASA" actions={<>
      <input ref={fileRef} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void readPdf(f); }}/>
      <button className="btn btn-ghost" onClick={() => fileRef.current?.click()} disabled={saving}><FileUp size={16}/> Muat Naik PDF MPT4</button>
      <button className="btn btn-primary" onClick={save} disabled={saving || !rows.length}><CloudUpload size={16}/>{saving ? 'Menyimpan...' : 'Simpan'}</button>
    </>} />

    <GlassCard className="filter-card">
      <div className="filter-grid three">
        {modeSelect}
        <label>Tahun<select value={year} onChange={(e) => setYear(Number(e.target.value))}>{years.map((y) => <option key={y}>{y}</option>)}</select></label>
        <label>Kelas<select value={className} onChange={(e) => setClassName(e.target.value)}>{classes.map((c) => <option key={c} value={c}>4 {formatClass(c)}</option>)}</select></label>
        <label>Mata Pelajaran<select value={subjectCode} onChange={(e) => setSubjectCode(e.target.value)}>{MPT4_SUBJECTS.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}</select></label>
      </div>
    </GlassCard>

    {preview && <GlassCard className="table-card">
      <div className="card-toolbar"><div><h2>Semakan Import MPT4</h2><p>{preview.fileName}</p></div><button className="icon-button" aria-label="Batal" onClick={() => setPreview(null)}><X size={18}/></button></div>
      <div className="notice success">{preview.pupils} murid Tahun 4 sepadan · {preview.matched.length} keputusan · {subjectsInPreview.join(', ')}</div>
      {preview.unmatched.length > 0 && <div className="notice">Tidak sepadan dengan senarai murid ({preview.unmatched.length}): {preview.unmatched.join(', ')}. Keputusan ini tidak akan disimpan.</div>}
      {preview.parsed.problems.map((p) => <div className="notice" key={p}>{p}</div>)}
      <div className="table-footer"><button className="btn btn-ghost" onClick={() => setPreview(null)}>Batal</button><button className="btn btn-primary" onClick={confirmImport} disabled={saving || !preview.matched.length}><Save size={16}/>{saving ? 'Menyimpan...' : 'Simpan Import'}</button></div>
    </GlassCard>}

    <GlassCard className="table-card ar-entry-card">
      <div className="card-toolbar"><div><h2>4 {formatClass(className)} · MPT4</h2><p>{subject.name} · /{max} markah</p></div><div className="status-chip"><Users size={15}/>{rows.length} murid</div></div>
      {message && <div className={message.includes('berjaya') ? 'notice success' : 'notice'}>{message}</div>}
      {!classes.length && <div className="notice">Tiada kelas Tahun 4 untuk {year}.</div>}
      <div className="table-scroll ar-entry-scroll">
        <table className="data-table mark-table mpt4-entry-table"><thead><tr>
          <th>Bil</th><th className="student-name">Nama Murid</th>
          {subject.sections.map((s) => <th key={s.key}>{s.label} [{s.max}]<small>{s.domain}</small></th>)}
          <th>Jumlah<small>/{max}</small></th><th>%</th><th>Gred</th>
        </tr></thead>
          <tbody>{loading ? <tr><td colSpan={5 + subject.sections.length}>Memuatkan...</td></tr> : rows.map((r, i) => {
            const total = rowTotal(r);
            const pct = total === null ? null : mpt4Pct(total, subject);
            return <tr key={r.enrolmentId}><td>{i + 1}</td><td className="student-name">{r.name}</td>
              {subject.sections.map((s) => <td key={s.key}><div className="mpt4-sec-cell">
                <input type="number" min="0" max={s.max} value={r.cells[s.key]?.mark ?? ''} onChange={(e) => setMark(i, s.key, s.max, e.target.value)}/>
                <select value={r.cells[s.key]?.mastered ?? ''} onChange={(e) => updateCell(i, s.key, { mastered: e.target.value as Cell['mastered'] })}>
                  <option value="">—</option><option value="Y">Menguasai</option><option value="N">Belum Menguasai</option>
                </select>
              </div></td>)}
              <td className="mpt4-total">{total ?? '—'}</td><td>{pct === null ? '—' : pct}</td><td className="mpt4-total">{pct === null ? '—' : gradeFromScore(pct)}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>
      <div className="table-footer"><button className="btn btn-primary" onClick={save} disabled={saving || !rows.length}><Save size={16}/> Simpan Perubahan</button></div>
    </GlassCard>
  </>;
}

function formatClass(value: string) { return value ? value.charAt(0) + value.slice(1).toLowerCase() : ''; }
