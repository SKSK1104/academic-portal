// Matriks Pembelajaran Tahun 4 (MPT4): Tahun 4 only, held after UASA.
// Every subject is out of 50 marks and is split into sections (bahagian),
// each grouped under a domain. This layout follows the MOE
// "Analisis Penguasaan Murid" PDF.

export interface Mpt4Section { key: string; label: string; domain: string; max: number }
export interface Mpt4Subject { code: string; name: string; pdfLabel: string; sections: Mpt4Section[] }

export const MPT4_SUBJECTS: Mpt4Subject[] = [
  { code: 'BM', name: 'BAHASA MELAYU', pdfLabel: 'BAHASA MELAYU', sections: [
    { key: 'A', label: 'Bahagian A', domain: 'Pemahaman', max: 10 },
    { key: 'B', label: 'Bahagian B', domain: 'Pemahaman', max: 10 },
    { key: 'C', label: 'Bahagian C', domain: 'Penulisan', max: 10 },
    { key: 'D', label: 'Bahagian D', domain: 'Penulisan', max: 20 }
  ] },
  { code: 'BI', name: 'BAHASA INGGERIS', pdfLabel: 'BAHASA INGGERIS', sections: [
    { key: 'P1', label: 'Part 1', domain: 'Pemahaman', max: 6 },
    { key: 'P2', label: 'Part 2', domain: 'Pemahaman', max: 7 },
    { key: 'P3', label: 'Part 3', domain: 'Pemahaman', max: 7 },
    { key: 'P4', label: 'Part 4', domain: 'Pemahaman', max: 7 },
    { key: 'P5', label: 'Part 5', domain: 'Penulisan', max: 8 },
    { key: 'P6', label: 'Part 6', domain: 'Penulisan', max: 15 }
  ] },
  { code: 'MAT', name: 'MATEMATIK', pdfLabel: 'MATEMATIK', sections: [
    { key: 'NO', label: 'Nombor & Operasi', domain: 'Mengingat, Memahami dan Mengaplikasi', max: 11 },
    { key: 'PA', label: 'Perkaitan & Algebra', domain: 'Mengingat, Memahami dan Mengaplikasi', max: 2 },
    { key: 'SG', label: 'Sukatan & Geometri', domain: 'Mengingat, Memahami dan Mengaplikasi', max: 11 },
    { key: 'SK', label: 'Statistik & Kebarangkalian', domain: 'Mengingat, Memahami dan Mengaplikasi', max: 2 },
    { key: 'PM', label: 'Penyelesaian Masalah', domain: 'Menganalisis dan Menilai', max: 24 }
  ] },
  { code: 'SN', name: 'SAINS', pdfLabel: 'SAINS', sections: [
    { key: 'A', label: 'Bahagian A', domain: 'Mengetahui', max: 21 },
    { key: 'B', label: 'Bahagian B', domain: 'Mengaplikasi', max: 9 },
    { key: 'C', label: 'Bahagian C', domain: 'Menaakul', max: 20 }
  ] }
];

export const MPT4_CODE = 'MPT4';
export const MPT4_YEAR_LEVEL = 4;

export function mpt4Subject(code: string) { return MPT4_SUBJECTS.find((s) => s.code === code); }
export function mpt4MaxTotal(subject: Mpt4Subject) { return subject.sections.reduce((a, s) => a + s.max, 0); }
export function mpt4Domains(subject: Mpt4Subject) { return [...new Set(subject.sections.map((s) => s.domain))]; }

export interface Mpt4SectionResult { key: string; mark: number; mastered: boolean }
export interface Mpt4ParsedRow {
  subjectCode: string;
  name: string;
  className: string;
  gender: string;
  sections: Mpt4SectionResult[];
  total: number;
  pct: number;
  grade: string;
}
export interface Mpt4ParseResult { rows: Mpt4ParsedRow[]; problems: string[]; year: number | null }

const isInt = (t: string) => /^\d+$/.test(t);

/**
 * Parse the text of the MPT4 "Analisis Penguasaan Murid" PDF.
 * `pages` holds, per page, the text items in reading order.
 */
export function parseMpt4Pages(pages: string[][]): Mpt4ParseResult {
  const rows: Mpt4ParsedRow[] = [];
  const problems: string[] = [];
  let year: number | null = null;

  pages.forEach((rawItems, pageIndex) => {
    const items = rawItems.map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const joined = items.join(' ');
    if (!/MATRIKS PEMBELAJARAN TAHUN 4/i.test(joined)) return;
    const y = joined.match(/TAHUN\s+(20\d\d)/);
    if (y && !year) year = Number(y[1]);
    const subjectMatch = joined.match(/MATA PELAJARAN:\s*(BAHASA MELAYU|BAHASA INGGERIS|MATEMATIK|SAINS)/i);
    const subject = subjectMatch ? MPT4_SUBJECTS.find((s) => s.pdfLabel === subjectMatch[1].toUpperCase()) : undefined;
    if (!subject) { problems.push(`Muka surat ${pageIndex + 1}: mata pelajaran tidak dikenal pasti.`); return; }

    // Start reading after the GRED header.
    let i = items.findIndex((t) => t.toUpperCase() === 'GRED');
    if (i < 0) return;
    i += 1;
    while (i < items.length) {
      if (!isInt(items[i])) { i += 1; continue; }
      const tahunAt = items.findIndex((t, k) => k > i && /^TAHUN\s*\d$/i.test(t));
      if (tahunAt < 0 || tahunAt - i > 4) { i += 1; continue; }
      const name = items.slice(i + 1, tahunAt).join(' ').toUpperCase();
      let k = tahunAt + 1;
      const className = (items[k++] || '').toUpperCase();
      const gender = items[k++] || '';
      k += 1; // Kategori MBPK
      const sections: Mpt4SectionResult[] = [];
      let ok = true;
      for (const sec of subject.sections) {
        const markText = items[k++];
        if (!markText || !isInt(markText)) { ok = false; break; }
        let mastered: boolean;
        if (/^Belum$/i.test(items[k] || '') && /^Menguasai$/i.test(items[k + 1] || '')) { mastered = false; k += 2; }
        else if (/^Belum Menguasai$/i.test(items[k] || '')) { mastered = false; k += 1; }
        else if (/^Menguasai$/i.test(items[k] || '')) { mastered = true; k += 1; }
        else { ok = false; break; }
        const mark = Number(markText);
        if (mark > sec.max) { ok = false; break; }
        sections.push({ key: sec.key, mark, mastered });
      }
      const total = Number(items[k]);
      const pct = Number(items[k + 1]);
      const grade = (items[k + 2] || '').toUpperCase();
      if (!ok || !isInt(items[k] || '') || !isInt(items[k + 1] || '') || !/^[A-F]$/.test(grade)) {
        problems.push(`${subject.name}: baris "${name}" tidak dapat dibaca.`);
        i = tahunAt + 1;
        continue;
      }
      const sum = sections.reduce((a, s) => a + s.mark, 0);
      if (sum !== total) problems.push(`${subject.name}: ${name} — jumlah bahagian (${sum}) tidak sama dengan markah diperoleh (${total}).`);
      rows.push({ subjectCode: subject.code, name, className, gender, sections, total, pct, grade });
      i = k + 3;
    }
  });

  return { rows, problems, year };
}

export async function readMpt4Pdf(file: File): Promise<Mpt4ParseResult> {
  const { GlobalWorkerOptions, getDocument } = await import('pdfjs-dist');
  GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
  const doc = await getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const pages: string[][] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    pages.push(content.items.map((it: any) => String(it.str || '')));
  }
  return parseMpt4Pages(pages);
}

export function mpt4Pct(total: number, subject: Mpt4Subject) {
  return Math.round((total / mpt4MaxTotal(subject)) * 10000) / 100;
}

export interface Mpt4ReportRow {
  assessment: string; school_year: number | null; subject_code: string; subject: string;
  section_key: string; section_label: string; domain: string; sort_order: number;
  max_mark: number; mark: number | null; mastered: boolean | null;
}

/** Groups a pupil's MPT4 section rows by subject, in the MPT4 subject order (latest year only). */
export function groupMpt4ForReport(rows: Mpt4ReportRow[] | undefined) {
  if (!rows?.length) return { year: null as number | null, subjects: [] as Array<{ code: string; name: string; rows: Mpt4ReportRow[]; total: number; max: number }> };
  const year = Math.max(...rows.map((r) => Number(r.school_year || 0)));
  const latest = rows.filter((r) => Number(r.school_year || 0) === year);
  const order = MPT4_SUBJECTS.map((s) => s.code);
  const codes = [...new Set(latest.map((r) => r.subject_code))].sort((a, b) => (order.indexOf(a) + 99 * Number(!order.includes(a))) - (order.indexOf(b) + 99 * Number(!order.includes(b))));
  return {
    year,
    subjects: codes.map((code) => {
      const list = latest.filter((r) => r.subject_code === code).sort((a, b) => a.sort_order - b.sort_order);
      return {
        code, name: list[0]?.subject || code, rows: list,
        total: list.reduce((a, r) => a + Number(r.mark || 0), 0),
        max: list.reduce((a, r) => a + Number(r.max_mark || 0), 0)
      };
    })
  };
}
