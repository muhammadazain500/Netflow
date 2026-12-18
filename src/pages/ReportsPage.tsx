import { useMemo } from 'react';
import { Download, Printer } from 'lucide-react';
import { useNetflowStore, selectActiveDataset, useFilteredFlows } from '../store/useNetflowStore';
import {
  autoBinSeconds,
  buildTimeBins,
  computeHosts,
  computeKpis,
  computeProtocols,
} from '../engine/analytics';
import {
  downloadCsv,
  flowsToCsv,
  hostsToCsv,
  protocolsToCsv,
  timeBinsToCsv,
} from '../engine/csvExport';
import {
  formatBytes,
  formatCompactNumber,
  formatInt,
  formatMbps,
  formatPercent,
  formatTimeRangeUtc,
} from '../engine/format';
import { EmptyState } from '../components/EmptyState';

export function ReportsPage() {
  const activeDataset = useNetflowStore(selectActiveDataset);
  const filteredFlows = useFilteredFlows();
  const filters = useNetflowStore((s) => s.filters);
  const hostLabels = useNetflowStore((s) => s.hostLabels);

  const binSeconds = useMemo(() => autoBinSeconds(filteredFlows), [filteredFlows]);
  const timeBins = useMemo(() => buildTimeBins(filteredFlows, binSeconds), [filteredFlows, binSeconds]);
  const kpis = useMemo(() => computeKpis(filteredFlows, timeBins), [filteredFlows, timeBins]);
  const hosts = useMemo(() => computeHosts(filteredFlows, filters.subnet), [filteredFlows, filters.subnet]);
  const protocols = useMemo(() => computeProtocols(filteredFlows), [filteredFlows]);

  const prefix = (activeDataset?.name ?? 'netflow').replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/_+$/, '');

  return (
    <main className="p-page-margin flex flex-col gap-gutter-md">
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Reports
          </h1>
          <p className="font-body text-body-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
            Filtered summary report for {activeDataset?.name ?? 'No active dataset'} ({formatTimeRangeUtc(kpis.timeRange)}).
          </p>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          disabled={filteredFlows.length === 0}
          className="no-print inline-flex items-center gap-gutter-sm px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg disabled:opacity-40 cursor-pointer"
        >
          <Printer className="w-4 h-4" aria-hidden="true" />
          <span>Print / Save PDF</span>
        </button>
      </div>

      {filteredFlows.length === 0 ? (
        <EmptyState />
      ) : (
        <>
          {/* One-Click CSV Exports */}
          <section
            aria-label="CSV exports"
            className="no-print bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-md p-gutter-md flex flex-col gap-gutter-sm"
          >
            <h2 className="font-headline text-headline-md">One-click CSV exports</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-sm">
              <button
                type="button"
                onClick={() => downloadCsv(`${prefix}_hosts.csv`, hostsToCsv(hosts, hostLabels))}
                className="flex items-center justify-between px-gutter-md py-gutter-sm rounded border border-light-border dark:border-dark-border bg-light-surface-secondary/50 dark:bg-dark-surface-secondary/50 hover:border-light-primary dark:hover:border-dark-primary text-left cursor-pointer transition-colors"
              >
                <div className="flex flex-col">
                  <span className="font-label text-label-md">Hosts CSV</span>
                  <span className="font-mono text-[11px] text-light-on-surface-muted dark:text-dark-on-surface-muted tabular-nums">
                    {formatInt(hosts.length)} host summaries
                  </span>
                </div>
                <Download className="w-4 h-4 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => downloadCsv(`${prefix}_protocols.csv`, protocolsToCsv(protocols))}
                className="flex items-center justify-between px-gutter-md py-gutter-sm rounded border border-light-border dark:border-dark-border bg-light-surface-secondary/50 dark:bg-dark-surface-secondary/50 hover:border-light-primary dark:hover:border-dark-primary text-left cursor-pointer transition-colors"
              >
                <div className="flex flex-col">
                  <span className="font-label text-label-md">Protocols CSV</span>
                  <span className="font-mono text-[11px] text-light-on-surface-muted dark:text-dark-on-surface-muted tabular-nums">
                    {formatInt(protocols.length)} protocol groups
                  </span>
                </div>
                <Download className="w-4 h-4 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => downloadCsv(`${prefix}_filtered_flows.csv`, flowsToCsv(filteredFlows))}
                className="flex items-center justify-between px-gutter-md py-gutter-sm rounded border border-light-border dark:border-dark-border bg-light-surface-secondary/50 dark:bg-dark-surface-secondary/50 hover:border-light-primary dark:hover:border-dark-primary text-left cursor-pointer transition-colors"
              >
                <div className="flex flex-col">
                  <span className="font-label text-label-md">Filtered Flows CSV</span>
                  <span className="font-mono text-[11px] text-light-on-surface-muted dark:text-dark-on-surface-muted tabular-nums">
                    {formatInt(filteredFlows.length)} directional flows
                  </span>
                </div>
                <Download className="w-4 h-4 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => downloadCsv(`${prefix}_time_bins.csv`, timeBinsToCsv(timeBins))}
                className="flex items-center justify-between px-gutter-md py-gutter-sm rounded border border-light-border dark:border-dark-border bg-light-surface-secondary/50 dark:bg-dark-surface-secondary/50 hover:border-light-primary dark:hover:border-dark-primary text-left cursor-pointer transition-colors"
              >
                <div className="flex flex-col">
                  <span className="font-label text-label-md">Time Bins CSV</span>
                  <span className="font-mono text-[11px] text-light-on-surface-muted dark:text-dark-on-surface-muted tabular-nums">
                    {formatInt(timeBins.length)} throughput bins
                  </span>
                </div>
                <Download className="w-4 h-4 shrink-0" />
              </button>
            </div>
          </section>

          {/* Printable Summary Section */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md">
            <div className="border border-light-border dark:border-dark-border rounded-md p-gutter-md bg-light-surface dark:bg-dark-surface">
              <div className="font-label text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                Total Traffic
              </div>
              <div className="font-mono text-mono-lg tabular-nums mt-1">{formatBytes(kpis.totalBytes)}</div>
            </div>
            <div className="border border-light-border dark:border-dark-border rounded-md p-gutter-md bg-light-surface dark:bg-dark-surface">
              <div className="font-label text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                Active Hosts
              </div>
              <div className="font-mono text-mono-lg tabular-nums mt-1">{formatInt(kpis.activeHosts)}</div>
            </div>
            <div className="border border-light-border dark:border-dark-border rounded-md p-gutter-md bg-light-surface dark:bg-dark-surface">
              <div className="font-label text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                Total Packets / Flows
              </div>
              <div className="font-mono text-mono-lg tabular-nums mt-1">
                {formatCompactNumber(kpis.totalPackets)} / {formatInt(kpis.totalFlows)}
              </div>
            </div>
            <div className="border border-light-border dark:border-dark-border rounded-md p-gutter-md bg-light-surface dark:bg-dark-surface">
              <div className="font-label text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                Average / Peak Rate
              </div>
              <div className="font-mono text-mono-md tabular-nums mt-2">
                {formatMbps(kpis.avgRateMbps)} / {formatMbps(kpis.peakRateMbps)}
              </div>
            </div>
          </section>

          {/* Active Filter Context */}
          <section className="border border-light-border dark:border-dark-border rounded-md p-gutter-md bg-light-surface dark:bg-dark-surface flex flex-wrap gap-gutter-md font-mono text-mono-sm">
            <span>Protocol: {filters.protocol}</span>
            <span>IP: {filters.ip || 'Any'}</span>
            <span>Time Range: {filters.timeRange}</span>
            <span>Scope: {filters.scope}</span>
            <span>Internal CIDRs: {filters.subnet}</span>
          </section>

          {/* Summary Tables: Top 10 Hosts & Top Protocols */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md">
            <section className="border border-light-border dark:border-dark-border rounded-md bg-light-surface dark:bg-dark-surface overflow-hidden">
              <div className="px-gutter-md py-gutter-sm bg-light-surface-secondary dark:bg-dark-surface-secondary border-b border-light-border dark:border-dark-border font-headline text-headline-sm">
                Top 10 Hosts by Volume
              </div>
              <table className="w-full text-left border-collapse">
                <thead className="border-b border-light-border dark:border-dark-border font-label text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  <tr>
                    <th className="px-gutter-md py-gutter-xs">Host IP</th>
                    <th className="px-gutter-md py-gutter-xs text-right">Sent</th>
                    <th className="px-gutter-md py-gutter-xs text-right">Recv</th>
                    <th className="px-gutter-md py-gutter-xs text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-border dark:divide-dark-border font-mono text-mono-sm tabular-nums">
                  {hosts.slice(0, 10).map((h) => (
                    <tr key={h.ip}>
                      <td className="px-gutter-md py-gutter-xs">
                        {h.ip}
                        {hostLabels[h.ip] && (
                          <span className="font-body text-body-sm text-light-on-surface-muted dark:text-dark-on-surface-muted ml-1.5">
                            ({hostLabels[h.ip]})
                          </span>
                        )}
                      </td>
                      <td className="px-gutter-md py-gutter-xs text-right">{formatBytes(h.sentBytes)}</td>
                      <td className="px-gutter-md py-gutter-xs text-right">{formatBytes(h.recvBytes)}</td>
                      <td className="px-gutter-md py-gutter-xs text-right font-medium">{formatBytes(h.totalBytes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            <section className="border border-light-border dark:border-dark-border rounded-md bg-light-surface dark:bg-dark-surface overflow-hidden">
              <div className="px-gutter-md py-gutter-sm bg-light-surface-secondary dark:bg-dark-surface-secondary border-b border-light-border dark:border-dark-border font-headline text-headline-sm">
                Protocol Summary
              </div>
              <table className="w-full text-left border-collapse">
                <thead className="border-b border-light-border dark:border-dark-border font-label text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  <tr>
                    <th className="px-gutter-md py-gutter-xs">Protocol</th>
                    <th className="px-gutter-md py-gutter-xs text-right">Share</th>
                    <th className="px-gutter-md py-gutter-xs text-right">Packets</th>
                    <th className="px-gutter-md py-gutter-xs text-right">Bytes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-border dark:divide-dark-border font-mono text-mono-sm tabular-nums">
                  {protocols.map((p) => (
                    <tr key={p.protocol}>
                      <td className="px-gutter-md py-gutter-xs">{p.protocol}</td>
                      <td className="px-gutter-md py-gutter-xs text-right">{formatPercent(p.share)}</td>
                      <td className="px-gutter-md py-gutter-xs text-right">{formatInt(p.packets)}</td>
                      <td className="px-gutter-md py-gutter-xs text-right font-medium">{formatBytes(p.bytes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>
        </>
      )}
    </main>
  );
}

export default ReportsPage;
