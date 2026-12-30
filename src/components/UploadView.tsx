import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  Check,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { api } from '../lib/api.ts';
import { supabaseDb } from '../lib/supabaseDb.ts';
import { evaluateEligibility, type FormLevel } from '../shared/lmsLogic.ts';
import type { AuthUser, ParsedPreviewRow, UploadedFileRecord } from '../shared/types.ts';
import { EligibilityBadge } from './StatusBadge.tsx';

interface UploadViewProps {
  currentUser: AuthUser;
  files: UploadedFileRecord[];
  onRefresh: () => Promise<void>;
  onSavedBatch: (count: number) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function UploadView({ currentUser, files, onRefresh, onSavedBatch }: UploadViewProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [defaultForm, setDefaultForm] = useState<FormLevel>('Tingkatan 5');
  const [defaultClass, setDefaultClass] = useState('');
  const [defaultSession, setDefaultSession] = useState('Percubaan SPM 2026');
  const [dragging, setDragging] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [previewRows, setPreviewRows] = useState<ParsedPreviewRow[]>([]);
  const [activeFile, setActiveFile] = useState<UploadedFileRecord | null>(null);

  async function processFile(file: File) {
    setError('');
    setNotice('');
    setParsing(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('defaultForm', defaultForm);
      formData.append('defaultClass', defaultClass);
      formData.append('defaultSession', defaultSession);

      const res = await api.parseUpload(formData);
      const savedFile = await supabaseDb.saveUploadedFileMetadataAndStorage(
        file,
        defaultSession,
        res.file.formLevel,
        res.rows.length,
        currentUser.name
      );
      setActiveFile(savedFile);
      setPreviewRows(res.rows);
      if (res.rows.length === 0) {
        setError('No student rows were detected in this file. You can add rows manually below.');
      } else {
        setNotice(`Extracted ${res.rows.length} student row${res.rows.length === 1 ? '' : 's'} from ${savedFile.originalName}. Review and edit before saving.`);
      }
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to parse uploaded mark sheet.');
    } finally {
      setParsing(false);
    }
  }

  function handleFileInput(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) {
      void processFile(file);
    }
    e.target.value = '';
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processFile(file);
    }
  }

  function updateRow(tempId: string, field: keyof ParsedPreviewRow, value: string) {
    setPreviewRows((prev) =>
      prev.map((row) => (row.tempId === tempId ? { ...row, [field]: value } : row))
    );
  }

  function addBlankRow() {
    setPreviewRows((prev) => [
      ...prev,
      {
        tempId: crypto.randomUUID(),
        studentName: '',
        icNumber: '',
        formLevel: defaultForm,
        className: defaultClass || (defaultForm === 'Tingkatan 5' ? '5 Amanah' : '4 Bestari'),
        examSession: defaultSession,
        bmRaw: '',
        sejarahRaw: '',
        notes: '',
      },
    ]);
  }

  function removeRow(tempId: string) {
    setPreviewRows((prev) => prev.filter((r) => r.tempId !== tempId));
  }

  async function handleSaveAll() {
    const valid = previewRows.filter((r) => r.studentName.trim().length > 0);
    if (valid.length === 0) {
      setError('Add at least one student name before saving.');
      return;
    }
    setError('');
    setSaving(true);
    try {
      const savedCount = await supabaseDb.batchSaveStudents(valid, activeFile?.id ?? null);
      setPreviewRows([]);
      setActiveFile(null);
      setNotice(`Saved ${savedCount} student records to Supabase.`);
      await onRefresh();
      onSavedBatch(savedCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save records.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Upload Dropzone & Defaults */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-[#0F172A]">
              Smart Mark Sheet Upload &amp; Auto-Fill
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Upload PDF, Excel (.xlsx/.xls), CSV, or scanned image mark sheets to extract Bahasa Melayu and Sejarah results into an editable preview table.
            </p>
          </div>
          <button
            type="button"
            onClick={() => supabaseDb.downloadTemplate()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Download Excel Template</span>
          </button>
        </div>

        <div className="grid sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="up-form" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Default Form (if missing)
            </label>
            <select
              id="up-form"
              value={defaultForm}
              onChange={(e) => setDefaultForm(e.target.value as FormLevel)}
              className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-[#0F172A]"
            >
              <option value="Tingkatan 4">Tingkatan 4</option>
              <option value="Tingkatan 5">Tingkatan 5</option>
            </select>
          </div>
          <div>
            <label htmlFor="up-class" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Default Class (optional)
            </label>
            <input
              id="up-class"
              type="text"
              value={defaultClass}
              onChange={(e) => setDefaultClass(e.target.value)}
              placeholder="Auto-detect from file"
              className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm text-[#0F172A]"
            />
          </div>
          <div>
            <label htmlFor="up-session" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Exam Session
            </label>
            <input
              id="up-session"
              type="text"
              value={defaultSession}
              onChange={(e) => setDefaultSession(e.target.value)}
              placeholder="e.g. Percubaan SPM 2026"
              className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm text-[#0F172A]"
            />
          </div>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          onClick={() => !parsing && inputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ' ') && !parsing) {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          className={`border-2 border-dashed rounded-xl p-8 text-center transition-colors cursor-pointer ${
            dragging
              ? 'border-[#059669] bg-emerald-50'
              : 'border-slate-300 bg-slate-50/60 hover:border-slate-400'
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,.xlsx,.xls,.csv,.png,.jpg,.jpeg"
            className="hidden"
            onChange={handleFileInput}
          />
          {parsing ? (
            <div className="flex flex-col items-center gap-2.5">
              <Loader2 className="h-7 w-7 text-[#059669] animate-spin" aria-hidden="true" />
              <p className="text-sm font-semibold text-[#0F172A]">
                Parsing mark sheet and mapping BM &amp; Sejarah columns...
              </p>
              <p className="text-xs text-slate-500">
                Raw attachment is stored securely in your private app-files vault.
              </p>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2">
              <div className="h-11 w-11 rounded-lg bg-[#0F172A] text-white flex items-center justify-center">
                <Upload className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="text-sm font-semibold text-[#0F172A]">
                Drop a mark sheet here or click to browse
              </p>
              <p className="text-xs text-slate-500">
                Supports PDF, Excel (.xlsx, .xls), CSV, PNG, JPG · Max 15 MB
              </p>
            </div>
          )}
        </div>

        {error && (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}
        {notice && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            {notice}
          </div>
        )}
      </div>

      {/* Editable Preview Table */}
      {previewRows.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-[#0F172A]">
                Editable Preview ({previewRows.length} rows)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {activeFile ? `Source: ${activeFile.originalName} · ` : ''}
                Edits recalculate LMS status live before saving to the database
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={addBlankRow}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add Row</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSaveAll()}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#059669] rounded-lg hover:bg-[#047857] disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{saving ? 'Saving...' : `Save All (${previewRows.length})`}</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-3 min-w-[200px]">Student Name</th>
                  <th className="py-2.5 px-2 min-w-[130px]">IC / ID</th>
                  <th className="py-2.5 px-2 min-w-[130px]">Form</th>
                  <th className="py-2.5 px-2 min-w-[110px]">Class</th>
                  <th className="py-2.5 px-2 min-w-[90px]">BM</th>
                  <th className="py-2.5 px-2 min-w-[90px]">Sejarah</th>
                  <th className="py-2.5 px-3 min-w-[180px]">Live Status</th>
                  <th className="py-2.5 px-3 text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {previewRows.map((row) => {
                  const evalRes = evaluateEligibility(row.bmRaw || 'TH', row.sejarahRaw || 'TH');
                  return (
                    <tr key={row.tempId}>
                      <td className="py-2 px-3">
                        <input
                          type="text"
                          value={row.studentName}
                          onChange={(e) => updateRow(row.tempId, 'studentName', e.target.value)}
                          className="w-full h-9 rounded-md border border-slate-300 px-2.5 text-xs text-[#0F172A]"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="text"
                          value={row.icNumber}
                          onChange={(e) => updateRow(row.tempId, 'icNumber', e.target.value)}
                          className="w-full h-9 rounded-md border border-slate-300 px-2 text-xs font-mono text-[#0F172A]"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <select
                          value={row.formLevel}
                          onChange={(e) => updateRow(row.tempId, 'formLevel', e.target.value)}
                          className="w-full h-9 rounded-md border border-slate-300 px-2 text-xs bg-white text-[#0F172A]"
                        >
                          <option value="Tingkatan 4">Tingkatan 4</option>
                          <option value="Tingkatan 5">Tingkatan 5</option>
                        </select>
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="text"
                          value={row.className}
                          onChange={(e) => updateRow(row.tempId, 'className', e.target.value)}
                          className="w-full h-9 rounded-md border border-slate-300 px-2 text-xs text-[#0F172A]"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="text"
                          value={row.bmRaw}
                          onChange={(e) => updateRow(row.tempId, 'bmRaw', e.target.value.toUpperCase())}
                          placeholder="0-100/G/TH"
                          className="w-full h-9 rounded-md border border-slate-300 px-2 text-xs font-mono text-[#0F172A]"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="text"
                          value={row.sejarahRaw}
                          onChange={(e) => updateRow(row.tempId, 'sejarahRaw', e.target.value.toUpperCase())}
                          placeholder="0-100/G/TH"
                          className="w-full h-9 rounded-md border border-slate-300 px-2 text-xs font-mono text-[#0F172A]"
                        />
                      </td>
                      <td className="py-2 px-3">
                        <EligibilityBadge category={evalRes.category} compact />
                      </td>
                      <td className="py-2 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => removeRow(row.tempId)}
                          aria-label="Remove row"
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Private app-files Vault */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h3 className="font-display text-base font-bold text-[#0F172A]">
            Uploaded Mark Sheet Vault (app-files)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Raw PDF, Excel, and CSV attachments archived for verification and audit
          </p>
        </div>

        {files.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No uploaded attachments yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-5">File</th>
                  <th className="py-2.5 px-4">Session &amp; Form</th>
                  <th className="py-2.5 px-4">Rows</th>
                  <th className="py-2.5 px-4">Size</th>
                  <th className="py-2.5 px-4">Uploaded By</th>
                  <th className="py-2.5 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {files.map((f) => {
                  const isSheet = /\.(xlsx|xls|csv)$/i.test(f.originalName);
                  return (
                    <tr key={f.id} className="hover:bg-slate-50/80">
                      <td className="py-2.5 px-5">
                        <div className="flex items-center gap-2.5">
                          {isSheet ? (
                            <FileSpreadsheet className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
                          ) : (
                            <FileText className="h-4 w-4 text-slate-600 shrink-0" aria-hidden="true" />
                          )}
                          <span className="font-medium text-[#0F172A] truncate max-w-[240px]" title={f.originalName}>
                            {f.originalName}
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap text-xs text-slate-600">
                        {f.examSession} · {f.formLevel}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs text-[#0F172A] tabular-nums">
                        {f.extractedCount}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-500 tabular-nums">
                        {formatBytes(f.sizeBytes)}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {f.uploadedByName}
                      </td>
                      <td className="py-2.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await supabaseDb.downloadUploadedFile(f.storedName, f.originalName);
                              } catch (err) {
                                setError(err instanceof Error ? err.message : 'Unable to download file.');
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                          >
                            <Download className="h-3 w-3" aria-hidden="true" />
                            <span>Download</span>
                          </button>
                          {(f.uploadedBy === currentUser.id || currentUser.role === 'admin') && (
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await supabaseDb.deleteUploadedFile(f.id, f.storedName);
                                  await onRefresh();
                                } catch (err) {
                                  setError(err instanceof Error ? err.message : 'Unable to delete file.');
                                }
                              }}
                              aria-label={`Delete ${f.originalName}`}
                              className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
