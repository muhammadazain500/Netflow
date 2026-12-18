import { describe, expect, it } from 'vitest';
import {
  avgPacketSize,
  buildTimeBins,
  computeHosts,
  computeKpis,
  computeProtocols,
  filterFlows,
  rateBps,
  rateMbps,
} from './analytics';
import { aggregatePackets } from './aggregator';
import { detectMapping, normalizeNetflowRows, normalizeWiresharkRows } from './normalize';
import { buildSampleUniversityDataset } from './sampleData';
import type { Flow, PacketRecord } from './types';

describe('analytics formulas', () => {
  it('computes rate_bps and mbps accurately', () => {
    // 125,000 bytes in 1 second = 1,000,000 bps = 1 Mbps
    expect(rateBps(125_000, 1)).toBe(1_000_000);
    expect(rateMbps(125_000, 1)).toBe(1);
    expect(rateMbps(12_500_000, 10)).toBe(10);
  });

  it('guards against zero or negative duration and packet count', () => {
    expect(rateBps(1000, 0)).toBeNull();
    expect(rateBps(1000, -5)).toBeNull();
    expect(rateMbps(1000, 0)).toBeNull();
    expect(avgPacketSize(1500, 0)).toBeNull();
    expect(avgPacketSize(1500, -2)).toBeNull();
    expect(avgPacketSize(1500, 3)).toBe(500);
  });

  it('never double-counts global traffic by summing host sent + received', () => {
    const flows: Flow[] = [
      {
        id: 0,
        srcIp: '192.168.1.10',
        dstIp: '192.168.1.20',
        srcPort: 50000,
        dstPort: 443,
        transport: 'TCP',
        protocol: 'HTTPS',
        classification: 'port-based',
        bytes: 1_000_000,
        packets: 1000,
        start: 1_700_000_000_000,
        end: 1_700_000_010_000,
        duration: 10,
      },
      {
        id: 1,
        srcIp: '192.168.1.20',
        dstIp: '192.168.1.10',
        srcPort: 443,
        dstPort: 50000,
        transport: 'TCP',
        protocol: 'HTTPS',
        classification: 'port-based',
        bytes: 2_000_000,
        packets: 2000,
        start: 1_700_000_000_000,
        end: 1_700_000_010_000,
        duration: 10,
      },
    ];

    const kpis = computeKpis(flows);
    const hosts = computeHosts(flows, '192.168.1.0/24');

    // Global traffic is 3,000,000 bytes (sum of flow.bytes)
    expect(kpis.totalBytes).toBe(3_000_000);
    expect(kpis.activeHosts).toBe(2);
    // Each host saw all 3,000,000 bytes (sent + recv), so summing host totals would be 6,000,000
    const sumHostTotals = hosts.reduce((s, h) => s + h.totalBytes, 0);
    expect(sumHostTotals).toBe(6_000_000);
    expect(kpis.totalBytes).toBe(sumHostTotals / 2);
  });

  it('distributes flow bytes across time bins without losing or duplicating bytes', () => {
    const flows: Flow[] = [
      {
        id: 0,
        srcIp: '10.0.0.1',
        dstIp: '10.0.0.2',
        srcPort: 12345,
        dstPort: 80,
        transport: 'TCP',
        protocol: 'HTTP',
        classification: 'port-based',
        bytes: 120_000,
        packets: 120,
        start: 0,
        end: 120_000,
        duration: 120,
      },
    ];
    const bins = buildTimeBins(flows, 60);
    const totalBinnedBytes = bins.reduce((s, b) => s + b.bytes, 0);
    expect(totalBinnedBytes).toBeCloseTo(120_000, 6);
  });
});

describe('five-tuple flow aggregator', () => {
  it('separates directions and applies 15s idle and 120s active timeouts', () => {
    const base = 1_700_000_000_000;
    const packets: PacketRecord[] = [
      // Flow 1: A -> B at t=0s and t=10s (within 15s idle timeout)
      { time: base, src: '192.168.1.2', dst: '10.0.0.5', srcPort: 51000, dstPort: 443, transport: 'TCP', label: 'HTTPS', classification: 'verified', length: 1000 },
      { time: base + 10_000, src: '192.168.1.2', dst: '10.0.0.5', srcPort: 51000, dstPort: 443, transport: 'TCP', label: 'HTTPS', classification: 'verified', length: 2000 },
      // Reverse direction B -> A at t=1s (distinct directional five-tuple)
      { time: base + 1_000, src: '10.0.0.5', dst: '192.168.1.2', srcPort: 443, dstPort: 51000, transport: 'TCP', label: 'HTTPS', classification: 'verified', length: 1500 },
      // Flow 2: A -> B at t=30s (gap = 20s > 15s idle timeout, starts new flow)
      { time: base + 30_000, src: '192.168.1.2', dst: '10.0.0.5', srcPort: 51000, dstPort: 443, transport: 'TCP', label: 'HTTPS', classification: 'verified', length: 500 },
    ];

    const flows = aggregatePackets(packets, { idleTimeoutS: 15, activeTimeoutS: 120 });
    expect(flows).toHaveLength(3);
    expect(flows[0].bytes).toBe(3000);
    expect(flows[0].packets).toBe(2);
    expect(flows[0].duration).toBe(10);
    expect(flows[1].srcIp).toBe('10.0.0.5');
    expect(flows[1].duration).toBe(0);
    expect(flows[2].bytes).toBe(500);
  });

  it('splits long flows on 120s active timeout', () => {
    const base = 1_700_000_000_000;
    const packets: PacketRecord[] = [];
    // One packet every 10s for 140s (15 packets)
    for (let i = 0; i <= 14; i++) {
      packets.push({
        time: base + i * 10_000,
        src: '192.168.1.2',
        dst: '10.0.0.5',
        srcPort: 51000,
        dstPort: 443,
        transport: 'TCP',
        label: 'HTTPS',
        classification: 'verified',
        length: 1000,
      });
    }
    const flows = aggregatePackets(packets, { idleTimeoutS: 15, activeTimeoutS: 120 });
    expect(flows).toHaveLength(2);
    expect(flows[0].duration).toBe(120);
    expect(flows[0].packets).toBe(13);
    expect(flows[1].packets).toBe(2);
  });

  it('handles portless protocols (ICMP, ARP) safely', () => {
    const rows = [
      { 'No.': '1', Time: '0.000', Source: '192.168.1.24', Destination: '8.8.8.8', Protocol: 'ICMP', Length: '98', Info: 'Echo (ping) request' },
      { 'No.': '2', Time: '1.000', Source: '192.168.1.24', Destination: '8.8.8.8', Protocol: 'ICMP', Length: '98', Info: 'Echo (ping) request' },
      { 'No.': '3', Time: '1.500', Source: '192.168.1.24', Destination: 'Broadcast', Protocol: 'ARP', Length: '42', Info: 'Who has 192.168.1.1?' },
    ];
    const detected = detectMapping(Object.keys(rows[0]));
    expect(detected.mapping.format).toBe('wireshark');
    expect(detected.complete).toBe(true);

    const res = normalizeWiresharkRows(rows, detected.mapping);
    expect(res.rejectedCount).toBe(0);
    expect(res.flows).toHaveLength(2);
    expect(res.flows[0].srcPort).toBeNull();
    expect(res.flows[0].dstPort).toBeNull();
    expect(res.flows[0].protocol).toBe('ICMP');
    expect(res.flows[0].packets).toBe(2);
  });
});

describe('normalization and sample dataset', () => {
  it('rejects malformed NetFlow rows and reports rejection reasons', () => {
    const rows = [
      { src_ip: '192.168.1.10', dst_ip: '8.8.8.8', src_port: '51000', dst_port: '53', protocol: 'UDP', bytes: '512', packets: '4', start_time: '2026-12-18T14:00:00Z', end_time: '2026-12-18T14:00:01Z' },
      { src_ip: 'not-an-ip', dst_ip: '8.8.8.8', src_port: '51000', dst_port: '53', protocol: 'UDP', bytes: '512', packets: '4', start_time: '2026-12-18T14:00:00Z', end_time: '2026-12-18T14:00:01Z' },
      { src_ip: '192.168.1.10', dst_ip: '8.8.8.8', src_port: '99999', dst_port: '53', protocol: 'UDP', bytes: '512', packets: '4', start_time: '2026-12-18T14:00:00Z', end_time: '2026-12-18T14:00:01Z' },
    ];
    const detected = detectMapping(Object.keys(rows[0]));
    const res = normalizeNetflowRows(rows, detected.mapping);
    expect(res.flows).toHaveLength(1);
    expect(res.rejectedCount).toBe(2);
    expect(res.rejectReasons['Invalid IP address']).toBe(1);
    expect(res.rejectReasons['Invalid port number']).toBe(1);
  });

  it('generates 400 to 600 flows in the synthetic university sample and supports global filtering', () => {
    const sample = buildSampleUniversityDataset();
    expect(sample.synthetic).toBe(true);
    expect(sample.rejectedCount).toBe(0);
    expect(sample.flows.length).toBeGreaterThanOrEqual(400);
    expect(sample.flows.length).toBeLessThanOrEqual(600);

    const protos = computeProtocols(sample.flows);
    expect(protos.length).toBeGreaterThanOrEqual(5);

    const dnsOnly = filterFlows(sample.flows, {
      protocol: 'DNS',
      ip: '',
      timeRange: 'all',
      subnet: '192.168.0.0/16',
      scope: 'all',
    });
    expect(dnsOnly.length).toBeGreaterThan(0);
    expect(dnsOnly.every((f) => f.protocol === 'DNS')).toBe(true);
  });
});
