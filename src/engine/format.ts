/** Formatting helpers for bytes, rates, packet counts, durations, and UTC timestamps. */

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1000 && idx < units.length - 1) {
    val /= 1000;
    idx++;
  }
  const decimals = idx === 0 ? 0 : val >= 100 ? 1 : 2;
  return `${val.toFixed(decimals)} ${units[idx]}`;
}

export function formatCompactNumber(n: number): string {
  if (!Number.isFinite(n)) return '0';
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(1)}K`;
  return Math.round(n).toLocaleString('en-US');
}

export function formatInt(n: number): string {
  if (!Number.isFinite(n)) return '0';
  return Math.round(n).toLocaleString('en-US');
}

export function formatMbps(mbps: number | null | undefined): string {
  if (mbps === null || mbps === undefined || !Number.isFinite(mbps)) return 'N/A';
  if (mbps >= 1000) return `${(mbps / 1000).toFixed(2)} Gbps`;
  if (mbps >= 100) return `${mbps.toFixed(1)} Mbps`;
  if (mbps >= 1) return `${mbps.toFixed(2)} Mbps`;
  if (mbps >= 0.001) return `${(mbps * 1000).toFixed(1)} Kbps`;
  if (mbps === 0) return '0 Mbps';
  return `${(mbps * 1_000_000).toFixed(0)} bps`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0.00s';
  if (seconds < 60) return `${seconds.toFixed(2)}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}m ${s.toFixed(1)}s`;
}

export function formatPercent(pct: number): string {
  if (!Number.isFinite(pct)) return '0.0%';
  return `${pct.toFixed(1)}%`;
}

export function formatTimeUtc(ms: number): string {
  if (!Number.isFinite(ms)) return 'N/A';
  const d = new Date(ms);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  const ss = String(d.getUTCSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export function formatTimeShortUtc(ms: number): string {
  if (!Number.isFinite(ms)) return 'N/A';
  const d = new Date(ms);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatTimeRangeUtc(range: { start: number; end: number } | null): string {
  if (!range) return 'No timestamps';
  return `${formatTimeShortUtc(range.start)} to ${formatTimeShortUtc(range.end)} UTC`;
}

export function formatIsoUtc(ms: number): string {
  if (!Number.isFinite(ms)) return 'N/A';
  return new Date(ms).toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, ' UTC');
}

export const CHART_COLORS = [
  '#032430',
  '#0f766e',
  '#2563eb',
  '#d97706',
  '#dc2626',
  '#64748b',
] as const;

export const CHART_BG_CLASSES = [
  'bg-chart-1',
  'bg-chart-2',
  'bg-chart-3',
  'bg-chart-4',
  'bg-chart-5',
  'bg-chart-6',
] as const;
