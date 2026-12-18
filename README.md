# NETFLOW

**Computer Networks Project 16: Network Traffic Summary and Usage Dashboard**

NETFLOW is a client-side network traffic analysis dashboard built with React 19, TypeScript, Vite, Tailwind CSS v4, Apache ECharts, Cytoscape.js, and PapaParse (running inside a Web Worker). It ingests Wireshark CSV exports and NetFlow/IPFIX CSV or JSON exports locally in the browser and computes all KPIs, time-series throughput, host breakdowns, protocol distributions, and observed communication graphs from real flow records.

## Quick Start

```bash
npm install
npm run dev
```

Run tests, type-checking, and production build:

```bash
npm test
npx tsc --noEmit
npm run build
```

## Supported Input Formats

1. **Wireshark CSV Export**:
   - Standard columns: `No.`, `Time`, `Source`, `Destination`, `Protocol`, `Length`, `Info` (plus optional `Source Port` / `Destination Port`).
   - Packet rows are aggregated into directional five-tuple flows `(src_ip, dst_ip, src_port, dst_port, protocol)` with a 15-second idle timeout and a 120-second active timeout.
   - Portless protocols (such as ICMP and ARP) are handled safely with `null` ports.

2. **NetFlow / IPFIX CSV or JSON Export**:
   - Standard columns: `src_ip`, `dst_ip`, `src_port`, `dst_port`, `protocol`, `bytes`, `packets`, `start_time`, `end_time`, `duration` (common aliases such as `ipv4_src_addr`, `in_bytes`, `in_pkts`, `l4_proto`, `flow_duration_ms` are also auto-detected).
   - Non-standard headers open manual column mapping dropdowns on the Data Sources page.

3. **Synthetic University Sample Dataset**:
   - Loaded by default and available via "Load sample dataset" on Data Sources.
   - Generates 500+ directional flows across student laptops, phones, campus DNS/web servers, browsing, video streaming, and file transfer spikes, routed through the exact same normalization and analytics pipeline.

## Offline PCAP Conversion (Optional)

Convert `.pcap` or `.pcapng` captures into NETFLOW-compatible CSV files using the included Python script:

```bash
pip install scapy pandas
python3 scripts/pcap_to_csv.py capture.pcapng capture_flows.csv
```

## Analytics Formulas

All formulas are implemented in `src/engine/analytics.ts`:

- **Bit rate**: `rate_bps = (bytes * 8) / interval_seconds`
- **Megabits per second**: `mbps = rate_bps / 1_000_000`
- **Average packet size**: `avg_packet_size = bytes / packet_count`
- **Zero-duration safety**: flows with `duration <= 0` return `null` (`N/A`) rather than dividing by zero.
- **No double-counting**: global traffic volume sums `flow.bytes` once per directional flow rather than summing host `sent + received` totals.

## Deployment (Vercel)

The repository includes `vercel.json` with SPA fallback rewrites:

```json
{
  "rewrites": [
    { "source": "/(.*)", "destination": "/index.html" }
  ]
}
```

Deploy by connecting the repository in Vercel or running:

```bash
npx vercel --prod
```
