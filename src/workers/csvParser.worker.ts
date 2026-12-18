/// <reference lib="webworker" />
import Papa from 'papaparse';
import type { ColumnMapping, NormalizeResult } from '../engine/types';
import { detectMapping, missingRequired, normalizeRows, type RawRow } from '../engine/normalize';

export type WorkerRequest =
  | {
      type: 'inspect';
      id: string;
      fileName: string;
      text: string;
    }
  | {
      type: 'ingest';
      id: string;
      fileName: string;
      text: string;
      mapping?: ColumnMapping;
    };

export type WorkerResponse =
  | {
      type: 'progress';
      id: string;
      percent: number;
      stage: string;
    }
  | {
      type: 'inspected';
      id: string;
      headers: string[];
      previewRows: RawRow[];
      mapping: ColumnMapping;
      complete: boolean;
      totalRows: number;
    }
  | {
      type: 'result';
      id: string;
      headers: string[];
      mapping: ColumnMapping;
      normalized: NormalizeResult;
    }
  | {
      type: 'error';
      id: string;
      message: string;
    };

function parseInput(fileName: string, text: string): { headers: string[]; rows: RawRow[] } {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error('The uploaded file is empty. Provide a CSV or JSON file with network traffic records.');
  }

  const looksJson = fileName.toLowerCase().endsWith('.json') || trimmed.startsWith('[') || trimmed.startsWith('{');
  if (looksJson) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new Error('Invalid JSON syntax. Confirm the file is valid JSON array or object with a records array.');
    }
    let arr: unknown[] | null = null;
    if (Array.isArray(parsed)) {
      arr = parsed;
    } else if (parsed && typeof parsed === 'object') {
      const rec = parsed as Record<string, unknown>;
      const candidate = rec.flows ?? rec.records ?? rec.data ?? rec.rows;
      if (Array.isArray(candidate)) arr = candidate;
    }
    if (!arr || arr.length === 0) {
      throw new Error('JSON file contains no flow records. Expected an array of objects or { "flows": [...] }.');
    }
    const headerSet = new Set<string>();
    const rows: RawRow[] = [];
    for (const item of arr) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const row: RawRow = {};
      for (const [k, v] of Object.entries(item as Record<string, unknown>)) {
        headerSet.add(k);
        row[k] = v === null || v === undefined ? '' : String(v);
      }
      rows.push(row);
    }
    if (!rows.length) {
      throw new Error('JSON file did not contain valid record objects.');
    }
    return { headers: Array.from(headerSet), rows };
  }

  // CSV parsing via PapaParse
  const parsed = Papa.parse<RawRow>(trimmed, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.replace(/^\uFEFF/, '').trim(),
  });

  if (parsed.errors.length > 0 && (!parsed.data || parsed.data.length === 0)) {
    throw new Error(`CSV parse error: ${parsed.errors[0].message}`);
  }

  const headers = (parsed.meta.fields ?? []).filter((h) => h.length > 0);
  if (headers.length < 2) {
    throw new Error('Could not detect valid CSV columns. Check that the file uses comma, semicolon, or tab delimiters with a header row.');
  }
  if (!parsed.data.length) {
    throw new Error('CSV file has headers but zero data rows.');
  }

  return { headers, rows: parsed.data };
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;
  try {
    self.postMessage({ type: 'progress', id: req.id, percent: 15, stage: 'Parsing file' } satisfies WorkerResponse);
    const { headers, rows } = parseInput(req.fileName, req.text);

    const detected = detectMapping(headers);
    if (req.type === 'inspect') {
      self.postMessage({
        type: 'inspected',
        id: req.id,
        headers,
        previewRows: rows.slice(0, 5),
        mapping: detected.mapping,
        complete: detected.complete,
        totalRows: rows.length,
      } satisfies WorkerResponse);
      return;
    }

    const activeMapping = req.mapping ?? detected.mapping;
    const missing = missingRequired(activeMapping);
    if (missing.length > 0) {
      throw new Error(
        `Missing required columns for ${activeMapping.format === 'wireshark' ? 'Wireshark' : 'NetFlow/IPFIX'} format: ${missing.map((m) => m.label).join(', ')}. Use the column mapping dropdowns to assign them.`,
      );
    }

    self.postMessage({ type: 'progress', id: req.id, percent: 45, stage: 'Normalizing flows' } satisfies WorkerResponse);

    const normalized = normalizeRows(rows, activeMapping, {
      relativeBase: Date.UTC(2026, 11, 18, 14, 0, 0),
      onProgress: (frac) => {
        self.postMessage({
          type: 'progress',
          id: req.id,
          percent: Math.round(45 + frac * 55),
          stage: activeMapping.format === 'wireshark' ? 'Aggregating five-tuple flows' : 'Normalizing flows',
        } satisfies WorkerResponse);
      },
    });

    if (normalized.flows.length === 0) {
      const topReason = Object.entries(normalized.rejectReasons).sort((a, b) => b[1] - a[1])[0];
      throw new Error(
        `Zero valid flows could be extracted from ${normalized.rowCount} rows (${normalized.rejectedCount} rejected${topReason ? `, most common: ${topReason[0]}` : ''}). Check the column mapping.`,
      );
    }

    self.postMessage({
      type: 'result',
      id: req.id,
      headers,
      mapping: activeMapping,
      normalized,
    } satisfies WorkerResponse);
  } catch (err) {
    self.postMessage({
      type: 'error',
      id: req.id,
      message: err instanceof Error ? err.message : 'Unexpected error while parsing file.',
    } satisfies WorkerResponse);
  }
};
