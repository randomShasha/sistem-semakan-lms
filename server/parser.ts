import crypto from 'crypto';
import * as XLSX from 'xlsx';
import { GoogleGenAI } from '@google/genai';
import { normalizeFormLevel, type FormLevel } from '../src/shared/lmsLogic.ts';
import type { ParsedPreviewRow, StudentRecord } from '../src/shared/types.ts';

const GEMINI_MODEL = 'gemini-helium';

function getGeminiClient(): GoogleGenAI {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is not configured. Please check the Settings > Secrets panel.');
  }
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const EXTRACTION_SCHEMA = {
  type: 'array',
  items: {
    type: 'object',
    properties: {
      studentName: { type: 'string', description: 'Full student name' },
      icNumber: { type: 'string', description: 'MyKad/IC number or student ID if present, else empty string' },
      formLevel: { type: 'string', description: 'Tingkatan 4 or Tingkatan 5' },
      className: { type: 'string', description: 'Class name e.g. 4 Bestari or 5 Amanah' },
      examSession: { type: 'string', description: 'Exam name/session if present, else empty string' },
      bmRaw: { type: 'string', description: 'Bahasa Melayu numeric score (0-100), SPM grade (A+ to G), or TH if absent' },
      sejarahRaw: { type: 'string', description: 'Sejarah numeric score (0-100), SPM grade (A+ to G), or TH if absent' },
      notes: { type: 'string', description: 'Optional remarks/attendance notes' },
    },
    required: ['studentName', 'bmRaw', 'sejarahRaw'],
  },
};

const SYSTEM_INSTRUCTION = `You are a Malaysian secondary school examination data extraction engine for Sistem Semakan LMS (Layak Mendapat Sijil).
Extract every student row from the provided mark sheet (PDF, image, Excel, or CSV).
Rules:
1. Extract Bahasa Melayu (BM / B.M / Bahasa Malaysia) and Sejarah (SEJ / Sej.) results accurately.
2. Preserve numeric marks (0-100), SPM grades (A+, A, A-, B+, B, C+, C, D, E, G), or attendance absence codes.
3. Convert any absence indicator ("TH", "Tidak Hadir", "ABS", "Absent", blank missing mark) to "TH".
4. Normalize formLevel strictly to "Tingkatan 4" or "Tingkatan 5" (infer from class name like "4 Bestari" -> "Tingkatan 4", "5 Cekal" -> "Tingkatan 5", or use the provided default).
5. Do NOT include summary rows, class averages, headers, footers, or teacher names as students.
6. Preserve exact Malaysian student names (including bin / binti / A/L / A/P).`;

interface RawExtractedStudent {
  studentName?: string;
  icNumber?: string;
  formLevel?: string;
  className?: string;
  examSession?: string;
  bmRaw?: string | number;
  sejarahRaw?: string | number;
  notes?: string;
}

function normalizeExtractedRows(
  rawList: RawExtractedStudent[],
  defaults: { defaultForm: FormLevel; defaultClass: string; defaultSession: string }
): ParsedPreviewRow[] {
  return rawList
    .filter((item) => item && typeof item.studentName === 'string' && item.studentName.trim().length > 0)
    .map((item) => {
      const className = (item.className || defaults.defaultClass || '4 Bestari').trim().slice(0, 60);
      const formLevel = item.formLevel
        ? normalizeFormLevel(item.formLevel, className)
        : normalizeFormLevel(defaults.defaultForm, className);
      const examSession = (item.examSession || defaults.defaultSession || 'PPT 2026').trim().slice(0, 80);

      return {
        tempId: crypto.randomUUID(),
        studentName: String(item.studentName).trim().slice(0, 120),
        icNumber: String(item.icNumber || '').trim().slice(0, 32),
        formLevel,
        className,
        examSession,
        bmRaw: String(item.bmRaw ?? 'TH').trim().toUpperCase().slice(0, 16) || 'TH',
        sejarahRaw: String(item.sejarahRaw ?? 'TH').trim().toUpperCase().slice(0, 16) || 'TH',
        notes: String(item.notes || '').trim().slice(0, 200),
      };
    });
}

function mapGeminiError(error: unknown): Error {
  const msg = error instanceof Error ? error.message : String(error);
  if (msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID') || msg.includes('403')) {
    return new Error('Gemini API key could not be verified. Please check your key in the Settings > Secrets panel.');
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    return new Error('AI parsing quota limit reached. Please try again shortly or check your billing tier in Settings > Secrets.');
  }
  return new Error(`Document parsing failed: ${msg}`);
}

export async function parseMarkSheetWithGemini(
  buffer: Buffer,
  originalName: string,
  mimeType: string,
  defaults: { defaultForm: FormLevel; defaultClass: string; defaultSession: string }
): Promise<ParsedPreviewRow[]> {
  const ai = getGeminiClient();
  const ext = originalName.toLowerCase().split('.').pop() || '';
  const defaultContext = `Defaults if missing in document -> Form: ${defaults.defaultForm}, Class: ${defaults.defaultClass || 'detect from file'}, Exam Session: ${defaults.defaultSession}.`;

  try {
    let inputContent: Array<Record<string, unknown>>;

    if (ext === 'xlsx' || ext === 'xls' || ext === 'csv' || mimeType.includes('spreadsheet') || mimeType.includes('csv')) {
      const workbook = XLSX.read(buffer, { type: 'buffer' });
      const sheetsText: string[] = [];
      for (const sheetName of workbook.SheetNames.slice(0, 6)) {
        const sheet = workbook.Sheets[sheetName];
        if (!sheet) continue;
        const csv = XLSX.utils.sheet_to_csv(sheet, { blankrows: false });
        if (csv.trim()) {
          sheetsText.push(`--- Sheet: ${sheetName} ---\n${csv.slice(0, 45000)}`);
        }
      }
      if (sheetsText.length === 0) {
        throw new Error('The uploaded spreadsheet appears to be empty.');
      }
      inputContent = [
        {
          type: 'text',
          text: `Extract all student BM and Sejarah records from this spreadsheet (${originalName}).\n${defaultContext}\n\n${sheetsText.join('\n\n')}`,
        },
      ];
    } else if (ext === 'pdf' || mimeType === 'application/pdf') {
      inputContent = [
        {
          type: 'document',
          mime_type: 'application/pdf',
          data: buffer.toString('base64'),
        },
        {
          type: 'text',
          text: `Extract all student Bahasa Melayu (BM) and Sejarah records from this PDF mark sheet (${originalName}).\n${defaultContext}`,
        },
      ];
    } else if (['png', 'jpg', 'jpeg'].includes(ext) || mimeType.startsWith('image/')) {
      const resolvedMime = ext === 'png' ? 'image/png' : 'image/jpeg';
      inputContent = [
        {
          type: 'image',
          mime_type: resolvedMime,
          data: buffer.toString('base64'),
        },
        {
          type: 'text',
          text: `Extract all student Bahasa Melayu (BM) and Sejarah records from this mark sheet image (${originalName}).\n${defaultContext}`,
        },
      ];
    } else {
      throw new Error('Unsupported file format. Upload PDF, Excel (.xlsx/.xls), CSV, PNG, or JPG files.');
    }

    const interaction = await ai.interactions.create({
      model: GEMINI_MODEL,
      input: inputContent as never,
      system_instruction: SYSTEM_INSTRUCTION,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: EXTRACTION_SCHEMA,
      },
    });

    const jsonText = interaction.output_text?.trim() || '[]';
    const parsed = JSON.parse(jsonText) as RawExtractedStudent[];
    if (!Array.isArray(parsed)) {
      throw new Error('Unexpected response format returned by the document parser.');
    }
    return normalizeExtractedRows(parsed, defaults);
  } catch (error) {
    throw mapGeminiError(error);
  }
}

export function buildStudentsExcelBuffer(students: StudentRecord[]): Buffer {
  const rows = students.map((s, idx) => ({
    'Bil': idx + 1,
    'Nama Murid': s.studentName,
    'No. KP / ID': s.icNumber,
    'Tingkatan': s.formLevel,
    'Kelas': s.className,
    'Sesi Peperiksaan': s.examSession,
    'Markah/Gred BM': s.bmRaw,
    'Gred BM': s.bmGrade,
    'Status BM': s.bmOutcome,
    'Markah/Gred Sejarah': s.sejarahRaw,
    'Gred Sejarah': s.sejarahGrade,
    'Status Sejarah': s.sejarahOutcome,
    'Status LMS': s.eligibilityLabel,
    'Ada TH': s.hasTH ? `Ya (${s.thSubjects.join(', ')})` : 'Tidak',
    'Catatan': s.notes,
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);
  worksheet['!cols'] = [
    { wch: 5 },
    { wch: 30 },
    { wch: 16 },
    { wch: 14 },
    { wch: 14 },
    { wch: 18 },
    { wch: 14 },
    { wch: 9 },
    { wch: 10 },
    { wch: 16 },
    { wch: 12 },
    { wch: 12 },
    { wch: 32 },
    { wch: 24 },
    { wch: 24 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Semakan LMS');
  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

export function buildSampleTemplateBuffer(): Buffer {
  const rows = [
    {
      'NAMA MURID': 'AHMAD DANIAL BIN HAKIM',
      'NO. KP': '090412-10-1231',
      'TINGKATAN': 'Tingkatan 5',
      'KELAS': '5 Amanah',
      'SESI PEPERIKSAAN': 'Percubaan SPM 2026',
      'BAHASA MELAYU': 78,
      'SEJARAH': 64,
      'CATATAN': '',
    },
    {
      'NAMA MURID': 'NUR AISYAH BINTI RAZAK',
      'NO. KP': '090821-14-0842',
      'TINGKATAN': 'Tingkatan 5',
      'KELAS': '5 Amanah',
      'SESI PEPERIKSAAN': 'Percubaan SPM 2026',
      'BAHASA MELAYU': 'B+',
      'SEJARAH': 35,
      'CATATAN': 'Perlu kelas tambahan Sejarah',
    },
    {
      'NAMA MURID': 'KAVITHA A/P SUBRAMANIAM',
      'NO. KP': '091103-08-0516',
      'TINGKATAN': 'Tingkatan 5',
      'KELAS': '5 Cekal',
      'SESI PEPERIKSAAN': 'Percubaan SPM 2026',
      'BAHASA MELAYU': 'TH',
      'SEJARAH': 'TH',
      'CATATAN': 'Sakit - sijil cuti perubatan',
    },
  ];
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Template LMS');
  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}
