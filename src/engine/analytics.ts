import type { Classification, Filters, Flow, TimeRangeKey } from './types';
import { inCidr, isInternal, parseCidr, parseCidrList } from './ip';

/** Formula: rate_bps = (bytes * 8) / interval_seconds. Returns null when interval_seconds <= 0. */
export function rateBps(bytes: number, intervalSeconds: number): number | null {
  if (!Number.isFinite(bytes) || !Number.isFinite(intervalSeconds) || intervalSeconds <= 0) {
    return null;
  }
  return (bytes * 8) / intervalSeconds;
}

/** Formula: mbps = rate_bps / 1_000_000. Returns null when interval_seconds <= 0. */
export function rateMbps(bytes: number, intervalSeconds: number): number | null {
  const bps = rateBps(bytes, intervalSeconds);
  return bps === null ? null : bps / 1_000_000;
}

/** Formula: avg_packet_size = bytes / packet_count. Returns null when packet_count <= 0. */
export function avgPacketSize(bytes: number, packetCount: number): number | null {
  if (!Number.isFinite(bytes) || !Number.isFinite(packetCount) || packetCount <= 0) {
    return null;
  }
  return bytes / packetCount;
}

const RANGE_MS: Record<Exclude<TimeRangeKey, 'all'>, number> = {
  '5m': 5 * 60 * 1000,
  '15m': 15 * 60 * 1000,
  '30m': 30 * 60 * 1000,
  '1h': 60 * 60 * 1000,
  '6h': 6 * 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
};

/** Applies global filters to a list of flows identically across all pages. */
export function filterFlows(flows: Flow[], filters: Filters): Flow[] {
  if (!flows.length) return [];

  // Determine the latest timestamp in the dataset so relative windows ("5m", "1h", "24h") anchor to dataset end.
  let maxEnd = -Infinity;
  if (filters.timeRange !== 'all') {
    for (const f of flows) {
      if (f.end > maxEnd) maxEnd = f.end;
    }
  }
  const minTime = filters.timeRange === 'all' ? -Infinity : maxEnd - RANGE_MS[filters.timeRange];

  const ipQuery = filters.ip.trim();
  const ipCidr = ipQuery ? parseCidr(ipQuery) : null;
  const ipLower = ipQuery.toLowerCase();

  const internalCidrs = parseCidrList(filters.subnet);
  const protoFilter = filters.protocol && filters.protocol !== 'All' ? filters.protocol.toUpperCase() : null;

  const out: Flow[] = [];
  for (const f of flows) {
    if (f.end < minTime) continue;

    if (protoFilter && f.protocol.toUpperCase() !== protoFilter && f.transport.toUpperCase() !== protoFilter) {
      continue;
    }

    if (ipQuery) {
      if (ipCidr) {
        if (!inCidr(f.srcIp, ipCidr) && !inCidr(f.dstIp, ipCidr)) continue;
      } else {
        if (!f.srcIp.toLowerCase().includes(ipLower) && !f.dstIp.toLowerCase().includes(ipLower)) continue;
      }
    }

    if (filters.scope !== 'all' && internalCidrs.length > 0) {
      const srcInt = isInternal(f.srcIp, internalCidrs);
      const dstInt = isInternal(f.dstIp, internalCidrs);
      if (filters.scope === 'internal' && !(srcInt && dstInt)) continue;
      if (filters.scope === 'external' && !(!srcInt && !dstInt)) continue;
      if (filters.scope === 'outbound' && !(srcInt && !dstInt)) continue;
      if (filters.scope === 'inbound' && !(!srcInt && dstInt)) continue;
    }

    out.push(f);
  }
  return out;
}

export interface TimeBin {
  start: number;
  end: number;
  bytes: number;
  packets: number;
  flows: number;
  mbps: number;
  byProtocol: Record<string, number>;
}

/**
 * Splits flows into fixed-width time bins and distributes each flow's bytes
 * proportionally across the bins it overlaps. Never double-counts bytes.
 */
export function buildTimeBins(flows: Flow[], binSeconds: number): TimeBin[] {
  if (!flows.length || binSeconds <= 0) return [];
  let minStart = Infinity;
  let maxEnd = -Infinity;
  for (const f of flows) {
    if (f.start < minStart) minStart = f.start;
    if (f.end > maxEnd) maxEnd = f.end;
  }
  const binMs = binSeconds * 1000;
  const firstBin = Math.floor(minStart / binMs) * binMs;
  const lastBin = Math.floor(maxEnd / binMs) * binMs;

  // If the time span would exceed 2000 bins, widen binMs so charts stay fast and accurate.
  const actualBinMs =
    Math.floor((lastBin - firstBin) / binMs) + 1 > 2000
      ? Math.ceil((maxEnd - minStart) / 1000) || binMs
      : binMs;
  const actualBinSeconds = actualBinMs / 1000;
  const actualCount = Math.max(1, Math.floor((maxEnd - firstBin) / actualBinMs) + 1);

  const bins: TimeBin[] = Array.from({ length: actualCount }, (_, i) => ({
    start: firstBin + i * actualBinMs,
    end: firstBin + (i + 1) * actualBinMs,
    bytes: 0,
    packets: 0,
    flows: 0,
    mbps: 0,
    byProtocol: {},
  }));

  for (const f of flows) {
    const startIdx = Math.max(0, Math.min(actualCount - 1, Math.floor((f.start - firstBin) / actualBinMs)));
    const endIdx = Math.max(startIdx, Math.min(actualCount - 1, Math.floor((f.end - firstBin) / actualBinMs)));
    const spanMs = f.end - f.start;

    if (spanMs <= 0 || startIdx === endIdx) {
      const b = bins[startIdx];
      b.bytes += f.bytes;
      b.packets += f.packets;
      b.flows += 1;
      b.byProtocol[f.protocol] = (b.byProtocol[f.protocol] ?? 0) + f.bytes;
    } else {
      for (let i = startIdx; i <= endIdx; i++) {
        const b = bins[i];
        const overlapStart = Math.max(f.start, b.start);
        const overlapEnd = Math.min(f.end, b.end);
        const fraction = Math.max(0, (overlapEnd - overlapStart) / spanMs);
        const sliceBytes = f.bytes * fraction;
        const slicePackets = f.packets * fraction;
        b.bytes += sliceBytes;
        b.packets += slicePackets;
        b.flows += 1;
        b.byProtocol[f.protocol] = (b.byProtocol[f.protocol] ?? 0) + sliceBytes;
      }
    }
  }

  for (const b of bins) {
    b.mbps = rateMbps(b.bytes, actualBinSeconds) ?? 0;
  }
  return bins;
}

/** Picks a sensible default bin width (seconds) for a flow set. */
export function autoBinSeconds(flows: Flow[]): number {
  if (!flows.length) return 60;
  let minStart = Infinity;
  let maxEnd = -Infinity;
  for (const f of flows) {
    if (f.start < minStart) minStart = f.start;
    if (f.end > maxEnd) maxEnd = f.end;
  }
  const spanS = (maxEnd - minStart) / 1000;
  if (spanS <= 120) return 5;
  if (spanS <= 900) return 30;
  if (spanS <= 3600) return 60;
  if (spanS <= 14400) return 300;
  if (spanS <= 86400) return 900;
  return 3600;
}

export interface KpiSummary {
  totalBytes: number;
  totalPackets: number;
  totalFlows: number;
  activeHosts: number;
  avgRateMbps: number;
  peakRateMbps: number;
  avgPacketBytes: number | null;
  spanSeconds: number;
  timeRange: { start: number; end: number } | null;
}

/**
 * Computes global KPIs directly from directional flows.
 * Global totalBytes is the sum of flow.bytes (never summing sent + received across hosts,
 * which would double-count every flow).
 */
export function computeKpis(flows: Flow[], bins?: TimeBin[]): KpiSummary {
  if (!flows.length) {
    return {
      totalBytes: 0,
      totalPackets: 0,
      totalFlows: 0,
      activeHosts: 0,
      avgRateMbps: 0,
      peakRateMbps: 0,
      avgPacketBytes: null,
      spanSeconds: 0,
      timeRange: null,
    };
  }
  let totalBytes = 0;
  let totalPackets = 0;
  let minStart = Infinity;
  let maxEnd = -Infinity;
  const hosts = new Set<string>();

  for (const f of flows) {
    totalBytes += f.bytes;
    totalPackets += f.packets;
    hosts.add(f.srcIp);
    hosts.add(f.dstIp);
    if (f.start < minStart) minStart = f.start;
    if (f.end > maxEnd) maxEnd = f.end;
  }

  const spanSeconds = Math.max(0, (maxEnd - minStart) / 1000);
  const effectiveBins = bins ?? buildTimeBins(flows, autoBinSeconds(flows));
  let peakRateMbps = 0;
  for (const b of effectiveBins) {
    if (b.mbps > peakRateMbps) peakRateMbps = b.mbps;
  }
  const avgRateMbps = rateMbps(totalBytes, spanSeconds) ?? 0;

  return {
    totalBytes,
    totalPackets,
    totalFlows: flows.length,
    activeHosts: hosts.size,
    avgRateMbps,
    peakRateMbps,
    avgPacketBytes: avgPacketSize(totalBytes, totalPackets),
    spanSeconds,
    timeRange: { start: minStart, end: maxEnd },
  };
}

export interface HostSummary {
  ip: string;
  sentBytes: number;
  recvBytes: number;
  totalBytes: number;
  sentPackets: number;
  recvPackets: number;
  flows: number;
  topProtocol: string;
  firstSeen: number;
  lastSeen: number;
  internal: boolean;
  protocols: { protocol: string; bytes: number; share: number }[];
  peers: { ip: string; bytes: number; sentBytes: number; recvBytes: number; flows: number }[];
}

export function computeHosts(flows: Flow[], subnetCidr: string): HostSummary[] {
  const internalCidrs = parseCidrList(subnetCidr);
  interface Acc {
    sentBytes: number;
    recvBytes: number;
    sentPackets: number;
    recvPackets: number;
    flows: number;
    firstSeen: number;
    lastSeen: number;
    protos: Map<string, number>;
    peers: Map<string, { sentBytes: number; recvBytes: number; flows: number }>;
  }
  const map = new Map<string, Acc>();
  const ensure = (ip: string): Acc => {
    let a = map.get(ip);
    if (!a) {
      a = {
        sentBytes: 0,
        recvBytes: 0,
        sentPackets: 0,
        recvPackets: 0,
        flows: 0,
        firstSeen: Infinity,
        lastSeen: -Infinity,
        protos: new Map(),
        peers: new Map(),
      };
      map.set(ip, a);
    }
    return a;
  };

  for (const f of flows) {
    const src = ensure(f.srcIp);
    src.sentBytes += f.bytes;
    src.sentPackets += f.packets;
    src.flows += 1;
    if (f.start < src.firstSeen) src.firstSeen = f.start;
    if (f.end > src.lastSeen) src.lastSeen = f.end;
    src.protos.set(f.protocol, (src.protos.get(f.protocol) ?? 0) + f.bytes);
    const sp = src.peers.get(f.dstIp) ?? { sentBytes: 0, recvBytes: 0, flows: 0 };
    sp.sentBytes += f.bytes;
    sp.flows += 1;
    src.peers.set(f.dstIp, sp);

    const dst = ensure(f.dstIp);
    dst.recvBytes += f.bytes;
    dst.recvPackets += f.packets;
    dst.flows += 1;
    if (f.start < dst.firstSeen) dst.firstSeen = f.start;
    if (f.end > dst.lastSeen) dst.lastSeen = f.end;
    dst.protos.set(f.protocol, (dst.protos.get(f.protocol) ?? 0) + f.bytes);
    const dp = dst.peers.get(f.srcIp) ?? { sentBytes: 0, recvBytes: 0, flows: 0 };
    dp.recvBytes += f.bytes;
    dp.flows += 1;
    dst.peers.set(f.srcIp, dp);
  }

  const result: HostSummary[] = [];
  for (const [ip, a] of map) {
    const totalBytes = a.sentBytes + a.recvBytes;
    const protocols = Array.from(a.protos.entries())
      .map(([protocol, bytes]) => ({
        protocol,
        bytes,
        share: totalBytes > 0 ? (bytes / totalBytes) * 100 : 0,
      }))
      .sort((x, y) => y.bytes - x.bytes);

    const peers = Array.from(a.peers.entries())
      .map(([peerIp, p]) => ({
        ip: peerIp,
        bytes: p.sentBytes + p.recvBytes,
        sentBytes: p.sentBytes,
        recvBytes: p.recvBytes,
        flows: p.flows,
      }))
      .sort((x, y) => y.bytes - x.bytes);

    result.push({
      ip,
      sentBytes: a.sentBytes,
      recvBytes: a.recvBytes,
      totalBytes,
      sentPackets: a.sentPackets,
      recvPackets: a.recvPackets,
      flows: a.flows,
      topProtocol: protocols[0]?.protocol ?? 'OTHER',
      firstSeen: a.firstSeen,
      lastSeen: a.lastSeen,
      internal: isInternal(ip, internalCidrs),
      protocols,
      peers,
    });
  }

  return result.sort((a, b) => b.totalBytes - a.totalBytes);
}

export interface ProtocolSummary {
  protocol: string;
  bytes: number;
  packets: number;
  flows: number;
  share: number;
  classification: Classification | 'mixed';
  verifiedFlows: number;
  portBasedFlows: number;
  topHosts: { ip: string; bytes: number }[];
}

export function computeProtocols(flows: Flow[]): ProtocolSummary[] {
  let totalBytes = 0;
  interface Acc {
    bytes: number;
    packets: number;
    flows: number;
    verified: number;
    portBased: number;
    hosts: Map<string, number>;
  }
  const map = new Map<string, Acc>();

  for (const f of flows) {
    totalBytes += f.bytes;
    let a = map.get(f.protocol);
    if (!a) {
      a = { bytes: 0, packets: 0, flows: 0, verified: 0, portBased: 0, hosts: new Map() };
      map.set(f.protocol, a);
    }
    a.bytes += f.bytes;
    a.packets += f.packets;
    a.flows += 1;
    if (f.classification === 'verified') a.verified += 1;
    else a.portBased += 1;
    a.hosts.set(f.srcIp, (a.hosts.get(f.srcIp) ?? 0) + f.bytes);
    if (f.dstIp !== f.srcIp) {
      a.hosts.set(f.dstIp, (a.hosts.get(f.dstIp) ?? 0) + f.bytes);
    }
  }

  return Array.from(map.entries())
    .map(([protocol, a]) => {
      const classification: Classification | 'mixed' =
        a.verified > 0 && a.portBased > 0 ? 'mixed' : a.verified > 0 ? 'verified' : 'port-based';
      const topHosts = Array.from(a.hosts.entries())
        .map(([ip, bytes]) => ({ ip, bytes }))
        .sort((x, y) => y.bytes - x.bytes)
        .slice(0, 5);
      return {
        protocol,
        bytes: a.bytes,
        packets: a.packets,
        flows: a.flows,
        share: totalBytes > 0 ? (a.bytes / totalBytes) * 100 : 0,
        classification,
        verifiedFlows: a.verified,
        portBasedFlows: a.portBased,
        topHosts,
      };
    })
    .sort((a, b) => b.bytes - a.bytes);
}

export interface GraphNode {
  id: string;
  bytes: number;
  sentBytes: number;
  recvBytes: number;
  flows: number;
  topProtocol: string;
  internal: boolean;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  bytes: number;
  packets: number;
  flows: number;
  topProtocol: string;
  protocols: { protocol: string; bytes: number }[];
}

export interface CommunicationGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
  totalHosts: number;
}

/**
 * Builds an observed IP communication graph limited to the top N hosts by volume.
 * Edges aggregate bidirectional communication between pairs of visible hosts.
 */
export function computeGraph(flows: Flow[], subnetCidr: string, topN: number | 'all'): CommunicationGraph {
  const allHosts = computeHosts(flows, subnetCidr);
  const selectedHosts = topN === 'all' ? allHosts : allHosts.slice(0, topN);
  const visible = new Set(selectedHosts.map((h) => h.ip));

  interface EdgeAcc {
    source: string;
    target: string;
    bytes: number;
    packets: number;
    flows: number;
    protos: Map<string, number>;
  }
  const edgeMap = new Map<string, EdgeAcc>();

  for (const f of flows) {
    if (!visible.has(f.srcIp) || !visible.has(f.dstIp) || f.srcIp === f.dstIp) continue;
    const [a, b] = f.srcIp < f.dstIp ? [f.srcIp, f.dstIp] : [f.dstIp, f.srcIp];
    const key = `${a}__${b}`;
    let e = edgeMap.get(key);
    if (!e) {
      e = { source: a, target: b, bytes: 0, packets: 0, flows: 0, protos: new Map() };
      edgeMap.set(key, e);
    }
    e.bytes += f.bytes;
    e.packets += f.packets;
    e.flows += 1;
    e.protos.set(f.protocol, (e.protos.get(f.protocol) ?? 0) + f.bytes);
  }

  const nodes: GraphNode[] = selectedHosts.map((h) => ({
    id: h.ip,
    bytes: h.totalBytes,
    sentBytes: h.sentBytes,
    recvBytes: h.recvBytes,
    flows: h.flows,
    topProtocol: h.topProtocol,
    internal: h.internal,
  }));

  const edges: GraphEdge[] = Array.from(edgeMap.entries())
    .map(([id, e]) => {
      const protocols = Array.from(e.protos.entries())
        .map(([protocol, bytes]) => ({ protocol, bytes }))
        .sort((x, y) => y.bytes - x.bytes);
      return {
        id,
        source: e.source,
        target: e.target,
        bytes: e.bytes,
        packets: e.packets,
        flows: e.flows,
        topProtocol: protocols[0]?.protocol ?? 'OTHER',
        protocols,
      };
    })
    .sort((a, b) => b.bytes - a.bytes);

  return { nodes, edges, totalHosts: allHosts.length };
}
