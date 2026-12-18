import { useMemo, useState } from 'react';
import { ArrowUpDown, ChevronLeft, ChevronRight, Search, X, Filter } from 'lucide-react';
import { useNetflowStore, useFilteredFlows } from '../store/useNetflowStore';
import { avgPacketSize, rateMbps } from '../engine/analytics';
import { isInternal, parseCidrList } from '../engine/ip';
import type { Flow } from '../engine/types';
import {
  formatBytes,
  formatDuration,
  formatInt,
  formatIsoUtc,
  formatMbps,
} from '../engine/format';
import { EmptyState } from '../components/EmptyState';

type SortField = 'start' | 'srcIp' | 'dstIp' | 'protocol' | 'packets' | 'bytes' | 'duration';

const PAGE_SIZE = 25;

export function TrafficExplorerPage() {
  const filteredFlows = useFilteredFlows();
  const filters = useNetflowStore((s) => s.filters);
  const setFilter = useNetflowStore((s) => s.setFilter);
  const hostLabels = useNetflowStore((s) => s.hostLabels);
  const internalCidrs = useMemo(() => parseCidrList(filters.subnet), [filters.subnet]);

  const [query, setQuery] = useState('');
  const [sortField, setSortField] = useState<SortField>('bytes');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [selectedFlow, setSelectedFlow] = useState<Flow | null>(null);

  const matchingFlows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? filteredFlows.filter((f) => {
          return (
            f.srcIp.toLowerCase().includes(q) ||
            f.dstIp.toLowerCase().includes(q) ||
            f.protocol.toLowerCase().includes(q) ||
            f.transport.toLowerCase().includes(q) ||
            String(f.srcPort ?? '').includes(q) ||
            String(f.dstPort ?? '').includes(q)
          );
        })
      : filteredFlows;

    return list.slice().sort((a, b) => {
      const dir = sortDir === 'asc' ? 1 : -1;
      if (sortField === 'srcIp' || sortField === 'dstIp' || sortField === 'protocol') {
        return a[sortField].localeCompare(b[sortField]) * dir;
      }
      return (a[sortField] - b[sortField]) * dir;
    });
  }, [filteredFlows, query, sortField, sortDir]);

  const totalPages = Math.max(1, Math.ceil(matchingFlows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = useMemo(
    () => matchingFlows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [matchingFlows, safePage],
  );

  const toggleSort = (field: SortField) => {
    if (sortField === field) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortField(field);
      setSortDir(field === 'srcIp' || field === 'dstIp' || field === 'protocol' ? 'asc' : 'desc');
    }
    setPage(1);
  };

  return (
    <main className="flex-1 flex min-h-0">
      <div className="flex-1 min-w-0 p-page-margin flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-gutter-md">
          <div>
            <h1 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface">
              Traffic Explorer
            </h1>
            <p className="font-body text-body-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
              Directional five-tuple flows ({formatInt(matchingFlows.length)} matching). Click any row to inspect transfer metrics.
            </p>
          </div>
          <div className="relative w-72">
            <Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-light-on-surface-muted dark:text-dark-on-surface-muted" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search IP, port, protocol..."
              className="w-full pl-8 pr-gutter-sm py-gutter-xs rounded border border-light-border dark:border-dark-border bg-light-surface dark:bg-dark-surface font-body text-body-md focus:outline-none focus:border-light-primary dark:focus:border-dark-primary"
            />
          </div>
        </div>

        {filteredFlows.length === 0 ? (
          <EmptyState />
        ) : (
          <>
            <div className="w-full overflow-x-auto border border-light-border dark:border-dark-border rounded-md bg-light-surface dark:bg-dark-surface">
              <table className="w-full text-left border-collapse">
                <thead className="bg-light-surface-secondary dark:bg-dark-surface-secondary border-b border-light-border dark:border-dark-border">
                  <tr>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-md">
                      <button type="button" onClick={() => toggleSort('srcIp')} className="inline-flex items-center gap-1 cursor-pointer">
                        <span>Source</span>
                        <ArrowUpDown className="w-3 h-3 opacity-60" />
                      </button>
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-md">
                      <button type="button" onClick={() => toggleSort('dstIp')} className="inline-flex items-center gap-1 cursor-pointer">
                        <span>Destination</span>
                        <ArrowUpDown className="w-3 h-3 opacity-60" />
                      </button>
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-md">
                      <button type="button" onClick={() => toggleSort('protocol')} className="inline-flex items-center gap-1 cursor-pointer">
                        <span>Protocol</span>
                        <ArrowUpDown className="w-3 h-3 opacity-60" />
                      </button>
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-md text-right">
                      <button type="button" onClick={() => toggleSort('packets')} className="inline-flex items-center gap-1 cursor-pointer">
                        <span>Packets</span>
                        <ArrowUpDown className="w-3 h-3 opacity-60" />
                      </button>
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-md text-right">
                      <button type="button" onClick={() => toggleSort('bytes')} className="inline-flex items-center gap-1 cursor-pointer">
                        <span>Bytes</span>
                        <ArrowUpDown className="w-3 h-3 opacity-60" />
                      </button>
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-md text-right">
                      <button type="button" onClick={() => toggleSort('duration')} className="inline-flex items-center gap-1 cursor-pointer">
                        <span>Duration</span>
                        <ArrowUpDown className="w-3 h-3 opacity-60" />
                      </button>
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-md text-right">Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-border dark:divide-dark-border">
                  {pageRows.map((flow) => {
                    const isSelected = selectedFlow?.id === flow.id;
                    const mbps = rateMbps(flow.bytes, flow.duration);
                    return (
                      <tr
                        key={flow.id}
                        onClick={() => setSelectedFlow(flow)}
                        className={`cursor-pointer transition-colors duration-state-change ${
                          isSelected
                            ? 'bg-light-surface-secondary dark:bg-dark-surface-secondary'
                            : 'hover:bg-light-surface-secondary/50 dark:hover:bg-dark-surface-secondary/50'
                        }`}
                      >
                        <td className="px-gutter-md py-gutter-sm font-mono text-mono-md tabular-nums">
                          {flow.srcIp}
                          {flow.srcPort !== null && (
                            <span className="text-light-on-surface-muted dark:text-dark-on-surface-muted">:{flow.srcPort}</span>
                          )}
                        </td>
                        <td className="px-gutter-md py-gutter-sm font-mono text-mono-md tabular-nums">
                          {flow.dstIp}
                          {flow.dstPort !== null && (
                            <span className="text-light-on-surface-muted dark:text-dark-on-surface-muted">:{flow.dstPort}</span>
                          )}
                        </td>
                        <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm">
                          <span>{flow.protocol}</span>
                          {flow.transport !== flow.protocol && (
                            <span className="ml-1.5 text-light-on-surface-muted dark:text-dark-on-surface-muted">
                              ({flow.transport})
                            </span>
                          )}
                        </td>
                        <td className="px-gutter-md py-gutter-sm font-mono text-mono-md text-right tabular-nums">
                          {formatInt(flow.packets)}
                        </td>
                        <td className="px-gutter-md py-gutter-sm font-mono text-mono-md text-right tabular-nums">
                          {formatBytes(flow.bytes)}
                        </td>
                        <td className="px-gutter-md py-gutter-sm font-mono text-mono-md text-right text-light-on-surface-muted dark:text-dark-on-surface-muted tabular-nums">
                          {formatDuration(flow.duration)}
                        </td>
                        <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-right tabular-nums">
                          {formatMbps(mbps)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination bar */}
            <div className="flex items-center justify-between font-mono text-mono-sm text-light-on-surface-muted dark:text-dark-on-surface-muted tabular-nums">
              <span>
                Showing {(safePage - 1) * PAGE_SIZE + 1} to {Math.min(safePage * PAGE_SIZE, matchingFlows.length)} of{' '}
                {formatInt(matchingFlows.length)} flows
              </span>
              <div className="flex items-center gap-gutter-xs">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-gutter-sm py-gutter-xs rounded border border-light-border dark:border-dark-border bg-light-surface dark:bg-dark-surface disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Prev</span>
                </button>
                <span className="px-2">
                  Page {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-gutter-sm py-gutter-xs rounded border border-light-border dark:border-dark-border bg-light-surface dark:bg-dark-surface disabled:opacity-40 cursor-pointer"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Flow Inspector Drawer */}
      {selectedFlow && (
        <aside
          aria-label="Flow inspector"
          className="w-[340px] shrink-0 bg-light-surface dark:bg-dark-surface border-l border-light-border dark:border-dark-border p-gutter-md flex flex-col gap-gutter-md overflow-y-auto"
        >
          <div className="pb-gutter-sm border-b border-light-border dark:border-dark-border flex items-start justify-between gap-2">
            <div>
              <span className="font-label text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                Directional five-tuple
              </span>
              <h2 className="font-mono text-headline-md">
                {selectedFlow.protocol} ({selectedFlow.transport})
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setSelectedFlow(null)}
              aria-label="Close flow inspector"
              className="p-1 rounded border border-light-border dark:border-dark-border hover:bg-light-surface-secondary dark:hover:bg-dark-surface-secondary cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-col gap-gutter-xs border border-light-border dark:border-dark-border rounded p-gutter-sm bg-light-surface-secondary/40 dark:bg-dark-surface-secondary/40 font-mono text-mono-sm">
            <div className="flex justify-between gap-2">
              <span className="text-light-on-surface-muted dark:text-dark-on-surface-muted">Source IP</span>
              <span className="tabular-nums">{selectedFlow.srcIp}</span>
            </div>
            {hostLabels[selectedFlow.srcIp] && (
              <div className="flex justify-between gap-2">
                <span className="text-light-on-surface-muted dark:text-dark-on-surface-muted">Source Label</span>
                <span className="font-body text-body-sm">{hostLabels[selectedFlow.srcIp]}</span>
              </div>
            )}
            <div className="flex justify-between gap-2">
              <span className="text-light-on-surface-muted dark:text-dark-on-surface-muted">Source Port</span>
              <span className="tabular-nums">{selectedFlow.srcPort ?? 'Portless'}</span>
            </div>
            <div className="border-t border-light-border dark:border-dark-border my-1" />
            <div className="flex justify-between gap-2">
              <span className="text-light-on-surface-muted dark:text-dark-on-surface-muted">Dest IP</span>
              <span className="tabular-nums">{selectedFlow.dstIp}</span>
            </div>
            {hostLabels[selectedFlow.dstIp] && (
              <div className="flex justify-between gap-2">
                <span className="text-light-on-surface-muted dark:text-dark-on-surface-muted">Dest Label</span>
                <span className="font-body text-body-sm">{hostLabels[selectedFlow.dstIp]}</span>
              </div>
            )}
            <div className="flex justify-between gap-2">
              <span className="text-light-on-surface-muted dark:text-dark-on-surface-muted">Dest Port</span>
              <span className="tabular-nums">{selectedFlow.dstPort ?? 'Portless'}</span>
            </div>
            <div className="border-t border-light-border dark:border-dark-border my-1" />
            <div className="flex justify-between gap-2">
              <span className="text-light-on-surface-muted dark:text-dark-on-surface-muted">Classification</span>
              <span>{selectedFlow.classification === 'verified' ? 'Verified' : 'Port-based'}</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-gutter-sm">
            <div className="p-gutter-sm rounded border border-light-border dark:border-dark-border bg-light-surface-secondary/50 dark:bg-dark-surface-secondary/50 flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                Bytes
              </span>
              <span className="font-mono text-mono-md tabular-nums">{formatBytes(selectedFlow.bytes)}</span>
            </div>
            <div className="p-gutter-sm rounded border border-light-border dark:border-dark-border bg-light-surface-secondary/50 dark:bg-dark-surface-secondary/50 flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                Packets
              </span>
              <span className="font-mono text-mono-md tabular-nums">{formatInt(selectedFlow.packets)}</span>
            </div>
            <div className="p-gutter-sm rounded border border-light-border dark:border-dark-border bg-light-surface-secondary/50 dark:bg-dark-surface-secondary/50 flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                Avg Packet Size
              </span>
              <span className="font-mono text-mono-md tabular-nums">
                {(() => {
                  const avg = avgPacketSize(selectedFlow.bytes, selectedFlow.packets);
                  return avg === null ? 'N/A' : `${avg.toFixed(1)} B`;
                })()}
              </span>
            </div>
            <div className="p-gutter-sm rounded border border-light-border dark:border-dark-border bg-light-surface-secondary/50 dark:bg-dark-surface-secondary/50 flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                Transfer Rate
              </span>
              <span className="font-mono text-mono-md tabular-nums">
                {formatMbps(rateMbps(selectedFlow.bytes, selectedFlow.duration))}
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-gutter-xs font-mono text-mono-sm border-t border-light-border dark:border-dark-border pt-gutter-sm">
            <div className="flex justify-between gap-2">
              <span className="text-light-on-surface-muted dark:text-dark-on-surface-muted">Direction</span>
              <span>
                {isInternal(selectedFlow.srcIp, internalCidrs) ? 'INT' : 'EXT'} -&gt;{' '}
                {isInternal(selectedFlow.dstIp, internalCidrs) ? 'INT' : 'EXT'}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-light-on-surface-muted dark:text-dark-on-surface-muted">Start</span>
              <span className="tabular-nums">{formatIsoUtc(selectedFlow.start)}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-light-on-surface-muted dark:text-dark-on-surface-muted">End</span>
              <span className="tabular-nums">{formatIsoUtc(selectedFlow.end)}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-light-on-surface-muted dark:text-dark-on-surface-muted">Duration</span>
              <span className="tabular-nums">{formatDuration(selectedFlow.duration)}</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-gutter-xs pt-1">
            <button
              type="button"
              onClick={() => setFilter('ip', selectedFlow.srcIp)}
              className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded border border-light-border dark:border-dark-border bg-light-surface-secondary dark:bg-dark-surface-secondary hover:border-light-primary dark:hover:border-dark-primary font-label text-label-sm cursor-pointer"
            >
              <Filter className="w-3 h-3" />
              <span>Filter Src</span>
            </button>
            <button
              type="button"
              onClick={() => setFilter('ip', selectedFlow.dstIp)}
              className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded border border-light-border dark:border-dark-border bg-light-surface-secondary dark:bg-dark-surface-secondary hover:border-light-primary dark:hover:border-dark-primary font-label text-label-sm cursor-pointer"
            >
              <Filter className="w-3 h-3" />
              <span>Filter Dst</span>
            </button>
          </div>
        </aside>
      )}
    </main>
  );
}
