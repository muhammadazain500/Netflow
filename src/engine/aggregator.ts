import type { Classification, Flow, PacketRecord } from './types';

export const DEFAULT_IDLE_TIMEOUT_S = 15;
export const DEFAULT_ACTIVE_TIMEOUT_S = 120;

export interface AggregatorOptions {
  idleTimeoutS?: number;
  activeTimeoutS?: number;
}

interface OpenFlow {
  srcIp: string;
  dstIp: string;
  srcPort: number | null;
  dstPort: number | null;
  transport: string;
  bytes: number;
  packets: number;
  start: number;
  last: number;
  /** bytes per display label, used to pick the most specific label */
  labels: Map<string, { bytes: number; classification: Classification; generic: boolean }>;
}

/** Directional five-tuple key. Portless protocols use "-" in place of ports. */
export function flowKey(p: { src: string; dst: string; srcPort: number | null; dstPort: number | null; transport: string }): string {
  return `${p.src}|${p.dst}|${p.srcPort ?? '-'}|${p.dstPort ?? '-'}|${p.transport}`;
}

const GENERIC_LABELS = new Set(['TCP', 'UDP']);

function finalize(o: OpenFlow, id: number): Flow {
  // Prefer the dissector label that carried the most bytes; generic TCP/UDP only if nothing better.
  let best: { label: string; bytes: number; classification: Classification } | null = null;
  let fallback: { label: string; bytes: number; classification: Classification } | null = null;
  for (const [label, v] of o.labels) {
    const generic = v.generic || GENERIC_LABELS.has(label);
    const target = generic ? fallback : best;
    if (!target || v.bytes > target.bytes) {
      const next = { label, bytes: v.bytes, classification: v.classification };
      if (generic) fallback = next;
      else best = next;
    }
  }
  const pick = best ?? fallback ?? { label: o.transport, bytes: 0, classification: 'verified' as Classification };
  return {
    id,
    srcIp: o.srcIp,
    dstIp: o.dstIp,
    srcPort: o.srcPort,
    dstPort: o.dstPort,
    transport: o.transport,
    protocol: pick.label,
    classification: pick.classification,
    bytes: o.bytes,
    packets: o.packets,
    start: o.start,
    end: o.last,
    duration: Math.max(0, (o.last - o.start) / 1000),
  };
}

/**
 * Aggregates packets into directional flows keyed by
 * (src_ip, dst_ip, src_port, dst_port, protocol).
 *
 * A flow is closed and a new one started when either
 *  - idle timeout: the gap since the flow's last packet exceeds `idleTimeoutS`, or
 *  - active timeout: the flow has been open longer than `activeTimeoutS`.
 *
 * Single packet flows have duration 0. Rates for them are reported as undefined
 * by the analytics layer instead of dividing by zero.
 */
export function aggregatePackets(packets: PacketRecord[], opts: AggregatorOptions = {}): Flow[] {
  const idleMs = (opts.idleTimeoutS ?? DEFAULT_IDLE_TIMEOUT_S) * 1000;
  const activeMs = (opts.activeTimeoutS ?? DEFAULT_ACTIVE_TIMEOUT_S) * 1000;
  const sorted = packets.slice().sort((a, b) => a.time - b.time);
  const open = new Map<string, OpenFlow>();
  const done: OpenFlow[] = [];

  for (const p of sorted) {
    const key = flowKey(p);
    let o = open.get(key);
    if (o && (p.time - o.last > idleMs || p.time - o.start > activeMs)) {
      done.push(o);
      o = undefined;
    }
    if (!o) {
      o = {
        srcIp: p.src,
        dstIp: p.dst,
        srcPort: p.srcPort,
        dstPort: p.dstPort,
        transport: p.transport,
        bytes: 0,
        packets: 0,
        start: p.time,
        last: p.time,
        labels: new Map(),
      };
      open.set(key, o);
    }
    o.bytes += p.length;
    o.packets += 1;
    o.last = p.time;
    const l = o.labels.get(p.label);
    if (l) l.bytes += p.length;
    else o.labels.set(p.label, { bytes: p.length, classification: p.classification, generic: GENERIC_LABELS.has(p.label) && p.classification === 'verified' });
  }
  for (const o of open.values()) done.push(o);
  done.sort((a, b) => a.start - b.start);
  return done.map((o, i) => finalize(o, i));
}
