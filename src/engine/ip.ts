/** IPv4/IPv6 helpers and CIDR matching. */

const IPV4_RE = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const IPV6_RE = /^[0-9a-fA-F:]+(%\w+)?$/;
const MAC_RE = /^([0-9a-fA-F]{2}[:-]){5}[0-9a-fA-F]{2}$/;

export function isIPv4(s: string): boolean {
  return IPV4_RE.test(s);
}

export function isIPv6(s: string): boolean {
  return s.includes(':') && !MAC_RE.test(s) && IPV6_RE.test(s) && s.split(':').length >= 3;
}

export function isIp(s: string): boolean {
  return isIPv4(s) || isIPv6(s);
}

export function ipv4ToInt(s: string): number | null {
  if (!isIPv4(s)) return null;
  const p = s.split('.').map(Number);
  return ((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3];
}

export interface Cidr {
  base: number;
  mask: number;
  text: string;
}

export function parseCidr(text: string): Cidr | null {
  const t = text.trim();
  if (!t) return null;
  const [addr, bitsStr] = t.split('/');
  const base = ipv4ToInt(addr);
  if (base === null) return null;
  const bits = bitsStr === undefined ? 32 : Number(bitsStr);
  if (!Number.isInteger(bits) || bits < 0 || bits > 32) return null;
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return { base: (base & mask) >>> 0, mask, text: t };
}

/** Parses a comma separated list of CIDRs, silently skipping invalid entries. */
export function parseCidrList(text: string): Cidr[] {
  return text
    .split(/[,\s]+/)
    .map(parseCidr)
    .filter((c): c is Cidr => c !== null);
}

export function inCidr(ip: string, cidr: Cidr): boolean {
  const n = ipv4ToInt(ip);
  if (n === null) return false;
  return ((n & cidr.mask) >>> 0) === cidr.base;
}

/**
 * Returns true when the endpoint is inside any of the internal CIDRs.
 * Non-IP endpoints (MAC addresses, "Broadcast") are link-local and count as internal.
 */
export function isInternal(ip: string, cidrs: Cidr[]): boolean {
  if (!isIPv4(ip)) {
    if (isIPv6(ip)) return ip.toLowerCase().startsWith('fe80') || ip.toLowerCase().startsWith('fd') || ip.toLowerCase().startsWith('fc');
    return true;
  }
  for (const c of cidrs) if (inCidr(ip, c)) return true;
  return false;
}

export const RFC1918 = '10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16';
