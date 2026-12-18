/**
 * Core data model for NETFLOW.
 * Every metric in the UI is derived from arrays of `Flow` records.
 */

export type Classification = 'verified' | 'port-based';

export type SourceFormat = 'wireshark' | 'netflow';

/** A single directional flow (one five-tuple, one direction, one time window). */
export interface Flow {
  id: number;
  srcIp: string;
  dstIp: string;
  /** null for portless protocols (ICMP, ARP, GRE, ...) or when the export has no ports */
  srcPort: number | null;
  dstPort: number | null;
  /** Transport or network layer protocol (TCP, UDP, ICMP, ARP, ...) */
  transport: string;
  /** Display protocol label (HTTPS, DNS, QUIC, TCP, ...) */
  protocol: string;
  /** How the display protocol label was obtained */
  classification: Classification;
  bytes: number;
  packets: number;
  /** epoch milliseconds */
  start: number;
  /** epoch milliseconds */
  end: number;
  /** seconds, (end - start) / 1000, never negative */
  duration: number;
}

/** A normalized packet row from a Wireshark export, before flow aggregation. */
export interface PacketRecord {
  time: number; // epoch ms
  src: string;
  dst: string;
  srcPort: number | null;
  dstPort: number | null;
  transport: string;
  label: string;
  classification: Classification;
  length: number;
}

export interface RejectedSample {
  row: number;
  reason: string;
}

export interface Dataset {
  id: string;
  name: string;
  format: SourceFormat;
  synthetic: boolean;
  /** data rows in the source file (excluding header) */
  rowCount: number;
  rejectedCount: number;
  rejectReasons: Record<string, number>;
  rejectedSamples: RejectedSample[];
  /** packets ingested (Wireshark only) */
  packetRows: number;
  flows: Flow[];
  timeRange: { start: number; end: number } | null;
  byteDefinition: string;
  mapping: ColumnMapping;
  headers: string[];
  importedAt: number;
}

export type FieldKey =
  | 'time'
  | 'src'
  | 'dst'
  | 'protocol'
  | 'length'
  | 'info'
  | 'srcPort'
  | 'dstPort'
  | 'srcIp'
  | 'dstIp'
  | 'bytes'
  | 'packets'
  | 'startTime'
  | 'endTime'
  | 'duration'
  | 'durationMs'
  | 'app';

export interface ColumnMapping {
  format: SourceFormat;
  fields: Partial<Record<FieldKey, string | null>>;
}

export type TimeRangeKey = 'all' | '5m' | '15m' | '30m' | '1h' | '6h' | '24h';

export type ScopeKey = 'all' | 'internal' | 'external' | 'inbound' | 'outbound';

export interface Filters {
  protocol: string; // 'All' or a protocol label
  ip: string; // '' = any, supports substring or CIDR
  timeRange: TimeRangeKey;
  subnet: string; // comma separated CIDR list that defines "internal"
  scope: ScopeKey;
}

export interface NormalizeResult {
  flows: Flow[];
  rowCount: number;
  packetRows: number;
  rejectedCount: number;
  rejectReasons: Record<string, number>;
  rejectedSamples: RejectedSample[];
  timeRange: { start: number; end: number } | null;
  byteDefinition: string;
}
