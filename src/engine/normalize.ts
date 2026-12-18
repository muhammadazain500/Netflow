import type {
  ColumnMapping,
  FieldKey,
  Flow,
  NormalizeResult,
  PacketRecord,
  RejectedSample,
  SourceFormat,
} from './types';
import { isIp } from './ip';
import {
  classifyByPorts,
  interpretWiresharkProtocol,
  isPortless,
  normalizeNetflowProtocol,
  normalizeTransportName,
  transportForAppLabel,
} from './protocols';
import { aggregatePackets, DEFAULT_ACTIVE_TIMEOUT_S, DEFAULT_IDLE_TIMEOUT_S } from './aggregator';

export type RawRow = Record<string, string>;

export interface FieldDef {
  key: FieldKey;
  label: string;
  required: boolean;
  aliases: string[];
}

export const WIRESHARK_FIELDS: FieldDef[] = [
  { key: 'time', label: 'Time', required: true, aliases: ['time', 'timestamp', 'frame.time', 'frame.time_epoch', 'frame.time_relative', 'ts', 'arrival time'] },
  { key: 'src', label: 'Source', required: true, aliases: ['source', 'src', 'ip.src', 'source address', 'src_ip'] },
  { key: 'dst', label: 'Destination', required: true, aliases: ['destination', 'dst', 'ip.dst', 'destination address', 'dst_ip'] },
  { key: 'protocol', label: 'Protocol', required: true, aliases: ['protocol', 'proto', '_ws.col.protocol'] },
  { key: 'length', label: 'Length', required: true, aliases: ['length', 'frame.len', 'len', 'frame length', 'size'] },
  { key: 'info', label: 'Info', required: false, aliases: ['info', '_ws.col.info'] },
  { key: 'srcPort', label: 'Source Port', required: false, aliases: ['source port', 'src port', 'srcport', 'tcp.srcport', 'udp.srcport', 'src_port'] },
  { key: 'dstPort', label: 'Destination Port', required: false, aliases: ['destination port', 'dst port', 'dstport', 'tcp.dstport', 'udp.dstport', 'dst_port'] },
];

export const NETFLOW_FIELDS: FieldDef[] = [
  { key: 'srcIp', label: 'Source IP', required: true, aliases: ['src_ip', 'srcip', 'srcaddr', 'src_addr', 'ipv4_src_addr', 'sourceipv4address', 'source_ip', 'sa', 'src', 'source', 'ip_src'] },
  { key: 'dstIp', label: 'Destination IP', required: true, aliases: ['dst_ip', 'dstip', 'dstaddr', 'dst_addr', 'ipv4_dst_addr', 'destinationipv4address', 'destination_ip', 'da', 'dst', 'destination', 'ip_dst'] },
  { key: 'srcPort', label: 'Source Port', required: false, aliases: ['src_port', 'srcport', 'l4_src_port', 'sourcetransportport', 'source_port', 'sp', 'sport'] },
  { key: 'dstPort', label: 'Destination Port', required: false, aliases: ['dst_port', 'dstport', 'l4_dst_port', 'destinationtransportport', 'destination_port', 'dp', 'dport'] },
  { key: 'protocol', label: 'Protocol', required: true, aliases: ['protocol', 'proto', 'l4_proto', 'protocolidentifier', 'ip_protocol', 'pr', 'prot'] },
  { key: 'bytes', label: 'Bytes', required: true, aliases: ['bytes', 'in_bytes', 'octets', 'doctets', 'ibyt', 'byt', 'octetdeltacount', 'total_bytes', 'num_bytes'] },
  { key: 'packets', label: 'Packets', required: false, aliases: ['packets', 'in_pkts', 'pkts', 'dpkts', 'ipkt', 'pkt', 'packetdeltacount', 'total_packets', 'num_packets'] },
  { key: 'startTime', label: 'Start Time', required: true, aliases: ['start_time', 'starttime', 'first', 'first_switched', 'flowstartmilliseconds', 'flowstartseconds', 'flow_start', 'stime', 'ts', 'start', 'timestamp', 'time'] },
  { key: 'endTime', label: 'End Time', required: false, aliases: ['end_time', 'endtime', 'last', 'last_switched', 'flowendmilliseconds', 'flowendseconds', 'flow_end', 'ltime', 'te', 'end'] },
  { key: 'duration', label: 'Duration (s)', required: false, aliases: ['duration', 'td', 'dur', 'duration_s', 'flow_duration_s', 'flowdurationseconds'] },
  { key: 'durationMs', label: 'Duration (ms)', required: false, aliases: ['duration_ms', 'flow_duration_ms', 'flowdurationmilliseconds'] },
  { key: 'app', label: 'Application', required: false, aliases: ['app', 'application', 'l7_proto', 'app_protocol', 'applicationname', 'service'] },
];

export function fieldsFor(format: SourceFormat): FieldDef[] {
  return format === 'wireshark' ? WIRESHARK_FIELDS : NETFLOW_FIELDS;
}

/** Canonical header form: lowercase alphanumerics only ("No." becomes "no", "src_ip" becomes "srcip"). */
export function canon(h: string): string {
  return h.replace(/^\uFEFF/, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function autoMap(headers: string[], defs: FieldDef[]): Partial<Record<FieldKey, string | null>> {
  const byCanon = new Map<string, string>();
  for (const h of headers) if (!byCanon.has(canon(h))) byCanon.set(canon(h), h);
  const used = new Set<string>();
  const out: Partial<Record<FieldKey, string | null>> = {};
  for (const def of defs) {
    let hit: string | null = null;
    for (const a of def.aliases) {
      const h = byCanon.get(canon(a));
      if (h && !used.has(h)) {
        hit = h;
        break;
      }
    }
    if (hit) used.add(hit);
    out[def.key] = hit;
  }
  return out;
}

export function missingRequired(mapping: ColumnMapping): FieldDef[] {
  return fieldsFor(mapping.format).filter((d) => d.required && !mapping.fields[d.key]);
}

/** Detects Wireshark vs NetFlow/IPFIX from the header row and builds an automatic mapping. */
export function detectMapping(headers: string[]): { mapping: ColumnMapping; complete: boolean; score: number } {
  const ws: ColumnMapping = { format: 'wireshark', fields: autoMap(headers, WIRESHARK_FIELDS) };
  const nf: ColumnMapping = { format: 'netflow', fields: autoMap(headers, NETFLOW_FIELDS) };
  const cs = new Set(headers.map(canon));
  const hasFlowMetrics = ['bytes', 'inbytes', 'octets', 'doctets', 'ibyt', 'packets', 'inpkts', 'pkts', 'dpkts'].some((h) => cs.has(h));
  const wsLike = cs.has('info') || cs.has('length') || cs.has('no') || cs.has('framelen');
  const wsMissing = missingRequired(ws).length;
  const nfMissing = missingRequired(nf).length;
  let pick: ColumnMapping;
  if (hasFlowMetrics && nfMissing <= wsMissing) pick = nf;
  else if (wsLike && wsMissing <= nfMissing) pick = ws;
  else pick = nfMissing <= wsMissing ? nf : ws;
  const missing = missingRequired(pick).length;
  const total = fieldsFor(pick.format).length;
  const matched = Object.values(pick.fields).filter(Boolean).length;
  return { mapping: pick, complete: missing === 0, score: matched / total };
}

/* ------------------------------------------------------------------ */
/* Value parsers                                                       */
/* ------------------------------------------------------------------ */

const MONTHS: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

/**
 * Parses a timestamp into epoch ms.
 * Accepts epoch seconds, epoch ms, ISO 8601, "YYYY-MM-DD HH:MM:SS.ffffff" and
 * Wireshark absolute dates ("Dec 18, 2026 14:00:01.123456000 UTC").
 * Returns { relative: true } for small numbers (Wireshark relative seconds).
 */
export function parseTime(raw: string): { ms: number; relative: boolean } | null {
  const t = raw.trim();
  if (!t) return null;
  if (/^-?\d+(\.\d+)?$/.test(t)) {
    const n = Number(t);
    if (!Number.isFinite(n) || n < 0) return null;
    if (n >= 1e12) return { ms: n, relative: false }; // epoch ms
    if (n >= 1e9) return { ms: n * 1000, relative: false }; // epoch s
    return { ms: n * 1000, relative: true }; // relative seconds
  }
  // Wireshark absolute: "Dec 18, 2026 14:00:01.123456000 UTC"
  const ws = /^([A-Za-z]{3})\s+(\d{1,2}),\s*(\d{4})\s+(\d{1,2}):(\d{2}):(\d{2})(?:\.(\d+))?(?:\s+(\S+))?$/.exec(t);
  if (ws) {
    const mon = MONTHS[ws[1].toLowerCase()];
    if (mon === undefined) return null;
    const frac = ws[7] ? Number(`0.${ws[7]}`) * 1000 : 0;
    const tz = ws[8]?.toUpperCase();
    const args = [Number(ws[3]), mon, Number(ws[2]), Number(ws[4]), Number(ws[5]), Number(ws[6])] as const;
    const base = !tz || tz === 'UTC' || tz === 'GMT' ? Date.UTC(...args) : new Date(...args).getTime();
    return Number.isFinite(base) ? { ms: base + frac, relative: false } : null;
  }
  // Trim sub-millisecond digits so Date.parse accepts the string.
  const cleaned = t.replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1');
  const ms = Date.parse(cleaned);
  if (Number.isFinite(ms)) return { ms, relative: false };
  const ms2 = Date.parse(t);
  return Number.isFinite(ms2) ? { ms: ms2, relative: false } : null;
}

export function parsePort(raw: string | undefined): number | null | 'invalid' {
  if (raw === undefined) return null;
  const t = raw.trim();
  if (!t || t === '-' || t.toLowerCase() === 'nan') return null;
  if (!/^\d+(\.0+)?$/.test(t)) return 'invalid';
  const n = Number(t);
  return n >= 0 && n <= 65535 ? n : 'invalid';
}

export function parseCount(raw: string | undefined): number | null {
  if (raw === undefined) return null;
  const t = raw.trim().replace(/,/g, '');
  if (!t) return null;
  if (!/^\d+(\.\d+)?$/.test(t)) return NaN;
  return Number(t);
}

const INFO_PORTS_RE = /^\s*(\d{1,5})\s*(?:\u2192|->|>)\s*(\d{1,5})\b/;
const INFO_PORTS_RE2 = /Src(?:\s+|\s*)Port:\s*(\d{1,5}).*?Dst(?:\s+|\s*)Port:\s*(\d{1,5})/i;

/** Extracts ports from a Wireshark Info column ("51234 \u2192 443 [ACK] ..."). */
export function portsFromInfo(info: string): [number, number] | null {
  const m = INFO_PORTS_RE.exec(info) ?? INFO_PORTS_RE2.exec(info);
  if (!m) return null;
  const a = Number(m[1]);
  const b = Number(m[2]);
  if (a > 65535 || b > 65535) return null;
  return [a, b];
}

/* ------------------------------------------------------------------ */
/* Normalization                                                       */
/* ------------------------------------------------------------------ */

class Rejector {
  count = 0;
  reasons: Record<string, number> = {};
  samples: RejectedSample[] = [];
  reject(row: number, reason: string) {
    this.count++;
    this.reasons[reason] = (this.reasons[reason] ?? 0) + 1;
    if (this.samples.length < 25) this.samples.push({ row, reason });
  }
}

function get(row: RawRow, header: string | null | undefined): string | undefined {
  if (!header) return undefined;
  const v = row[header];
  return v === undefined || v === null ? undefined : String(v);
}

export interface NormalizeOptions {
  /** epoch ms used as t=0 when a Wireshark export uses relative seconds */
  relativeBase?: number;
  idleTimeoutS?: number;
  activeTimeoutS?: number;
  /** row index offset for error messages (header line = 1) */
  rowOffset?: number;
  onProgress?: (fraction: number) => void;
}

function timeRangeOf(flows: Flow[]): { start: number; end: number } | null {
  if (!flows.length) return null;
  let s = Infinity;
  let e = -Infinity;
  for (const f of flows) {
    if (f.start < s) s = f.start;
    if (f.end > e) e = f.end;
  }
  return { start: s, end: e };
}

/** Normalizes NetFlow/IPFIX flow rows into Flow records. Invalid rows are rejected with a reason. */
export function normalizeNetflowRows(rows: RawRow[], mapping: ColumnMapping, opts: NormalizeOptions = {}): NormalizeResult {
  const f = mapping.fields;
  const rej = new Rejector();
  const flows: Flow[] = [];
  const offset = opts.rowOffset ?? 2;
  let relativeRows = 0;
  const step = Math.max(1, Math.floor(rows.length / 50));

  for (let i = 0; i < rows.length; i++) {
    if (opts.onProgress && i % step === 0) opts.onProgress(i / rows.length);
    const r = rows[i];
    const rowNo = i + offset;
    const src = (get(r, f.srcIp) ?? '').trim();
    const dst = (get(r, f.dstIp) ?? '').trim();
    if (!src || !dst) {
      rej.reject(rowNo, 'Missing source or destination IP');
      continue;
    }
    if (!isIp(src) || !isIp(dst)) {
      rej.reject(rowNo, 'Invalid IP address');
      continue;
    }
    const protoRaw = normalizeNetflowProtocol(get(r, f.protocol) ?? '');
    if (!protoRaw) {
      rej.reject(rowNo, 'Missing protocol');
      continue;
    }
    const bytes = parseCount(get(r, f.bytes));
    if (bytes === null || !Number.isFinite(bytes) || bytes < 0) {
      rej.reject(rowNo, 'Invalid or missing byte count');
      continue;
    }
    const pk = parseCount(get(r, f.packets));
    if (pk !== null && (!Number.isFinite(pk) || pk < 0)) {
      rej.reject(rowNo, 'Invalid packet count');
      continue;
    }
    const sp = parsePort(get(r, f.srcPort));
    const dp = parsePort(get(r, f.dstPort));
    if (sp === 'invalid' || dp === 'invalid') {
      rej.reject(rowNo, 'Invalid port number');
      continue;
    }
    const st = parseTime(get(r, f.startTime) ?? '');
    if (!st) {
      rej.reject(rowNo, 'Invalid or missing start time');
      continue;
    }
    if (st.relative) relativeRows++;
    const base = st.relative ? (opts.relativeBase ?? 0) : 0;
    const start = base + st.ms;
    let end: number | null = null;
    const etRaw = get(r, f.endTime);
    if (etRaw !== undefined && etRaw.trim()) {
      const et = parseTime(etRaw);
      if (!et) {
        rej.reject(rowNo, 'Invalid end time');
        continue;
      }
      end = (et.relative ? (opts.relativeBase ?? 0) : 0) + et.ms;
    }
    if (end === null) {
      const d = parseCount(get(r, f.duration));
      const dms = parseCount(get(r, f.durationMs));
      if (d !== null && Number.isFinite(d)) end = start + d * 1000;
      else if (dms !== null && Number.isFinite(dms)) end = start + dms;
      else end = start; // no end and no duration: treat as a zero-duration flow
    }
    if (end < start) {
      rej.reject(rowNo, 'End time before start time');
      continue;
    }

    // Transport and display label
    let transport = protoRaw;
    let protocol: string;
    let classification: Flow['classification'];
    const appLabel = (get(r, f.app) ?? '').trim();
    const impliedTransport = transportForAppLabel(protoRaw);
    if (!['TCP', 'UDP', 'SCTP'].includes(protoRaw) && impliedTransport && !isPortless(protoRaw)) {
      // Protocol column already carries an application label such as "HTTPS" or "DNS".
      transport = impliedTransport;
    }
    const portless = isPortless(transport);
    const srcPort = portless ? null : sp;
    const dstPort = portless ? null : dp;
    if (appLabel) {
      protocol = appLabel.toUpperCase() === 'HTTPS' ? 'HTTPS' : appLabel;
      classification = 'verified';
    } else if (transport !== protoRaw) {
      protocol = protoRaw === 'MDNS' ? 'mDNS' : protoRaw;
      classification = 'verified';
    } else if (transport === 'TCP' || transport === 'UDP') {
      const c = classifyByPorts(transport, srcPort, dstPort);
      protocol = c.protocol;
      classification = c.classification;
    } else {
      protocol = normalizeTransportName(transport);
      classification = 'verified';
    }

    flows.push({
      id: flows.length,
      srcIp: src,
      dstIp: dst,
      srcPort,
      dstPort,
      transport: normalizeTransportName(transport),
      protocol,
      classification,
      bytes,
      packets: pk ?? 0,
      start,
      end,
      duration: (end - start) / 1000,
    });
  }
  opts.onProgress?.(1);
  return {
    flows,
    rowCount: rows.length,
    packetRows: 0,
    rejectedCount: rej.count,
    rejectReasons: rej.reasons,
    rejectedSamples: rej.samples,
    timeRange: timeRangeOf(flows),
    byteDefinition: relativeRows ? 'Exported flow bytes (relative times)' : 'Exported flow bytes (L3 IP)',
  };
}

/** Normalizes Wireshark packet rows, then aggregates them into directional five-tuple flows. */
export function normalizeWiresharkRows(rows: RawRow[], mapping: ColumnMapping, opts: NormalizeOptions = {}): NormalizeResult {
  const f = mapping.fields;
  const rej = new Rejector();
  const packets: PacketRecord[] = [];
  const offset = opts.rowOffset ?? 2;
  const step = Math.max(1, Math.floor(rows.length / 50));
  let relative = false;

  for (let i = 0; i < rows.length; i++) {
    if (opts.onProgress && i % step === 0) opts.onProgress((i / rows.length) * 0.8);
    const r = rows[i];
    const rowNo = i + offset;
    const src = (get(r, f.src) ?? '').trim();
    const dst = (get(r, f.dst) ?? '').trim();
    if (!src || !dst) {
      rej.reject(rowNo, 'Missing source or destination');
      continue;
    }
    if (/\s/.test(src) || /\s/.test(dst)) {
      rej.reject(rowNo, 'Malformed endpoint address');
      continue;
    }
    const t = parseTime(get(r, f.time) ?? '');
    if (!t) {
      rej.reject(rowNo, 'Invalid or missing time');
      continue;
    }
    if (t.relative) relative = true;
    const len = parseCount(get(r, f.length));
    if (len === null || !Number.isFinite(len) || len < 0) {
      rej.reject(rowNo, 'Invalid or missing length');
      continue;
    }
    const protoRaw = (get(r, f.protocol) ?? '').trim();
    if (!protoRaw) {
      rej.reject(rowNo, 'Missing protocol');
      continue;
    }
    const info = get(r, f.info) ?? '';
    let sp = parsePort(get(r, f.srcPort));
    let dp = parsePort(get(r, f.dstPort));
    if (sp === 'invalid' || dp === 'invalid') {
      rej.reject(rowNo, 'Invalid port number');
      continue;
    }
    if (sp === null && dp === null && info) {
      const p = portsFromInfo(info);
      if (p) [sp, dp] = p;
    }
    const upper = protoRaw.toUpperCase();
    if (sp === null && dp === null && upper === 'DNS') {
      // DNS rows rarely show ports in Info; infer the service side from the message type.
      if (/response/i.test(info)) sp = 53;
      else dp = 53;
    }
    const interp = interpretWiresharkProtocol(protoRaw, sp, dp);
    const portless = isPortless(interp.transport);
    packets.push({
      time: t.ms,
      src,
      dst,
      srcPort: portless ? null : sp,
      dstPort: portless ? null : dp,
      transport: interp.transport,
      label: interp.label,
      classification: interp.classification,
      length: len,
    });
  }

  if (relative) {
    const base = opts.relativeBase ?? 0;
    for (const p of packets) if (p.time < 1e12) p.time += base;
  }
  opts.onProgress?.(0.85);
  const flows = aggregatePackets(packets, {
    idleTimeoutS: opts.idleTimeoutS ?? DEFAULT_IDLE_TIMEOUT_S,
    activeTimeoutS: opts.activeTimeoutS ?? DEFAULT_ACTIVE_TIMEOUT_S,
  });
  opts.onProgress?.(1);
  return {
    flows,
    rowCount: rows.length,
    packetRows: packets.length,
    rejectedCount: rej.count,
    rejectReasons: rej.reasons,
    rejectedSamples: rej.samples,
    timeRange: timeRangeOf(flows),
    byteDefinition: relative ? 'Frame length (relative times)' : 'Frame length (L2 bytes)',
  };
}

export function normalizeRows(rows: RawRow[], mapping: ColumnMapping, opts: NormalizeOptions = {}): NormalizeResult {
  return mapping.format === 'wireshark' ? normalizeWiresharkRows(rows, mapping, opts) : normalizeNetflowRows(rows, mapping, opts);
}
