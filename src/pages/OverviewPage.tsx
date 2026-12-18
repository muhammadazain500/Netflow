import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import type { EChartsCoreOption } from 'echarts/core';
import { useNetflowStore, selectActiveDataset, selectFilteredFlows } from '../store/useNetflowStore';
import {
  autoBinSeconds,
  buildTimeBins,
  computeHosts,
  computeKpis,
  computeProtocols,
} from '../engine/analytics';
import {
  CHART_BG_CLASSES,
  formatBytes,
  formatCompactNumber,
  formatDuration,
  formatInt,
  formatMbps,
  formatPercent,
  formatTimeRangeUtc,
  formatTimeShortUtc,
} from '../engine/format';
import { EChart } from '../components/EChart';
import { EmptyState } from '../components/EmptyState';

type Granularity = '1m' | '5m' | '1h' | 'All';

const GRANULARITY_SECONDS: Record<Exclude<Granularity, 'All'>, number> = {
  '1m': 60,
  '5m': 300,
  '1h': 3600,
};

export function OverviewPage() {
  const activeDataset = useNetflowStore(selectActiveDataset);
  const filteredFlows = useNetflowStore(selectFilteredFlows);
  const filters = useNetflowStore((s) => s.filters);
  const hostLabels = useNetflowStore((s) => s.hostLabels);
  const theme = useNetflowStore((s) => s.theme);

  const [granularity, setGranularity] = useState<Granularity>('5m');

  const binSeconds = useMemo(() => {
    if (granularity === 'All') return autoBinSeconds(filteredFlows);
    return GRANULARITY_SECONDS[granularity];
  }, [granularity, filteredFlows]);

  const timeBins = useMemo(() => buildTimeBins(filteredFlows, binSeconds), [filteredFlows, binSeconds]);
  const kpis = useMemo(() => computeKpis(filteredFlows, timeBins), [filteredFlows, timeBins]);
  const protocols = useMemo(() => computeProtocols(filteredFlows), [filteredFlows]);
  const hosts = useMemo(() => computeHosts(filteredFlows, filters.subnet), [filteredFlows, filters.subnet]);

  const topProtocols = useMemo(() => {
    if (protocols.length <= 6) return protocols;
    const head = protocols.slice(0, 5);
    const rest = protocols.slice(5);
    const restBytes = rest.reduce((s, p) => s + p.bytes, 0);
    const restPackets = rest.reduce((s, p) => s + p.packets, 0);
    const restFlows = rest.reduce((s, p) => s + p.flows, 0);
    const share = kpis.totalBytes > 0 ? (restBytes / kpis.totalBytes) * 100 : 0;
    return [
      ...head,
      {
        protocol: 'Other',
        bytes: restBytes,
        packets: restPackets,
        flows: restFlows,
        share,
        classification: 'mixed' as const,
        verifiedFlows: 0,
        portBasedFlows: 0,
        topHosts: [],
      },
    ];
  }, [protocols, kpis.totalBytes]);

  const topHosts = useMemo(() => hosts.slice(0, 5), [hosts]);
  const recentFlows = useMemo(
    () => filteredFlows.slice().sort((a, b) => b.end - a.end).slice(0, 8),
    [filteredFlows],
  );

  const chartOption: EChartsCoreOption = useMemo(() => {
    const isDark = theme === 'dark';
    const textMuted = isDark ? '#a3a3a3' : '#525252';
    const gridLine = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.12)';
    const tooltipBg = isDark ? '#141414' : '#ffffff';
    const tooltipBorder = isDark ? '#262626' : '#d4d4d4';
    const tooltipText = isDark ? '#ffffff' : '#000000';

    const labels = timeBins.map((b) => formatTimeShortUtc(b.start));
    const values = timeBins.map((b) => Number(b.mbps.toFixed(3)));

    let peakIdx = -1;
    let peakVal = -1;
    values.forEach((v, idx) => {
      if (v > peakVal) {
        peakVal = v;
        peakIdx = idx;
      }
    });

    return {
      animation: false,
      grid: { left: 48, right: 16, top: 24, bottom: 26 },
      tooltip: {
        trigger: 'axis',
        backgroundColor: tooltipBg,
        borderColor: tooltipBorder,
        borderWidth: 1,
        textStyle: { color: tooltipText, fontFamily: 'JetBrains Mono Variable, monospace', fontSize: 12 },
        formatter: (params: unknown) => {
          const list = Array.isArray(params) ? params : [params];
          const first = list[0] as { dataIndex?: number } | undefined;
          const idx = first?.dataIndex ?? 0;
          const bin = timeBins[idx];
          if (!bin) return '';
          return [
            `<div>${formatTimeShortUtc(bin.start)} to ${formatTimeShortUtc(bin.end)} UTC</div>`,
            `<div>Rate: <strong>${formatMbps(bin.mbps)}</strong></div>`,
            `<div>Volume: ${formatBytes(bin.bytes)} (${formatInt(bin.flows)} flows)</div>`,
          ].join('');
        },
      },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: labels,
        axisLine: { lineStyle: { color: gridLine } },
        axisTick: { show: false },
        axisLabel: { color: textMuted, fontFamily: 'JetBrains Mono Variable, monospace', fontSize: 11 },
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: gridLine } },
        axisLabel: { color: textMuted, fontFamily: 'JetBrains Mono Variable, monospace', fontSize: 11 },
      },
      series: [
        {
          name: 'Throughput (Mbps)',
          type: 'line',
          data: values,
          showSymbol: false,
          smooth: false,
          lineStyle: { color: '#2563eb', width: 2 },
          itemStyle: { color: '#2563eb' },
          areaStyle: { color: 'rgba(37, 99, 235, 0.10)' },
          markPoint:
            peakIdx >= 0 && peakVal > 0
              ? {
                  symbol: 'circle',
                  symbolSize: 8,
                  itemStyle: { color: '#dc2626' },
                  label: {
                    show: true,
                    position: 'top',
                    formatter: `Peak: ${formatMbps(peakVal)}`,
                    color: '#dc2626',
                    fontFamily: 'JetBrains Mono Variable, monospace',
                    fontSize: 11,
                    fontWeight: 600,
                  },
                  data: [{ coord: [peakIdx, peakVal] }],
                }
              : undefined,
        },
      ],
    };
  }, [timeBins, theme]);

  return (
    <main className="p-page-margin flex flex-col gap-gutter-md">
      {/* Page Header + Subtle Sub-row Summary */}
      <div className="flex flex-wrap items-baseline justify-between gap-gutter-md">
        <div className="flex items-center gap-gutter-sm">
          <h1 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Overview
          </h1>
          {activeDataset?.synthetic && (
            <span className="inline-flex items-center px-gutter-sm py-0.5 rounded border border-light-border dark:border-dark-border bg-light-surface-secondary dark:bg-dark-surface-secondary font-mono text-mono-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
              Synthetic sample
            </span>
          )}
        </div>
        <div className="flex items-center gap-gutter-md font-mono text-mono-sm text-light-on-surface-muted dark:text-dark-on-surface-muted tabular-nums">
          <span>
            Total Flows:{' '}
            <strong className="text-light-on-surface dark:text-dark-on-surface font-medium">
              {formatInt(kpis.totalFlows)}
            </strong>
          </span>
          <span>/</span>
          <span>
            Average Rate:{' '}
            <strong className="text-light-on-surface dark:text-dark-on-surface font-medium">
              {formatMbps(kpis.avgRateMbps)}
            </strong>
          </span>
        </div>
      </div>

      {filteredFlows.length === 0 ? (
        <EmptyState />
      ) : (
        <>
          {/* 4 Compact KPI Cards in a Single Row */}
          <section aria-label="Key telemetry metrics" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md items-stretch">
            <article className="h-full bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-md p-gutter-md flex flex-col justify-between gap-gutter-xs">
              <header className="flex items-center justify-between">
                <h2 className="font-label text-label-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  Total Traffic
                </h2>
                <span className="font-mono text-mono-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  {activeDataset?.format === 'wireshark' ? 'L2' : 'L3'}
                </span>
              </header>
              <p className="font-mono text-mono-lg text-light-on-surface dark:text-dark-on-surface tabular-nums">
                {formatBytes(kpis.totalBytes)}
              </p>
            </article>

            <article className="h-full bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-md p-gutter-md flex flex-col justify-between gap-gutter-xs">
              <header className="flex items-center justify-between">
                <h2 className="font-label text-label-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  Active Hosts
                </h2>
                <span className="font-mono text-mono-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  IP
                </span>
              </header>
              <p className="font-mono text-mono-lg text-light-on-surface dark:text-dark-on-surface tabular-nums">
                {formatInt(kpis.activeHosts)}
              </p>
            </article>

            <article className="h-full bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-md p-gutter-md flex flex-col justify-between gap-gutter-xs">
              <header className="flex items-center justify-between">
                <h2 className="font-label text-label-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  Total Packets
                </h2>
                <span className="font-mono text-mono-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  PKT
                </span>
              </header>
              <p className="font-mono text-mono-lg text-light-on-surface dark:text-dark-on-surface tabular-nums">
                {formatCompactNumber(kpis.totalPackets)}
              </p>
            </article>

            <article className="h-full bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-md p-gutter-md flex flex-col justify-between gap-gutter-xs">
              <header className="flex items-center justify-between">
                <h2 className="font-label text-label-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  Peak Rate
                </h2>
                <span className="font-mono text-mono-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  MAX
                </span>
              </header>
              <p className="font-mono text-mono-lg text-light-on-surface dark:text-dark-on-surface tabular-nums">
                {formatMbps(kpis.peakRateMbps)}
              </p>
            </article>
          </section>

          {/* Main Full-Width Card: Traffic over time (Mbps) */}
          <section
            aria-label="Traffic over time"
            className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-md p-gutter-md flex flex-col gap-gutter-md"
          >
            <div className="flex flex-wrap items-center justify-between gap-gutter-md">
              <div className="flex items-baseline gap-gutter-sm">
                <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
                  Traffic over time (Mbps)
                </h2>
                <span className="font-mono text-mono-sm text-light-on-surface-muted dark:text-dark-on-surface-muted tabular-nums">
                  {formatTimeRangeUtc(kpis.timeRange)}
                </span>
              </div>
              <div
                className="inline-flex items-center rounded border border-light-border dark:border-dark-border bg-light-surface-secondary dark:bg-dark-surface-secondary p-gutter-xs"
                role="group"
                aria-label="Time bin granularity"
              >
                {(['1m', '5m', '1h', 'All'] as Granularity[]).map((g) => (
                  <button
                    key={g}
                    type="button"
                    aria-pressed={granularity === g}
                    onClick={() => setGranularity(g)}
                    className={`px-gutter-sm py-gutter-xs rounded-sm font-mono text-mono-sm transition-colors duration-state-change cursor-pointer ${
                      granularity === g
                        ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                        : 'text-light-on-surface dark:text-dark-on-surface hover:bg-light-primary/5 dark:hover:bg-dark-primary/10'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>

            <EChart option={chartOption} height={215} />
          </section>

          {/* Two-Column Grid: Protocol Distribution & Top Consumers */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md items-stretch">
            {/* Left Card: Protocol distribution */}
            <section
              aria-label="Protocol distribution"
              className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-md p-gutter-md flex flex-col gap-gutter-md"
            >
              <div className="flex items-baseline justify-between">
                <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
                  Protocol distribution
                </h2>
                <span className="font-mono text-mono-sm text-light-on-surface-muted dark:text-dark-on-surface-muted tabular-nums">
                  {formatBytes(kpis.totalBytes)} total
                </span>
              </div>
              <div className="flex flex-col gap-gutter-sm">
                {topProtocols.map((p, idx) => (
                  <div key={p.protocol} className="flex flex-col gap-gutter-xs">
                    <div className="flex items-center justify-between font-mono text-mono-sm tabular-nums">
                      <span className="inline-flex items-center gap-gutter-xs text-light-on-surface dark:text-dark-on-surface font-medium">
                        <span
                          className={`w-2 h-2 rounded-sm inline-block ${CHART_BG_CLASSES[idx % CHART_BG_CLASSES.length]}`}
                          aria-hidden="true"
                        />
                        {p.protocol}
                      </span>
                      <span className="text-light-on-surface-muted dark:text-dark-on-surface-muted">
                        {formatPercent(p.share)} / {formatBytes(p.bytes)}
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-sm bg-light-surface-secondary dark:bg-dark-surface-secondary overflow-hidden">
                      <div
                        className={`h-full ${CHART_BG_CLASSES[idx % CHART_BG_CLASSES.length]}`}
                        style={{ width: `${Math.max(1, Math.min(100, p.share))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Right Card: Top consumers */}
            <section
              aria-label="Top consumers"
              className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-md p-gutter-md flex flex-col gap-gutter-md"
            >
              <div className="flex items-baseline justify-between">
                <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
                  Top consumers
                </h2>
                <span className="font-mono text-mono-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  Top {topHosts.length} hosts
                </span>
              </div>
              <div className="flex flex-col gap-gutter-sm">
                {topHosts.map((h, idx) => {
                  const maxBytes = topHosts[0]?.totalBytes || 1;
                  const pct = (h.totalBytes / maxBytes) * 100;
                  const friendly = hostLabels[h.ip];
                  return (
                    <div key={h.ip} className="flex flex-col gap-gutter-xs">
                      <div className="flex items-center justify-between font-mono text-mono-sm tabular-nums gap-2">
                        <span className="text-light-on-surface dark:text-dark-on-surface font-medium truncate">
                          {h.ip}
                          {friendly && (
                            <span className="font-body text-body-sm text-light-on-surface-muted dark:text-dark-on-surface-muted ml-2">
                              ({friendly})
                            </span>
                          )}
                        </span>
                        <span className="text-light-on-surface-muted dark:text-dark-on-surface-muted shrink-0">
                          {formatBytes(h.totalBytes)}
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-sm bg-light-surface-secondary dark:bg-dark-surface-secondary overflow-hidden">
                        <div
                          className={`h-full ${CHART_BG_CLASSES[idx % CHART_BG_CLASSES.length]}`}
                          style={{ width: `${Math.max(2, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Bottom Compact Table: Recent flows */}
          <section aria-label="Recent flows" className="flex flex-col gap-gutter-sm">
            <div className="flex items-baseline justify-between">
              <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
                Recent flows
              </h2>
              <Link
                to="/explorer"
                className="font-mono text-mono-sm text-light-on-surface-muted dark:text-dark-on-surface-muted hover:text-light-on-surface dark:hover:text-dark-on-surface"
              >
                Showing latest {recentFlows.length} records (View all)
              </Link>
            </div>
            <div className="w-full overflow-x-auto border border-light-border dark:border-dark-border rounded-md bg-light-surface dark:bg-dark-surface">
              <table className="w-full text-left border-collapse">
                <thead className="bg-light-surface-secondary dark:bg-dark-surface-secondary border-b border-light-border dark:border-dark-border">
                  <tr>
                    <th scope="col" className="px-gutter-md py-gutter-sm font-label text-label-md">Source IP</th>
                    <th scope="col" className="px-gutter-md py-gutter-sm font-label text-label-md">Destination IP</th>
                    <th scope="col" className="px-gutter-md py-gutter-sm font-label text-label-md">Protocol</th>
                    <th scope="col" className="px-gutter-md py-gutter-sm font-label text-label-md text-right">Port</th>
                    <th scope="col" className="px-gutter-md py-gutter-sm font-label text-label-md text-right">Packets</th>
                    <th scope="col" className="px-gutter-md py-gutter-sm font-label text-label-md text-right">Bytes</th>
                    <th scope="col" className="px-gutter-md py-gutter-sm font-label text-label-md text-right">Duration</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-border dark:divide-dark-border">
                  {recentFlows.map((flow) => (
                    <tr
                      key={flow.id}
                      className="hover:bg-light-surface-secondary/50 dark:hover:bg-dark-surface-secondary/50 transition-colors duration-state-change"
                    >
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-md tabular-nums">{flow.srcIp}</td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-md tabular-nums">{flow.dstIp}</td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm">{flow.protocol}</td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-md text-right tabular-nums">
                        {flow.dstPort ?? flow.srcPort ?? 'N/A'}
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-md text-right tabular-nums">
                        {formatInt(flow.packets)}
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-md text-right tabular-nums">
                        {formatBytes(flow.bytes)}
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-md text-light-on-surface-muted dark:text-dark-on-surface-muted text-right tabular-nums">
                        {formatDuration(flow.duration)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </main>
  );
}
