import type { ColumnMapping, Dataset, Flow } from './types';
import { normalizeNetflowRows, type RawRow } from './normalize';

/**
 * Deterministic PRNG (Mulberry32) so the synthetic university dataset is reproducible
 * across reloads and tests.
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const SAMPLE_HOST_LABELS: Record<string, string> = {
  '192.168.1.1': 'Campus DNS Resolver',
  '192.168.1.10': 'CS Lab Web Server',
  '192.168.1.14': 'Lecture Capture NAS',
  '192.168.1.24': 'Student Laptop (Dorm 3B)',
  '192.168.1.31': 'Student Laptop (Library)',
  '192.168.1.42': 'Research Workstation 01',
  '192.168.1.58': 'Student Phone (WiFi-A)',
  '192.168.1.63': 'Student Phone (WiFi-B)',
  '192.168.1.77': 'Grad Student Laptop',
  '192.168.1.89': 'Lab Printer / IoT',
  '192.168.1.105': 'Student Laptop (Lab 4)',
  '192.168.1.118': 'Teaching Assistant MacBook',
  '10.4.12.88': 'Campus Mirror Server',
  '172.16.8.14': 'Department Git & Backup',
  '142.250.190.46': 'Video Streaming CDN A',
  '151.101.65.140': 'Web Content CDN B',
  '104.18.22.46': 'Academic Portal Cloud',
  '1.1.1.1': 'Upstream DNS 1.1.1.1',
  '8.8.8.8': 'Upstream DNS 8.8.8.8',
  '198.51.100.72': 'External Dataset Mirror',
};

const STUDENTS = [
  '192.168.1.24',
  '192.168.1.31',
  '192.168.1.42',
  '192.168.1.58',
  '192.168.1.63',
  '192.168.1.77',
  '192.168.1.89',
  '192.168.1.105',
  '192.168.1.118',
];

const CAMPUS_SERVERS = ['192.168.1.10', '192.168.1.14', '10.4.12.88', '172.16.8.14'];
const EXTERNAL_WEB = ['142.250.190.46', '151.101.65.140', '104.18.22.46', '198.51.100.72'];
const DNS_SERVERS = ['192.168.1.1', '1.1.1.1', '8.8.8.8'];

const SAMPLE_HEADERS = [
  'src_ip',
  'dst_ip',
  'src_port',
  'dst_port',
  'protocol',
  'bytes',
  'packets',
  'start_time',
  'end_time',
  'duration',
];

const SAMPLE_MAPPING: ColumnMapping = {
  format: 'netflow',
  fields: {
    srcIp: 'src_ip',
    dstIp: 'dst_ip',
    srcPort: 'src_port',
    dstPort: 'dst_port',
    protocol: 'protocol',
    bytes: 'bytes',
    packets: 'packets',
    startTime: 'start_time',
    endTime: 'end_time',
    duration: 'duration',
  },
};

/**
 * Generates a realistic synthetic university network dataset (520 directional flows)
 * covering student laptops, phones, campus DNS/web servers, browsing, video streaming,
 * SSH/Git traffic, ICMP diagnostics, and two scheduled file-transfer spikes.
 *
 * The rows are fed through `normalizeNetflowRows` so they follow the exact same
 * ingestion and analytics pipeline as user-uploaded CSVs.
 */
export function buildSampleUniversityDataset(): Dataset {
  const rand = mulberry32(20261218);
  const pick = <T,>(arr: T[]): T => arr[Math.floor(rand() * arr.length)];
  const randInt = (min: number, max: number) => Math.floor(min + rand() * (max - min + 1));

  // Two-hour capture window: 2026-12-18 14:00:00 UTC to 16:00:00 UTC
  const windowStart = Date.UTC(2026, 11, 18, 14, 0, 0);
  const windowSpanMs = 2 * 60 * 60 * 1000;

  const rawRows: RawRow[] = [];

  const pushRow = (
    srcIp: string,
    dstIp: string,
    srcPort: number | null,
    dstPort: number | null,
    protocol: string,
    bytes: number,
    packets: number,
    startMs: number,
    durationS: number,
  ) => {
    const endMs = Math.round(startMs + durationS * 1000);
    rawRows.push({
      src_ip: srcIp,
      dst_ip: dstIp,
      src_port: srcPort === null ? '' : String(srcPort),
      dst_port: dstPort === null ? '' : String(dstPort),
      protocol,
      bytes: String(Math.round(bytes)),
      packets: String(Math.max(1, Math.round(packets))),
      start_time: new Date(startMs).toISOString(),
      end_time: new Date(endMs).toISOString(),
      duration: durationS.toFixed(3),
    });
  };

  // 1. Everyday web browsing (HTTPS TCP/443 & HTTP TCP/80): 180 flows
  for (let i = 0; i < 180; i++) {
    const client = pick(STUDENTS);
    const server = rand() < 0.7 ? pick(EXTERNAL_WEB) : '192.168.1.10';
    const isHttps = rand() < 0.88;
    const dstPort = isHttps ? 443 : 80;
    const srcPort = randInt(49152, 65000);
    const startMs = windowStart + Math.floor(rand() * (windowSpanMs - 60_000));
    const durationS = 0.4 + rand() * 18;
    const downBytes = randInt(120_000, 14_000_000);
    const downPkts = Math.max(10, Math.round(downBytes / randInt(950, 1420)));
    pushRow(server, client, dstPort, srcPort, 'TCP', downBytes, downPkts, startMs, durationS);
    // Request direction
    if (i % 2 === 0) {
      const upBytes = randInt(8_000, 320_000);
      pushRow(client, server, srcPort, dstPort, 'TCP', upBytes, Math.max(4, Math.round(upBytes / 480)), startMs, durationS);
    }
  }

  // 2. Video streaming / QUIC (UDP/443) spikes: 95 flows
  for (let i = 0; i < 95; i++) {
    const client = pick(['192.168.1.24', '192.168.1.31', '192.168.1.58', '192.168.1.63', '192.168.1.77', '192.168.1.105']);
    const server = rand() < 0.75 ? '142.250.190.46' : '151.101.65.140';
    const srcPort = randInt(49152, 65000);
    // Concentrate some streams around 14:40-15:00 and 15:10-15:30
    const cluster = rand() < 0.45 ? windowStart + 40 * 60_000 + Math.floor(rand() * 25 * 60_000) : windowStart + Math.floor(rand() * (windowSpanMs - 90_000));
    const durationS = 8 + rand() * 55;
    const bytes = randInt(6_000_000, 68_000_000);
    const pkts = Math.round(bytes / randInt(1220, 1380));
    pushRow(server, client, 443, srcPort, 'UDP', bytes, pkts, cluster, durationS);
  }

  // 3. DNS queries and responses (UDP/53): 90 flows
  for (let i = 0; i < 90; i++) {
    const client = pick(STUDENTS);
    const resolver = rand() < 0.8 ? '192.168.1.1' : pick(DNS_SERVERS);
    const srcPort = randInt(40000, 65000);
    const startMs = windowStart + Math.floor(rand() * (windowSpanMs - 5_000));
    const durationS = 0.015 + rand() * 0.18;
    const bytes = randInt(640, 14_000);
    const pkts = randInt(4, 48);
    if (i % 2 === 0) {
      pushRow(client, resolver, srcPort, 53, 'UDP', bytes, pkts, startMs, durationS);
    } else {
      pushRow(resolver, client, 53, srcPort, 'UDP', bytes * 2.1, pkts, startMs, durationS);
    }
  }

  // 4. Campus SSH, PostgreSQL, SMB, and Git transfers (TCP): 55 flows
  for (let i = 0; i < 55; i++) {
    const client = pick(['192.168.1.42', '192.168.1.77', '192.168.1.118', '192.168.1.24']);
    const server = pick(CAMPUS_SERVERS);
    const dstPort = pick([22, 445, 5432, 443]);
    const srcPort = randInt(49152, 65000);
    const startMs = windowStart + Math.floor(rand() * (windowSpanMs - 60_000));
    const durationS = 2 + rand() * 40;
    const bytes = randInt(450_000, 28_000_000);
    const pkts = Math.round(bytes / randInt(900, 1440));
    pushRow(client, server, srcPort, dstPort, 'TCP', bytes, pkts, startMs, durationS);
  }

  // 5. Two scheduled large file-transfer spikes (ISO mirror + lecture NAS backup): 24 flows
  const spike1 = windowStart + 42 * 60_000; // 14:42 UTC
  const spike2 = windowStart + 78 * 60_000; // 15:18 UTC
  for (let i = 0; i < 12; i++) {
    const t1 = spike1 + i * 22_000;
    const bytes1 = randInt(75_000_000, 165_000_000);
    pushRow('10.4.12.88', pick(['192.168.1.24', '192.168.1.42']), 443, randInt(50000, 62000), 'TCP', bytes1, Math.round(bytes1 / 1440), t1, 18 + rand() * 14);

    const t2 = spike2 + i * 25_000;
    const bytes2 = randInt(55_000_000, 130_000_000);
    pushRow('192.168.1.14', '172.16.8.14', randInt(50000, 62000), 445, 'TCP', bytes2, Math.round(bytes2 / 1450), t2, 20 + rand() * 16);
  }

  // 6. ICMP ping / diagnostics (portless) + NTP (UDP/123): 36 flows
  for (let i = 0; i < 24; i++) {
    const src = pick(STUDENTS);
    const dst = pick(['192.168.1.1', '10.4.12.88', '172.16.8.14', '8.8.8.8']);
    const startMs = windowStart + Math.floor(rand() * (windowSpanMs - 10_000));
    const pkts = randInt(4, 24);
    pushRow(src, dst, null, null, 'ICMP', pkts * 84, pkts, startMs, 0.02 + rand() * 2.5);
  }
  for (let i = 0; i < 12; i++) {
    const src = pick(CAMPUS_SERVERS);
    const startMs = windowStart + Math.floor(rand() * (windowSpanMs - 5_000));
    pushRow(src, '192.168.1.1', 123, 123, 'UDP', randInt(192, 960), randInt(2, 10), startMs, 0.05 + rand() * 0.4);
  }

  // Run through the exact same normalization pipeline used for uploaded CSVs
  const norm = normalizeNetflowRows(rawRows, SAMPLE_MAPPING);
  const flows: Flow[] = norm.flows;

  return {
    id: 'sample-university-2026',
    name: 'campus_backbone_sample_2026.csv (Synthetic)',
    format: 'netflow',
    synthetic: true,
    rowCount: norm.rowCount,
    rejectedCount: norm.rejectedCount,
    rejectReasons: norm.rejectReasons,
    rejectedSamples: norm.rejectedSamples,
    packetRows: norm.packetRows,
    flows,
    timeRange: norm.timeRange,
    byteDefinition: 'L3 IP payload + header (Synthetic sample)',
    mapping: SAMPLE_MAPPING,
    headers: SAMPLE_HEADERS,
    importedAt: Date.UTC(2026, 11, 18, 16, 0, 0),
  };
}
