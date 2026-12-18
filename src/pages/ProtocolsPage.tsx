import { useMemo } from 'react';
import { Lock } from 'lucide-react';
import type { EChartsCoreOption } from 'echarts/core';
import { useNetflowStore, useFilteredFlows } from '../store/useNetflowStore';
import {
  autoBinSeconds,
  buildTimeBins,
  computeProtocols,
  rateMbps,
} from '../engine/analytics';
import {
  CHART_BG_CLASSES,
  CHART_COLORS,
  formatBytes,
  formatInt,
  formatPercent,
  formatTimeShortUtc,
} from '../engine/format';
import { EChart } from '../components/EChart';
import { EmptyState } from '../components/EmptyState';

export function ProtocolsPage() {
  const filteredFlows = useFilteredFlows();
  const filters = useNetflowStore((s) => s.filters);
  const setFilter = useNetflowStore((s) => s.setFilter);
  const theme = useNetflowStore((s) => s.theme);

  const protocols = useMemo(() => computeProtocols(filteredFlows), [filteredFlows]);
  const binSeconds = useMemo(() => autoBinSeconds(filteredFlows), [filteredFlows]);
  const timeBins = useMemo(() => buildTimeBins(filteredFlows, binSeconds), [filteredFlows, binSeconds]);

  const topNames = useMemo(() => protocols.slice(0, 6).map((p) => p.protocol), [protocols]);

  const chartOption: EChartsCoreOption = useMemo(() => {
    const isDark = theme === 'dark';
    const textMuted = isDark ? '#a3a3a3' : '#525252';
    const gridLine = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.12)';
    const tooltipBg = isDark ? '#141414' : '#ffffff';
    const tooltipBorder = isDark ? '#262626' : '#d4d4d4';
    const tooltipText = isDark ? '#ffffff' : '#000000';

    const labels = timeBins.map((b) => formatTimeShortUtc(b.start));
    const actualBinS = timeBins.length > 0 ? (timeBins[0].end - timeBins[0].start) / 1000 : binSeconds;

    return {
      animation: false,
      grid: { left: 48, right: 16, top: 34, bottom: 26 },
      legend: {
        top: 0,
        left: 0,
        textStyle: { color: textMuted, fontFamily: 'JetBrains Mono Variable, monospace', fontSize: 11 },
        itemWidth: 10,
        itemHeight: 10,
      },
      tooltip: {
        trigger: 'axis',
        backgroundColor: tooltipBg,
        borderColor: tooltipBorder,
        borderWidth: 1,
        textStyle: { color: tooltipText, fontFamily: 'JetBrains Mono Variable, monospace', fontSize: 12 },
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
        name: 'Mbps',
        nameTextStyle: { color: textMuted, fontFamily: 'JetBrains Mono Variable, monospace', fontSize: 11 },
        splitLine: { lineStyle: { color: gridLine } },
        axisLabel: { color: textMuted, fontFamily: 'JetBrains Mono Variable, monospace', fontSize: 11 },
      },
      series: topNames.map((name, idx) => ({
        name,
        type: 'line',
        stack: 'total',
        showSymbol: false,
        lineStyle: { width: 1.5, color: CHART_COLORS[idx % CHART_COLORS.length] },
        itemStyle: { color: CHART_COLORS[idx % CHART_COLORS.length] },
        areaStyle: { opacity: 0.14 },
        data: timeBins.map((b) => Number((rateMbps(b.byProtocol[name] ?? 0, actualBinS) ?? 0).toFixed(3))),
      })),
    };
  }, [timeBins, topNames, binSeconds, theme]);

  return (
    <main className="p-page-margin flex flex-col gap-gutter-md">
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <h1 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface">
          Protocols
        </h1>
        <div className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded bg-light-surface-secondary dark:bg-dark-surface-secondary border border-light-border dark:border-dark-border text-light-on-surface-muted dark:text-dark-on-surface-muted font-body text-body-sm">
          <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Encrypted HTTPS traffic does not reveal visited websites or URL paths.</span>
        </div>
      </div>

      {filteredFlows.length === 0 ? (
        <EmptyState />
      ) : (
        <>
          {/* Usage Over Time Multi-Series Chart */}
          <section
            aria-label="Protocol usage over time"
            className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-md p-gutter-md flex flex-col gap-gutter-sm"
          >
            <div className="flex items-baseline justify-between">
              <h2 className="font-headline text-headline-md">Protocol throughput over time (Mbps)</h2>
              <span className="font-mono text-mono-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                Top {topNames.length} protocols stacked
              </span>
            </div>
            <EChart option={chartOption} height={240} />
          </section>

          {/* Protocols Breakdown Table */}
          <section aria-label="Protocol breakdown" className="flex flex-col gap-gutter-sm">
            <div className="flex items-baseline justify-between">
              <div>
                <h2 className="font-headline text-headline-md">Protocol breakdown</h2>
                <p className="font-body text-[11px] text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  Click any protocol row to toggle global protocol filtering
                </p>
              </div>
              <span className="font-mono text-mono-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                {protocols.length} protocols observed
              </span>
            </div>
            <div className="w-full overflow-x-auto border border-light-border dark:border-dark-border rounded-md bg-light-surface dark:bg-dark-surface">
              <table className="w-full text-left border-collapse">
                <thead className="bg-light-surface-secondary dark:bg-dark-surface-secondary border-b border-light-border dark:border-dark-border">
                  <tr>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-md">Protocol</th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-md">Classification</th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-md text-right">Volume</th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-md text-right">Share</th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-md text-right">Packets</th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-md text-right">Flows</th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-md">Top Hosts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-border dark:divide-dark-border">
                  {protocols.map((p, idx) => (
                    <tr
                      key={p.protocol}
                      onClick={() => setFilter('protocol', filters.protocol === p.protocol ? 'All' : p.protocol)}
                      className={`cursor-pointer transition-colors duration-state-change ${
                        filters.protocol === p.protocol
                          ? 'bg-light-surface-secondary dark:bg-dark-surface-secondary'
                          : 'hover:bg-light-surface-secondary/50 dark:hover:bg-dark-surface-secondary/50'
                      }`}
                    >
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-md font-medium">
                        <span className="inline-flex items-center gap-gutter-xs">
                          <span
                            className={`w-2 h-2 rounded-sm inline-block ${CHART_BG_CLASSES[idx % CHART_BG_CLASSES.length]}`}
                            aria-hidden="true"
                          />
                          {p.protocol}
                        </span>
                      </td>
                      <td className="px-gutter-md py-gutter-sm">
                        <span
                          className={`inline-flex items-center px-gutter-sm py-0.5 rounded border font-label text-label-sm ${
                            p.classification === 'verified'
                              ? 'border-light-primary/30 dark:border-dark-primary/30 bg-light-primary/5 dark:bg-dark-primary/10 text-light-on-surface dark:text-dark-on-surface'
                              : 'border-light-border dark:border-dark-border bg-light-surface-secondary dark:bg-dark-surface-secondary text-light-on-surface-muted dark:text-dark-on-surface-muted'
                          }`}
                        >
                          {p.classification === 'verified'
                            ? 'Verified'
                            : p.classification === 'port-based'
                              ? 'Port-based'
                              : 'Mixed'}
                        </span>
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-md text-right tabular-nums">
                        {formatBytes(p.bytes)}
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-md text-right tabular-nums">
                        {formatPercent(p.share)}
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-md text-right tabular-nums">
                        {formatInt(p.packets)}
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-md text-right tabular-nums">
                        {formatInt(p.flows)}
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface-muted dark:text-dark-on-surface-muted tabular-nums">
                        {p.topHosts
                          .slice(0, 3)
                          .map((h) => h.ip)
                          .join(', ')}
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

export default ProtocolsPage;
