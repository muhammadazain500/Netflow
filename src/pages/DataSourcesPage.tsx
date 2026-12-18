import { useRef, useState } from 'react';
import { CloudUpload, FlaskConical, Trash2, AlertCircle, CheckCircle2, SlidersHorizontal } from 'lucide-react';
import { useNetflowStore, selectActiveDataset } from '../store/useNetflowStore';
import { ingestTrafficFile, inspectTrafficFile, type InspectOutcome } from '../workers/ingestClient';
import { fieldsFor, missingRequired } from '../engine/normalize';
import type { ColumnMapping, Dataset, FieldKey, SourceFormat } from '../engine/types';
import { formatInt, formatTimeRangeUtc } from '../engine/format';

interface PendingUpload {
  fileName: string;
  text: string;
  inspect: InspectOutcome;
  mapping: ColumnMapping;
}

export function DataSourcesPage() {
  const datasets = useNetflowStore((s) => s.datasets);
  const activeDatasetId = useNetflowStore((s) => s.activeDatasetId);
  const activeDataset = useNetflowStore(selectActiveDataset);
  const setActiveDataset = useNetflowStore((s) => s.setActiveDataset);
  const addDataset = useNetflowStore((s) => s.addDataset);
  const deleteDataset = useNetflowStore((s) => s.deleteDataset);
  const loadSampleDataset = useNetflowStore((s) => s.loadSampleDataset);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<{ percent: number; stage: string } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingUpload | null>(null);

  const runIngest = async (fileName: string, text: string, mapping?: ColumnMapping) => {
    setErrorMsg(null);
    setStatusMsg(null);
    setProgress({ percent: 10, stage: 'Starting worker' });
    try {
      const outcome = await ingestTrafficFile(fileName, text, mapping, (percent, stage) => {
        setProgress({ percent, stage });
      });
      const ds: Dataset = {
        id: `ds-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: fileName,
        format: outcome.mapping.format,
        synthetic: false,
        rowCount: outcome.normalized.rowCount,
        rejectedCount: outcome.normalized.rejectedCount,
        rejectReasons: outcome.normalized.rejectReasons,
        rejectedSamples: outcome.normalized.rejectedSamples,
        packetRows: outcome.normalized.packetRows,
        flows: outcome.normalized.flows,
        timeRange: outcome.normalized.timeRange,
        byteDefinition: outcome.normalized.byteDefinition,
        mapping: outcome.mapping,
        headers: outcome.headers,
        importedAt: Date.now(),
      };
      addDataset(ds);
      setPending(null);
      setStatusMsg(
        `Imported ${fileName}: ${formatInt(ds.flows.length)} flows from ${formatInt(ds.rowCount)} rows (${formatInt(ds.rejectedCount)} rejected).`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to parse file.');
    } finally {
      setProgress(null);
    }
  };

  const handleFile = async (file: File) => {
    setErrorMsg(null);
    setStatusMsg(null);
    setPending(null);

    if (file.size === 0) {
      setErrorMsg(`"${file.name}" is empty (0 bytes).`);
      return;
    }

    setProgress({ percent: 5, stage: 'Reading file' });
    try {
      const text = await file.text();
      const inspected = await inspectTrafficFile(file.name, text, (percent, stage) => {
        setProgress({ percent, stage });
      });
      if (inspected.complete) {
        await runIngest(file.name, text, inspected.mapping);
      } else {
        setProgress(null);
        setPending({
          fileName: file.name,
          text,
          inspect: inspected,
          mapping: inspected.mapping,
        });
      }
    } catch (err) {
      setProgress(null);
      setErrorMsg(err instanceof Error ? err.message : 'Failed to read file.');
    }
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  };

  const updatePendingFormat = (format: SourceFormat) => {
    if (!pending) return;
    setPending({
      ...pending,
      mapping: { format, fields: {} },
    });
  };

  const updatePendingField = (key: FieldKey, header: string) => {
    if (!pending) return;
    setPending({
      ...pending,
      mapping: {
        ...pending.mapping,
        fields: { ...pending.mapping.fields, [key]: header || null },
      },
    });
  };

  const previewMapping = activeDataset?.mapping ?? null;
  const previewFields = previewMapping ? fieldsFor(previewMapping.format) : [];
  const matchedCount = previewMapping
    ? previewFields.filter((f) => Boolean(previewMapping.fields[f.key])).length
    : 0;

  return (
    <main className="p-page-margin flex flex-col gap-gutter-lg">
      <div className="flex flex-wrap items-baseline justify-between gap-gutter-md">
        <h1 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface">
          Data Sources
        </h1>
        <span className="font-mono text-mono-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
          Supported formats: Wireshark CSV, NetFlow v9 / IPFIX CSV or JSON
        </span>
      </div>

      {/* Drag-and-Drop CSV/JSON Upload Zone */}
      <section
        aria-label="CSV upload zone"
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`border-2 border-dashed rounded-md p-gutter-lg flex flex-wrap items-center justify-between gap-gutter-lg transition-colors duration-state-change ${
          dragging
            ? 'border-light-primary dark:border-dark-primary bg-light-surface-secondary dark:bg-dark-surface-secondary'
            : 'border-light-border dark:border-dark-border bg-light-surface-secondary/40 dark:bg-dark-surface-secondary/40'
        }`}
      >
        <div className="flex items-center gap-gutter-md">
          <div className="w-10 h-10 rounded bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border flex items-center justify-center shrink-0">
            <CloudUpload className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="flex flex-col gap-gutter-xs">
            <h2 className="font-headline text-headline-md">
              Drop Wireshark CSV or NetFlow/IPFIX CSV/JSON export here
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
              Files are parsed locally in a Web Worker. Non-standard headers open manual column mapping dropdowns.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-gutter-sm shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.json,.txt"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleFile(file);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90 cursor-pointer"
          >
            <CloudUpload className="w-4 h-4" aria-hidden="true" />
            <span>Select file</span>
          </button>
          <button
            type="button"
            onClick={() => {
              loadSampleDataset();
              setStatusMsg('Loaded synthetic university sample dataset (campus_backbone_sample_2026.csv).');
              setErrorMsg(null);
            }}
            className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-label text-label-lg hover:bg-light-surface-secondary dark:hover:bg-dark-surface-secondary cursor-pointer"
          >
            <FlaskConical className="w-4 h-4" aria-hidden="true" />
            <span>Load sample dataset</span>
          </button>
        </div>
      </section>

      {/* Web Worker Progress Bar */}
      {progress && (
        <div
          role="status"
          className="border border-light-border dark:border-dark-border rounded-md bg-light-surface dark:bg-dark-surface p-gutter-md flex flex-col gap-gutter-xs"
        >
          <div className="flex items-center justify-between font-mono text-mono-sm">
            <span>{progress.stage}...</span>
            <span className="tabular-nums">{progress.percent}%</span>
          </div>
          <div className="w-full h-2 rounded-sm bg-light-surface-secondary dark:bg-dark-surface-secondary overflow-hidden">
            <div
              className="h-full bg-chart-3 transition-all duration-100"
              style={{ width: `${Math.min(100, Math.max(5, progress.percent))}%` }}
            />
          </div>
        </div>
      )}

      {/* Error or Status Alerts */}
      {errorMsg && (
        <div
          role="alert"
          className="border border-chart-5/40 bg-chart-5/5 rounded-md p-gutter-md flex items-start gap-gutter-sm text-chart-5 font-body text-body-md"
        >
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
      {statusMsg && (
        <div
          role="status"
          className="border border-light-border dark:border-dark-border bg-light-surface-secondary dark:bg-dark-surface-secondary rounded-md p-gutter-md flex items-start gap-gutter-sm font-body text-body-md"
        >
          <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-chart-2" />
          <span>{statusMsg}</span>
        </div>
      )}

      {/* Manual Column Mapping Panel (when headers are non-standard) */}
      {pending && (
        <section
          aria-label="Manual column mapping"
          className="border border-light-primary dark:border-dark-primary rounded-md bg-light-surface dark:bg-dark-surface p-gutter-md flex flex-col gap-gutter-md"
        >
          <div className="flex flex-wrap items-center justify-between gap-gutter-md">
            <div className="flex items-center gap-gutter-sm">
              <SlidersHorizontal className="w-4 h-4" />
              <div>
                <h2 className="font-headline text-headline-md">
                  Map columns for {pending.fileName} ({formatInt(pending.inspect.totalRows)} rows)
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  Non-standard headers detected. Choose the format and assign required fields below.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-gutter-xs">
              <button
                type="button"
                onClick={() => updatePendingFormat('netflow')}
                className={`px-gutter-sm py-gutter-xs rounded border font-label text-label-sm cursor-pointer ${
                  pending.mapping.format === 'netflow'
                    ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary border-light-primary dark:border-dark-primary'
                    : 'border-light-border dark:border-dark-border'
                }`}
              >
                NetFlow / IPFIX
              </button>
              <button
                type="button"
                onClick={() => updatePendingFormat('wireshark')}
                className={`px-gutter-sm py-gutter-xs rounded border font-label text-label-sm cursor-pointer ${
                  pending.mapping.format === 'wireshark'
                    ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary border-light-primary dark:border-dark-primary'
                    : 'border-light-border dark:border-dark-border'
                }`}
              >
                Wireshark CSV
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-sm">
            {fieldsFor(pending.mapping.format).map((field) => (
              <label key={field.key} className="flex flex-col gap-1">
                <span className="font-label text-label-sm">
                  {field.label}
                  {field.required && <span className="text-chart-5 ml-0.5">*</span>}
                </span>
                <select
                  value={pending.mapping.fields[field.key] ?? ''}
                  onChange={(e) => updatePendingField(field.key, e.target.value)}
                  className="px-gutter-sm py-gutter-xs rounded border border-light-border dark:border-dark-border bg-light-surface-secondary dark:bg-dark-surface-secondary font-mono text-mono-sm"
                >
                  <option value="">(Unmapped)</option>
                  {pending.inspect.headers.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>

          <div className="flex items-center justify-between pt-gutter-sm border-t border-light-border dark:border-dark-border">
            <span className="font-mono text-mono-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
              {missingRequired(pending.mapping).length === 0
                ? 'All required fields mapped.'
                : `Missing required: ${missingRequired(pending.mapping).map((m) => m.label).join(', ')}`}
            </span>
            <div className="flex items-center gap-gutter-sm">
              <button
                type="button"
                onClick={() => setPending(null)}
                className="px-gutter-md py-gutter-xs rounded border border-light-border dark:border-dark-border font-label text-label-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={missingRequired(pending.mapping).length > 0}
                onClick={() => void runIngest(pending.fileName, pending.text, pending.mapping)}
                className="px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md disabled:opacity-40 cursor-pointer"
              >
                Import with mapping
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Imported Datasets Table */}
      <section aria-label="Imported datasets" className="flex flex-col gap-gutter-sm">
        <div className="flex items-baseline justify-between">
          <h2 className="font-headline text-headline-md">Imported datasets</h2>
          <span className="font-mono text-mono-sm text-light-on-surface-muted dark:text-dark-on-surface-muted tabular-nums">
            {datasets.length} {datasets.length === 1 ? 'dataset' : 'datasets'} loaded
          </span>
        </div>

        <div className="w-full overflow-x-auto border border-light-border dark:border-dark-border rounded-md bg-light-surface dark:bg-dark-surface">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-secondary dark:bg-dark-surface-secondary border-b border-light-border dark:border-dark-border">
              <tr>
                <th className="px-gutter-md py-gutter-sm font-label text-label-md">File name</th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-md">Format</th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-md text-right">Rows / Flows</th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-md text-right">Rejected</th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-md">Time range</th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-md">Status</th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-md text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-border dark:divide-dark-border">
              {datasets.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-gutter-md py-gutter-lg text-center font-body text-body-sm text-light-on-surface-muted dark:text-dark-on-surface-muted"
                  >
                    No datasets loaded. Upload a CSV/JSON export or click "Load sample dataset".
                  </td>
                </tr>
              ) : (
                datasets.map((ds) => {
                  const isActive = ds.id === activeDatasetId;
                  return (
                    <tr
                      key={ds.id}
                      className="hover:bg-light-surface-secondary/50 dark:hover:bg-dark-surface-secondary/50 transition-colors duration-state-change"
                    >
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-md">{ds.name}</td>
                      <td className="px-gutter-md py-gutter-sm font-body text-body-md">
                        {ds.format === 'wireshark' ? 'Wireshark CSV' : 'NetFlow/IPFIX'}
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-md text-right tabular-nums">
                        {formatInt(ds.rowCount)} / {formatInt(ds.flows.length)}
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-md text-right tabular-nums">
                        {ds.rejectedCount > 0 ? (
                          <span className="text-chart-5">{formatInt(ds.rejectedCount)}</span>
                        ) : (
                          <span className="text-light-on-surface-muted dark:text-dark-on-surface-muted">0</span>
                        )}
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface-muted dark:text-dark-on-surface-muted tabular-nums">
                        {formatTimeRangeUtc(ds.timeRange)}
                      </td>
                      <td className="px-gutter-md py-gutter-sm">
                        {isActive ? (
                          <span className="inline-flex items-center px-gutter-sm py-gutter-xs rounded bg-light-primary/10 dark:bg-dark-primary/15 border border-light-primary/25 dark:border-dark-primary/30 font-label text-label-sm">
                            Active
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setActiveDataset(ds.id)}
                            className="inline-flex items-center px-gutter-sm py-gutter-xs rounded bg-light-surface-secondary dark:bg-dark-surface-secondary border border-light-border dark:border-dark-border font-label text-label-sm hover:border-light-primary dark:hover:border-dark-primary cursor-pointer"
                          >
                            Set active
                          </button>
                        )}
                      </td>
                      <td className="px-gutter-md py-gutter-sm text-right">
                        <button
                          type="button"
                          onClick={() => deleteDataset(ds.id)}
                          aria-label={`Delete ${ds.name}`}
                          className="inline-flex items-center justify-center w-8 h-8 rounded border border-light-border dark:border-dark-border bg-light-surface dark:bg-dark-surface hover:bg-light-surface-secondary dark:hover:bg-dark-surface-secondary cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Column Mapping Preview Panel for Active Dataset */}
      {activeDataset && previewMapping && (
        <section
          aria-label="Column mapping preview"
          className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-md p-gutter-md flex flex-col gap-gutter-md"
        >
          <div className="flex flex-wrap items-center justify-between gap-gutter-md">
            <div>
              <h2 className="font-headline text-headline-md">Column mapping preview</h2>
              <p className="font-body text-body-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                Detected headers from {activeDataset.name} mapped to standard NETFLOW fields ({activeDataset.byteDefinition}).
              </p>
            </div>
            <span className="font-mono text-mono-sm tabular-nums">
              {matchedCount} / {previewFields.length} fields matched
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-sm">
            {previewFields
              .filter((f) => Boolean(previewMapping.fields[f.key]))
              .map((field) => (
                <div
                  key={field.key}
                  className="p-gutter-sm rounded border border-light-border dark:border-dark-border bg-light-surface-secondary/50 dark:bg-dark-surface-secondary/50 flex flex-col gap-gutter-xs"
                >
                  <span className="font-mono text-mono-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                    Header: {previewMapping.fields[field.key]}
                  </span>
                  <span className="font-label text-label-md">{field.label}</span>
                </div>
              ))}
          </div>

          {activeDataset.rejectedCount > 0 && (
            <div className="pt-gutter-sm border-t border-light-border dark:border-dark-border flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-chart-5">
                Rejected rows breakdown ({formatInt(activeDataset.rejectedCount)} total)
              </span>
              <div className="flex flex-wrap gap-gutter-sm font-mono text-mono-sm">
                {Object.entries(activeDataset.rejectReasons).map(([reason, count]) => (
                  <span
                    key={reason}
                    className="px-gutter-sm py-0.5 rounded border border-light-border dark:border-dark-border bg-light-surface-secondary dark:bg-dark-surface-secondary"
                  >
                    {reason}: {formatInt(count)}
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>
      )}
    </main>
  );
}
