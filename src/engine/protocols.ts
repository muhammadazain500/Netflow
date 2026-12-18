import type { Classification } from './types';

/** IANA protocol numbers commonly seen in NetFlow/IPFIX exports. */
export const IP_PROTOCOL_NUMBERS: Record<number, string> = {
  1: 'ICMP',
  2: 'IGMP',
  6: 'TCP',
  17: 'UDP',
  47: 'GRE',
  50: 'ESP',
  51: 'AH',
  58: 'ICMPv6',
  89: 'OSPF',
  132: 'SCTP',
};

/** Protocols that carry no transport layer ports. */
export const PORTLESS = new Set(['ICMP', 'ICMPV6', 'ARP', 'IGMP', 'GRE', 'ESP', 'AH', 'OSPF', 'RARP', 'LLDP', 'STP', 'CDP']);

export function isPortless(transport: string): boolean {
  return PORTLESS.has(transport.toUpperCase());
}

/** Well-known service ports used for port-based classification. */
const TCP_PORTS: Record<number, string> = {
  20: 'FTP-DATA',
  21: 'FTP',
  22: 'SSH',
  23: 'TELNET',
  25: 'SMTP',
  53: 'DNS',
  80: 'HTTP',
  110: 'POP3',
  139: 'NETBIOS',
  143: 'IMAP',
  443: 'HTTPS',
  445: 'SMB',
  465: 'SMTPS',
  587: 'SMTP',
  853: 'DNS-over-TLS',
  993: 'IMAPS',
  995: 'POP3S',
  1194: 'OpenVPN',
  1433: 'MSSQL',
  1935: 'RTMP',
  3306: 'MySQL',
  3389: 'RDP',
  5432: 'PostgreSQL',
  5900: 'VNC',
  6379: 'Redis',
  8080: 'HTTP',
  8443: 'HTTPS',
};

const UDP_PORTS: Record<number, string> = {
  53: 'DNS',
  67: 'DHCP',
  68: 'DHCP',
  69: 'TFTP',
  123: 'NTP',
  137: 'NETBIOS',
  138: 'NETBIOS',
  161: 'SNMP',
  162: 'SNMP',
  443: 'QUIC',
  500: 'IPsec',
  514: 'Syslog',
  1194: 'OpenVPN',
  1900: 'SSDP',
  3478: 'STUN',
  4500: 'IPsec',
  5060: 'SIP',
  5353: 'mDNS',
  5355: 'LLMNR',
  51820: 'WireGuard',
};

export function serviceForPort(transport: string, port: number | null): string | null {
  if (port === null) return null;
  const t = transport.toUpperCase();
  if (t === 'TCP') return TCP_PORTS[port] ?? null;
  if (t === 'UDP') return UDP_PORTS[port] ?? null;
  return null;
}

/**
 * Port-based classification. The destination port is preferred, then the source port
 * (responses flow from the service port back to the client).
 */
export function classifyByPorts(
  transport: string,
  srcPort: number | null,
  dstPort: number | null,
): { protocol: string; classification: Classification } {
  const t = transport.toUpperCase();
  const byDst = serviceForPort(t, dstPort);
  const bySrc = serviceForPort(t, srcPort);
  let label: string | null = null;
  if (byDst && bySrc) label = (dstPort ?? 0) <= (srcPort ?? 0) ? byDst : bySrc;
  else label = byDst ?? bySrc;
  if (label) return { protocol: label, classification: 'port-based' };
  return { protocol: normalizeTransportName(t), classification: 'verified' };
}

export function normalizeTransportName(t: string): string {
  const u = t.toUpperCase();
  if (u === 'ICMPV6') return 'ICMPv6';
  return u;
}

/** Labels Wireshark uses for generic transport packets (no application dissector). */
const GENERIC_WS = new Set(['TCP', 'UDP']);

/** Maps a Wireshark "Protocol" column value onto a transport protocol. */
const WS_TRANSPORT: Record<string, string> = {
  HTTP: 'TCP',
  'HTTP/JSON': 'TCP',
  'HTTP/XML': 'TCP',
  HTTP2: 'TCP',
  TLS: 'TCP',
  TLSV1: 'TCP',
  'TLSV1.1': 'TCP',
  'TLSV1.2': 'TCP',
  'TLSV1.3': 'TCP',
  SSL: 'TCP',
  SSLV3: 'TCP',
  SSH: 'TCP',
  SSHV2: 'TCP',
  FTP: 'TCP',
  'FTP-DATA': 'TCP',
  SMTP: 'TCP',
  IMAP: 'TCP',
  POP: 'TCP',
  SMB: 'TCP',
  SMB2: 'TCP',
  RDP: 'TCP',
  TCP: 'TCP',
  MYSQL: 'TCP',
  PGSQL: 'TCP',
  DNS: 'UDP',
  MDNS: 'UDP',
  LLMNR: 'UDP',
  NBNS: 'UDP',
  DHCP: 'UDP',
  DHCPV6: 'UDP',
  NTP: 'UDP',
  QUIC: 'UDP',
  SSDP: 'UDP',
  SNMP: 'UDP',
  STUN: 'UDP',
  RTP: 'UDP',
  RTCP: 'UDP',
  SIP: 'UDP',
  UDP: 'UDP',
  WIREGUARD: 'UDP',
  ARP: 'ARP',
  ICMP: 'ICMP',
  ICMPV6: 'ICMPv6',
  IGMPV2: 'IGMP',
  IGMPV3: 'IGMP',
  IGMP: 'IGMP',
  GRE: 'GRE',
  ESP: 'ESP',
  LLDP: 'LLDP',
  STP: 'STP',
  CDP: 'CDP',
};

const WS_LABEL: Record<string, string> = {
  'HTTP/JSON': 'HTTP',
  'HTTP/XML': 'HTTP',
  HTTP2: 'HTTP',
  SSHV2: 'SSH',
  SMB2: 'SMB',
  MDNS: 'mDNS',
  DHCPV6: 'DHCP',
  ICMPV6: 'ICMPv6',
  IGMPV2: 'IGMP',
  IGMPV3: 'IGMP',
  PGSQL: 'PostgreSQL',
  MYSQL: 'MySQL',
  NBNS: 'NETBIOS',
  WIREGUARD: 'WireGuard',
  POP: 'POP3',
};

export interface WiresharkLabel {
  transport: string;
  label: string;
  classification: Classification;
  generic: boolean;
}

/**
 * Converts a Wireshark dissector label (e.g. "TLSv1.3", "DNS", "TCP") into
 * a transport protocol and a display label. Dissector output is treated as verified;
 * generic TCP/UDP packets fall back to port-based classification.
 */
export function interpretWiresharkProtocol(
  raw: string,
  srcPort: number | null,
  dstPort: number | null,
): WiresharkLabel {
  const u = raw.trim().toUpperCase();
  const isTls = u === 'TLS' || u.startsWith('TLSV') || u.startsWith('SSL');
  const transport = WS_TRANSPORT[u] ?? (isTls ? 'TCP' : 'OTHER');

  if (GENERIC_WS.has(u)) {
    const c = classifyByPorts(u, srcPort, dstPort);
    return { transport: u, label: c.protocol, classification: c.classification, generic: true };
  }
  if (isTls) {
    const onHttpsPort = srcPort === 443 || dstPort === 443 || srcPort === 8443 || dstPort === 8443;
    return { transport: 'TCP', label: onHttpsPort ? 'HTTPS' : 'TLS', classification: 'verified', generic: false };
  }
  const label = WS_LABEL[u] ?? (u.length ? raw.trim().toUpperCase() : 'OTHER');
  return { transport, label, classification: 'verified', generic: false };
}

/** Normalizes a NetFlow/IPFIX protocol field: accepts numbers ("6") or names ("tcp"). */
export function normalizeNetflowProtocol(raw: string): string | null {
  const t = raw.trim();
  if (!t) return null;
  if (/^\d+$/.test(t)) {
    const n = Number(t);
    return IP_PROTOCOL_NUMBERS[n] ?? `IP-${n}`;
  }
  const u = t.toUpperCase();
  if (u === 'ICMPV6' || u === 'IPV6-ICMP') return 'ICMPv6';
  return u;
}

/** Application labels that imply a transport when a NetFlow export uses them in the protocol column. */
export function transportForAppLabel(label: string): string | null {
  const u = label.toUpperCase();
  return WS_TRANSPORT[u] ?? (u === 'HTTPS' ? 'TCP' : null);
}
