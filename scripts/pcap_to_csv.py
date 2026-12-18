#!/usr/bin/env python3
"""
Convert offline .pcap or .pcapng packet captures into NETFLOW-compatible CSV files.

Requirements:
    pip install scapy pandas

Usage:
    python3 scripts/pcap_to_csv.py input.pcap output.csv
    python3 scripts/pcap_to_csv.py input.pcapng output.csv --idle-timeout 15 --active-timeout 120
"""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import pandas as pd
from scapy.all import ARP, ICMP, IP, IPv6, TCP, UDP, rdpcap  # type: ignore


def extract_packet(pkt: Any) -> dict[str, Any] | None:
    ts = float(pkt.time)
    length = int(len(pkt))

    if IP in pkt:
        src_ip = str(pkt[IP].src)
        dst_ip = str(pkt[IP].dst)
        proto_num = int(pkt[IP].proto)
    elif IPv6 in pkt:
        src_ip = str(pkt[IPv6].src)
        dst_ip = str(pkt[IPv6].dst)
        proto_num = int(pkt[IPv6].nh)
    elif ARP in pkt:
        return {
            "time": ts,
            "src_ip": str(pkt[ARP].psrc),
            "dst_ip": str(pkt[ARP].pdst),
            "src_port": None,
            "dst_port": None,
            "protocol": "ARP",
            "length": length,
        }
    else:
        return None

    src_port: int | None = None
    dst_port: int | None = None
    if TCP in pkt:
        protocol = "TCP"
        src_port = int(pkt[TCP].sport)
        dst_port = int(pkt[TCP].dport)
    elif UDP in pkt:
        protocol = "UDP"
        src_port = int(pkt[UDP].sport)
        dst_port = int(pkt[UDP].dport)
    elif ICMP in pkt or proto_num == 1:
        protocol = "ICMP"
    elif proto_num == 58:
        protocol = "ICMPv6"
    else:
        protocol = f"IP-{proto_num}"

    return {
        "time": ts,
        "src_ip": src_ip,
        "dst_ip": dst_ip,
        "src_port": src_port,
        "dst_port": dst_port,
        "protocol": protocol,
        "length": length,
    }


def aggregate_flows(
    packets: list[dict[str, Any]],
    idle_timeout: float = 15.0,
    active_timeout: float = 120.0,
) -> list[dict[str, Any]]:
    packets.sort(key=lambda p: p["time"])
    open_flows: dict[tuple[Any, ...], dict[str, Any]] = {}
    closed_flows: list[dict[str, Any]] = []

    for p in packets:
        key = (p["src_ip"], p["dst_ip"], p["src_port"], p["dst_port"], p["protocol"])
        flow = open_flows.get(key)
        if flow is not None:
            if (p["time"] - flow["end_ts"] > idle_timeout) or (p["time"] - flow["start_ts"] > active_timeout):
                closed_flows.append(flow)
                flow = None

        if flow is None:
            flow = {
                "src_ip": p["src_ip"],
                "dst_ip": p["dst_ip"],
                "src_port": p["src_port"],
                "dst_port": p["dst_port"],
                "protocol": p["protocol"],
                "bytes": 0,
                "packets": 0,
                "start_ts": p["time"],
                "end_ts": p["time"],
            }
            open_flows[key] = flow

        flow["bytes"] += p["length"]
        flow["packets"] += 1
        flow["end_ts"] = p["time"]

    closed_flows.extend(open_flows.values())
    closed_flows.sort(key=lambda f: f["start_ts"])

    records: list[dict[str, Any]] = []
    for f in closed_flows:
        duration = max(0.0, f["end_ts"] - f["start_ts"])
        records.append(
            {
                "src_ip": f["src_ip"],
                "dst_ip": f["dst_ip"],
                "src_port": "" if f["src_port"] is None else f["src_port"],
                "dst_port": "" if f["dst_port"] is None else f["dst_port"],
                "protocol": f["protocol"],
                "bytes": f["bytes"],
                "packets": f["packets"],
                "start_time": datetime.fromtimestamp(f["start_ts"], tz=timezone.utc).isoformat(),
                "end_time": datetime.fromtimestamp(f["end_ts"], tz=timezone.utc).isoformat(),
                "duration": round(duration, 6),
            }
        )
    return records


def main() -> None:
    parser = argparse.ArgumentParser(description="Convert .pcap/.pcapng files into NETFLOW-compatible CSV.")
    parser.add_argument("input_pcap", type=Path, help="Path to input .pcap or .pcapng file")
    parser.add_argument("output_csv", type=Path, help="Path to output CSV file")
    parser.add_argument("--idle-timeout", type=float, default=15.0, help="Flow idle timeout in seconds (default: 15)")
    parser.add_argument("--active-timeout", type=float, default=120.0, help="Flow active timeout in seconds (default: 120)")
    args = parser.parse_args()

    raw_packets = rdpcap(str(args.input_pcap))
    extracted = [p for pkt in raw_packets if (p := extract_packet(pkt)) is not None]
    flows = aggregate_flows(extracted, idle_timeout=args.idle_timeout, active_timeout=args.active_timeout)

    df = pd.DataFrame(flows)
    df.to_csv(args.output_csv, index=False)
    print(f"Converted {len(extracted)} packets into {len(flows)} directional flows -> {args.output_csv}")


if __name__ == "__main__":
    main()
