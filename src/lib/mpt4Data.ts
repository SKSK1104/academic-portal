import { gradeFromScore } from './grade';
import { mpt4Pct, type Mpt4Subject } from './mpt4';
import { supabase } from './supabase';

export interface Mpt4SaveRow {
  enrolmentId: string;
  sections: Record<string, { mark: number | null; mastered: boolean | null }>;
  grade?: string | null;
}

export interface Mpt4SectionRecord {
  assessment_id: string;
  enrolment_id: string;
  subject_id: string;
  section_key: string;
  mark: number | null;
  mastered: boolean | null;
}

/** Saves section marks and the overall result (peratus + gred) for one subject. */
export async function saveMpt4Subject(assessmentId: string, subjectId: string, subject: Mpt4Subject, rows: Mpt4SaveRow[], source: 'manual' | 'pdf') {
  const now = new Date().toISOString();
  const sectionPayload: any[] = [];
  const markPayload: any[] = [];
  const cleared: string[] = [];

  rows.forEach((row) => {
    const filled = subject.sections.filter((s) => row.sections[s.key]?.mark !== null && row.sections[s.key]?.mark !== undefined);
    if (!filled.length) { cleared.push(row.enrolmentId); return; }
    subject.sections.forEach((s, i) => {
      const value = row.sections[s.key];
      sectionPayload.push({
        assessment_id: assessmentId, enrolment_id: row.enrolmentId, subject_id: subjectId,
        section_key: s.key, section_label: s.label, domain: s.domain, sort_order: i + 1, max_mark: s.max,
        mark: value?.mark ?? null, mastered: value?.mastered ?? null, source, updated_at: now
      });
    });
    const total = filled.reduce((a, s) => a + Number(row.sections[s.key].mark), 0);
    const pct = mpt4Pct(total, subject);
    markPayload.push({
      assessment_id: assessmentId, enrolment_id: row.enrolmentId, subject_id: subjectId,
      score: pct, grade: row.grade || gradeFromScore(pct), source, updated_at: now
    });
  });

  if (sectionPayload.length) {
    const r = await supabase.from('v2_mpt4_sections').upsert(sectionPayload, { onConflict: 'assessment_id,enrolment_id,subject_id,section_key' });
    if (r.error) throw r.error;
  }
  if (markPayload.length) {
    const r = await supabase.from('v2_academic_marks').upsert(markPayload, { onConflict: 'assessment_id,enrolment_id,subject_id' });
    if (r.error) throw r.error;
  }
  if (cleared.length) {
    const a = await supabase.from('v2_mpt4_sections').delete().eq('assessment_id', assessmentId).eq('subject_id', subjectId).in('enrolment_id', cleared);
    if (a.error) throw a.error;
    const b = await supabase.from('v2_academic_marks').delete().eq('assessment_id', assessmentId).eq('subject_id', subjectId).in('enrolment_id', cleared);
    if (b.error) throw b.error;
  }
  return { saved: markPayload.length, cleared: cleared.length };
}

export function normName(value: string) {
  return value.toUpperCase().replace(/[^A-Z0-9@' ]/g, ' ').replace(/\s+/g, ' ').trim();
}
