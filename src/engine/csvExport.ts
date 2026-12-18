import type { Flow } from './types';
import type { HostSummary, ProtocolSummary, TimeBin } from './analytics';
import { avgPacketSize, rateMbps } from './analytics';

function csvCell(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return '';
  const s = String(v);
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function toCsv(headers: string[], rows: (string | number | null | undefined)[][]): string {
  const lines = [headers.map(csvCell).join(',')];
  for (const r of rows) {
    lines.push(r.map(csvCell).join(','));
  }
  return lines.join('\r\n') + '\r\n';
}

export function downloadCsv(filename: string, csvText: string): void {
  const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function hostsToCsv(hosts: HostSummary[], labels: Record<string, string>): string {
  return toCsv(
    ['ip', 'friendly_name', 'scope', 'sent_bytes', 'recv_bytes', 'total_bytes', 'flows', 'top_protocol', 'first_seen_utc', 'last_seen_utc'],
    hosts.map((h) => [
      h.ip,
      labels[h.ip] ?? '',
      h.internal ? 'internal' : 'external',
      h.sentBytes,
      h.recvBytes,
      h.totalBytes,
      h.flows,
      h.topProtocol,
      new Date(h.firstSeen).toISOString(),
      new Date(h.lastSeen).toISOString(),
    ]),
  );
}

export function protocolsToCsv(protocols: ProtocolSummary[]): string {
  return toCsv(
    ['protocol', 'bytes', 'packets', 'flows', 'share_pct', 'classification', 'top_hosts'],
    protocols.map((p) => [
      p.protocol,
      p.bytes,
      p.packets,
      p.flows,
      p.share.toFixed(2),
      p.classification,
      p.topHosts.map((h) => h.ip).join('; '),
    ]),
  );
}

export function flowsToCsv(flows: Flow[]): string {
  return toCsv(
    ['src_ip', 'dst_ip', 'src_port', 'dst_port', 'transport', 'protocol', 'classification', 'packets', 'bytes', 'avg_packet_bytes', 'rate_mbps', 'start_time_utc', 'end_time_utc', 'duration_s'],
    flows.map((f) => {
      const avgPkt = avgPacketSize(f.bytes, f.packets);
      const mbps = rateMbps(f.bytes, f.duration);
      return [
        f.srcIp,
        f.dstIp,
        f.srcPort ?? '',
        f.dstPort ?? '',
        f.transport,
        f.protocol,
        f.classification,
        f.packets,
        f.bytes,
        avgPkt === null ? '' : avgPkt.toFixed(1),
        mbps === null ? '' : mbps.toFixed(4),
        new Date(f.start).toISOString(),
        new Date(f.end).toISOString(),
        f.duration.toFixed(3),
      ];
    }),
  );
}

export function timeBinsToCsv(bins: TimeBin[]): string {
  return toCsv(
    ['bin_start_utc', 'bin_end_utc', 'bytes', 'packets', 'flows', 'rate_mbps'],
    bins.map((b) => [
      new Date(b.start).toISOString(),
      new Date(b.end).toISOString(),
      Math.round(b.bytes),
      Math.round(b.packets),
      b.flows,
      b.mbps.toFixed(4),
    ]),
  );
}
