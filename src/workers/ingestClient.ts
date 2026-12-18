import type { ColumnMapping, NormalizeResult } from '../engine/types';
import type { RawRow } from '../engine/normalize';
import type { WorkerRequest, WorkerResponse } from './csvParser.worker';

export interface InspectOutcome {
  headers: string[];
  previewRows: RawRow[];
  mapping: ColumnMapping;
  complete: boolean;
  totalRows: number;
}

export interface IngestOutcome {
  headers: string[];
  mapping: ColumnMapping;
  normalized: NormalizeResult;
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type WorkerPayload = DistributiveOmit<WorkerRequest, 'id'>;

let seq = 0;

function runWorker<T>(
  request: WorkerPayload,
  onProgress?: (percent: number, stage: string) => void,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const worker = new Worker(new URL('./csvParser.worker.ts', import.meta.url), {
      type: 'module',
    });
    const id = `job-${++seq}`;
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const msg = event.data;
      if (msg.id !== id) return;
      if (msg.type === 'progress') {
        onProgress?.(msg.percent, msg.stage);
      } else if (msg.type === 'inspected') {
        worker.terminate();
        resolve({
          headers: msg.headers,
          previewRows: msg.previewRows,
          mapping: msg.mapping,
          complete: msg.complete,
          totalRows: msg.totalRows,
        } as T);
      } else if (msg.type === 'result') {
        worker.terminate();
        resolve({
          headers: msg.headers,
          mapping: msg.mapping,
          normalized: msg.normalized,
        } as T);
      } else if (msg.type === 'error') {
        worker.terminate();
        reject(new Error(msg.message));
      }
    };
    worker.onerror = (err) => {
      worker.terminate();
      reject(new Error(err.message || 'Worker failed while parsing file.'));
    };
    worker.postMessage({ ...request, id } as WorkerRequest);
  });
}

export function inspectTrafficFile(
  fileName: string,
  text: string,
  onProgress?: (percent: number, stage: string) => void,
): Promise<InspectOutcome> {
  return runWorker<InspectOutcome>({ type: 'inspect', fileName, text }, onProgress);
}

export function ingestTrafficFile(
  fileName: string,
  text: string,
  mapping?: ColumnMapping,
  onProgress?: (percent: number, stage: string) => void,
): Promise<IngestOutcome> {
  return runWorker<IngestOutcome>({ type: 'ingest', fileName, text, mapping }, onProgress);
}
