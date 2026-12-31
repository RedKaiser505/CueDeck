import { FileUp, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { useWorkspace } from '../context/WorkspaceContext';
import { parseImportFile, type ParsedImportPreview } from '../utils/importer';

export function ImportModal() {
  const { importModalOpen, setImportModalOpen, importSnapshotData } = useWorkspace();
  const [preview, setPreview] = useState<ParsedImportPreview | null>(null);
  const [fileName, setFileName] = useState('');
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  if (!importModalOpen) return null;

  const handleFile = async (file: File) => {
    setError(null);
    setFileName(file.name);
    try {
      const text = await file.text();
      const parsed = parseImportFile(file.name, text);
      setPreview(parsed);
    } catch (err) {
      setPreview(null);
      setError(err instanceof Error ? err.message : 'Failed to parse file.');
    }
  };

  const close = () => {
    setPreview(null);
    setError(null);
    setFileName('');
    setImportModalOpen(false);
  };

  const commit = () => {
    if (!preview) return;
    importSnapshotData(
      preview.snapshot,
      mode,
      `${mode === 'replace' ? 'Replaced' : 'Merged'} library from ${fileName}`,
      'imported'
    );
    close();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
      onClick={close}
    >
      <div
        className="w-full max-w-[600px] border border-[#2F3748] rounded-lg bg-[#11141B] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#232936] flex items-center justify-between">
          <div>
            <h2 className="font-display text-[16px] font-semibold text-[#F1F5F9]">Import Library Snapshot</h2>
            <p className="text-[12px] text-[#667387]">Google Takeout CSV, cuedeck_pull.py JSON, or generic track list.</p>
          </div>
          <button onClick={close} aria-label="Close import modal" className="text-[#667387] hover:text-[#F1F5F9] cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f) handleFile(f);
            }}
            onClick={() => fileRef.current?.click()}
            className="border border-dashed border-[#2F3748] rounded-lg bg-[#0B0D11] hover:bg-[#171B24]/60 p-8 text-center cursor-pointer transition-colors"
          >
            <FileUp className="w-6 h-6 text-[#94A0B4] mx-auto mb-2" />
            <div className="text-[13px] font-medium text-[#F1F5F9]">
              {fileName || 'Drop a .csv or .json file here, or click to browse'}
            </div>
            <div className="text-[11px] text-[#667387] mt-1">
              Parsed completely locally in your browser — nothing is uploaded anywhere.
            </div>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,.json,text/csv,application/json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
              }}
            />
          </div>

          {error && (
            <div className="px-3 py-2 rounded-md border border-[#F87171]/40 bg-[#F87171]/10 text-[12px] text-[#F87171]">
              {error}
            </div>
          )}

          {preview && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                <span className="text-[#34D399] font-medium">
                  Detected {preview.format.replace('_', ' ')} · {preview.rowCount} tracks
                  {preview.snapshot.playlists.length > 0 && ` · ${preview.snapshot.playlists.length} playlist(s)`}
                </span>
                <div className="flex items-center gap-3 text-[#94A0B4]">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      checked={mode === 'merge'}
                      onChange={() => setMode('merge')}
                      className="accent-[#E5484D]"
                    />
                    <span>Merge into current</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      checked={mode === 'replace'}
                      onChange={() => setMode('replace')}
                      className="accent-[#E5484D]"
                    />
                    <span>Replace workspace</span>
                  </label>
                </div>
              </div>

              {preview.warnings.map((w) => (
                <div key={w} className="text-[11px] text-[#F59E0B]">{w}</div>
              ))}

              <div className="border border-[#232936] rounded-md overflow-x-auto max-h-[160px]">
                <table className="w-full text-left text-[11px] border-collapse">
                  <thead className="bg-[#171B24] border-b border-[#232936] text-[#667387]">
                    <tr>
                      {preview.headers.slice(0, 4).map((h) => (
                        <th key={h} className="py-1.5 px-2.5 font-medium">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1A1F2B] font-mono text-[#94A0B4]">
                    {preview.sampleRows.map((row, idx) => (
                      <tr key={idx}>
                        {preview.headers.slice(0, 4).map((h) => (
                          <td key={h} className="py-1.5 px-2.5 truncate max-w-[140px]">{row[h] || '—'}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-[#232936] flex items-center justify-end gap-2">
          <button
            onClick={close}
            className="px-3.5 py-1.5 rounded-md border border-[#232936] text-[12px] font-medium text-[#94A0B4] hover:text-[#F1F5F9] cursor-pointer"
          >
            Cancel
          </button>
          <button
            onClick={commit}
            disabled={!preview}
            className="px-4 py-1.5 rounded-md bg-[#E5484D] hover:bg-[#F2555A] text-[12px] font-semibold text-white cursor-pointer disabled:opacity-40"
          >
            {mode === 'replace' ? 'Replace Library' : 'Merge Into Workspace'}
          </button>
        </div>
      </div>
    </div>
  );
}
