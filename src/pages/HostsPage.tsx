import { useMemo, useState } from 'react';
import { ArrowUpDown, Search, X, Pencil, Check, Filter } from 'lucide-react';
import { useNetflowStore, useFilteredFlows } from '../store/useNetflowStore';
import { computeHosts, type HostSummary } from '../engine/analytics';
import {
  CHART_BG_CLASSES,
  formatBytes,
  formatInt,
  formatPercent,
  formatTimeUtc,
} from '../engine/format';
import { EmptyState } from '../components/EmptyState';

type SortField = 'ip' | 'sentBytes' | 'recvBytes' | 'totalBytes' | 'flows' | 'topProtocol' | 'firstSeen' | 'lastSeen';

export function HostsPage() {
  const filteredFlows = useFilteredFlows();
  const filters = useNetflowStore((s) => s.filters);
  const setFilter = useNetflowStore((s) => s.setFilter);
  const hostLabels = useNetflowStore((s) => s.hostLabels);
  const setHostLabel = useNetflowStore((s) => s.setHostLabel);

  const [query, setQuery] = useState('');
  const [hostScope, setHostScope] = useState<'all' | 'internal' | 'external'>('all');
  const [sortField, setSortField] = useState<SortField>('totalBytes');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [selectedIp, setSelectedIp] = useState<string | null>(null);
  const [editingIp, setEditingIp] = useState<string | null>(null);
  const [draftLabel, setDraftLabel] = useState('');

  const hosts = useMemo(() => computeHosts(filteredFlows, filters.subnet), [filteredFlows, filters.subnet]);

  const visibleHosts = useMemo(() => {
    const q = query.trim().toLowerCase();
    const scoped =
      hostScope === 'all'
        ? hosts
        : hosts.filter((h) => (hostScope === 'internal' ? h.internal : !h.internal));
    const list = q
      ? scoped.filter((h) => {
          const label = (hostLabels[h.ip] ?? '').toLowerCase();
          return h.ip.toLowerCase().includes(q) || label.includes(q) || h.topProtocol.toLowerCase().includes(q);
        })
      : scoped;

    return list.slice().sort((a, b) => {
      const dir = sortDir === 'asc' ? 1 : -1;
      if (sortField === 'ip' || sortField === 'topProtocol') {
        return a[sortField].localeCompare(b[sortField]) * dir;
      }
      return (a[sortField] - b[sortField]) * dir;
    });
  }, [hosts, hostScope, query, hostLabels, sortField, sortDir]);

  const selectedHost: HostSummary | null = useMemo(
    () => (selectedIp ? hosts.find((h) => h.ip === selectedIp) ?? null : null),
    [hosts, selectedIp],
  );

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir(field === 'ip' || field === 'topProtocol' ? 'asc' : 'desc');
    }
  };

  const startEdit = (ip: string) => {
    setEditingIp(ip);
    setDraftLabel(hostLabels[ip] ?? '');
  };

  const commitEdit = (ip: string) => {
    setHostLabel(ip, draftLabel);
    setEditingIp(null);
  };

  return (
    <main className="flex-1 flex min-h-0">
      <div className="flex-1 min-w-0 p-page-margin flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-gutter-md">
          <div>
            <h1 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface">
              Hosts
            </h1>
            <p className="font-body text-body-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
              Click any host row to inspect protocol split and top peers. Edit friendly names inline.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <div
              className="inline-flex items-center rounded border border-light-border dark:border-dark-border bg-light-surface-secondary dark:bg-dark-surface-secondary p-0.5"
              role="group"
              aria-label="Filter hosts by scope"
            >
              {(['all', 'internal', 'external'] as const).map((sc) => (
                <button
                  key={sc}
                  type="button"
                  onClick={() => setHostScope(sc)}
                  className={`px-gutter-sm py-1 rounded-sm font-label text-label-sm capitalize cursor-pointer transition-colors ${
                    hostScope === sc
                      ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                      : 'text-light-on-surface dark:text-dark-on-surface'
                  }`}
                >
                  {sc}
                </button>
              ))}
            </div>
            <div className="relative w-64">
              <Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-light-on-surface-muted dark:text-dark-on-surface-muted" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search IP, label, protocol..."
                className="w-full pl-8 pr-gutter-sm py-gutter-xs rounded border border-light-border dark:border-dark-border bg-light-surface dark:bg-dark-surface font-body text-body-md focus:outline-none focus:border-light-primary dark:focus:border-dark-primary"
              />
            </div>
          </div>
        </div>

        {filteredFlows.length === 0 ? (
          <EmptyState />
        ) : (
          <div className="w-full overflow-x-auto border border-light-border dark:border-dark-border rounded-md bg-light-surface dark:bg-dark-surface">
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-surface-secondary dark:bg-dark-surface-secondary border-b border-light-border dark:border-dark-border">
                <tr>
                  <th className="px-gutter-md py-gutter-sm font-label text-label-md">
                    <button type="button" onClick={() => toggleSort('ip')} className="inline-flex items-center gap-1 cursor-pointer">
                      <span>IP Address</span>
                      <ArrowUpDown className="w-3 h-3 opacity-60" />
                    </button>
                  </th>
                  <th className="px-gutter-md py-gutter-sm font-label text-label-md">Friendly Name</th>
                  <th className="px-gutter-md py-gutter-sm font-label text-label-md text-right">
                    <button type="button" onClick={() => toggleSort('sentBytes')} className="inline-flex items-center gap-1 cursor-pointer">
                      <span>Sent</span>
                      <ArrowUpDown className="w-3 h-3 opacity-60" />
                    </button>
                  </th>
                  <th className="px-gutter-md py-gutter-sm font-label text-label-md text-right">
                    <button type="button" onClick={() => toggleSort('recvBytes')} className="inline-flex items-center gap-1 cursor-pointer">
                      <span>Received</span>
                      <ArrowUpDown className="w-3 h-3 opacity-60" />
                    </button>
                  </th>
                  <th className="px-gutter-md py-gutter-sm font-label text-label-md text-right">
                    <button type="button" onClick={() => toggleSort('totalBytes')} className="inline-flex items-center gap-1 cursor-pointer">
                      <span>Total</span>
                      <ArrowUpDown className="w-3 h-3 opacity-60" />
                    </button>
                  </th>
                  <th className="px-gutter-md py-gutter-sm font-label text-label-md text-right">
                    <button type="button" onClick={() => toggleSort('flows')} className="inline-flex items-center gap-1 cursor-pointer">
                      <span>Flows</span>
                      <ArrowUpDown className="w-3 h-3 opacity-60" />
                    </button>
                  </th>
                  <th className="px-gutter-md py-gutter-sm font-label text-label-md">
                    <button type="button" onClick={() => toggleSort('topProtocol')} className="inline-flex items-center gap-1 cursor-pointer">
                      <span>Top Protocol</span>
                      <ArrowUpDown className="w-3 h-3 opacity-60" />
                    </button>
                  </th>
                  <th className="px-gutter-md py-gutter-sm font-label text-label-md text-right">First / Last Seen (UTC)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-border dark:divide-dark-border">
                {visibleHosts.map((host) => {
                  const isSelected = selectedIp === host.ip;
                  const isEditing = editingIp === host.ip;
                  return (
                    <tr
                      key={host.ip}
                      onClick={() => setSelectedIp(host.ip)}
                      className={`cursor-pointer transition-colors duration-state-change ${
                        isSelected
                          ? 'bg-light-surface-secondary dark:bg-dark-surface-secondary'
                          : 'hover:bg-light-surface-secondary/50 dark:hover:bg-dark-surface-secondary/50'
                      }`}
                    >
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-md tabular-nums">
                        <div className="flex items-center gap-gutter-xs">
                          <span>{host.ip}</span>
                          <span className="px-1.5 py-0.5 rounded border border-light-border dark:border-dark-border font-mono text-[10px] text-light-on-surface-muted dark:text-dark-on-surface-muted">
                            {host.internal ? 'INT' : 'EXT'}
                          </span>
                        </div>
                      </td>
                      <td
                        className="px-gutter-md py-gutter-sm font-body text-body-md"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {isEditing ? (
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              value={draftLabel}
                              onChange={(e) => setDraftLabel(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') commitEdit(host.ip);
                                if (e.key === 'Escape') setEditingIp(null);
                              }}
                              autoFocus
                              className="w-44 px-2 py-0.5 rounded border border-light-primary dark:border-dark-primary bg-light-surface dark:bg-dark-surface font-body text-body-sm focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => commitEdit(host.ip)}
                              aria-label="Save friendly name"
                              className="p-1 rounded hover:bg-light-surface-secondary dark:hover:bg-dark-surface-secondary cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => startEdit(host.ip)}
                            className="group inline-flex items-center gap-1.5 text-left cursor-pointer"
                          >
                            <span
                              className={
                                hostLabels[host.ip]
                                  ? 'text-light-on-surface dark:text-dark-on-surface'
                                  : 'text-light-on-surface-muted dark:text-dark-on-surface-muted italic'
                              }
                            >
                              {hostLabels[host.ip] || 'Add label'}
                            </span>
                            <Pencil className="w-3 h-3 opacity-0 group-hover:opacity-60 transition-opacity" />
                          </button>
                        )}
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-md text-right tabular-nums">
                        {formatBytes(host.sentBytes)}
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-md text-right tabular-nums">
                        {formatBytes(host.recvBytes)}
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-md font-semibold text-right tabular-nums">
                        {formatBytes(host.totalBytes)}
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-md text-right tabular-nums">
                        {formatInt(host.flows)}
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm">{host.topProtocol}</td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface-muted dark:text-dark-on-surface-muted text-right tabular-nums">
                        {formatTimeUtc(host.firstSeen)} / {formatTimeUtc(host.lastSeen)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Host Detail Drawer */}
      {selectedHost && (
        <aside
          aria-label="Host detail drawer"
          className="w-[340px] shrink-0 bg-light-surface dark:bg-dark-surface border-l border-light-border dark:border-dark-border p-gutter-md flex flex-col gap-gutter-md overflow-y-auto"
        >
          <div className="pb-gutter-sm border-b border-light-border dark:border-dark-border flex items-start justify-between gap-2">
            <div>
              <span className="font-label text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                Host inspector ({selectedHost.internal ? 'Internal' : 'External'})
              </span>
              <h2 className="font-mono text-headline-lg tabular-nums">{selectedHost.ip}</h2>
            </div>
            <button
              type="button"
              onClick={() => setSelectedIp(null)}
              aria-label="Close host drawer"
              className="p-1 rounded border border-light-border dark:border-dark-border hover:bg-light-surface-secondary dark:hover:bg-dark-surface-secondary cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md">Friendly label</span>
            <input
              type="text"
              value={hostLabels[selectedHost.ip] ?? ''}
              onChange={(e) => setHostLabel(selectedHost.ip, e.target.value)}
              placeholder="Assign a friendly host name..."
              className="w-full px-gutter-sm py-gutter-xs rounded border border-light-border dark:border-dark-border bg-light-surface dark:bg-dark-surface font-body text-body-md focus:outline-none focus:border-light-primary dark:focus:border-dark-primary"
            />
          </label>

          <div className="grid grid-cols-2 gap-gutter-sm">
            <div className="p-gutter-sm rounded border border-light-border dark:border-dark-border bg-light-surface-secondary/50 dark:bg-dark-surface-secondary/50 flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                Sent
              </span>
              <span className="font-mono text-mono-md tabular-nums">{formatBytes(selectedHost.sentBytes)}</span>
            </div>
            <div className="p-gutter-sm rounded border border-light-border dark:border-dark-border bg-light-surface-secondary/50 dark:bg-dark-surface-secondary/50 flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                Received
              </span>
              <span className="font-mono text-mono-md tabular-nums">{formatBytes(selectedHost.recvBytes)}</span>
            </div>
          </div>

          {/* Sent vs Received Balance Bar */}
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between font-mono text-[11px] text-light-on-surface-muted dark:text-dark-on-surface-muted tabular-nums">
              <span>Sent {formatPercent(selectedHost.totalBytes > 0 ? (selectedHost.sentBytes / selectedHost.totalBytes) * 100 : 0)}</span>
              <span>Recv {formatPercent(selectedHost.totalBytes > 0 ? (selectedHost.recvBytes / selectedHost.totalBytes) * 100 : 0)}</span>
            </div>
            <div className="w-full h-2 rounded-sm bg-light-surface-secondary dark:bg-dark-surface-secondary overflow-hidden flex">
              <div
                className="h-full bg-chart-3"
                style={{ width: `${selectedHost.totalBytes > 0 ? (selectedHost.sentBytes / selectedHost.totalBytes) * 100 : 50}%` }}
              />
              <div className="h-full bg-chart-2 flex-1" />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setFilter('ip', filters.ip === selectedHost.ip ? '' : selectedHost.ip)}
            className="w-full inline-flex items-center justify-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded border border-light-border dark:border-dark-border bg-light-surface-secondary dark:bg-dark-surface-secondary hover:border-light-primary dark:hover:border-dark-primary font-label text-label-sm cursor-pointer transition-colors"
          >
            <Filter className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {filters.ip === selectedHost.ip ? 'Clear global IP filter' : 'Filter dashboard by this IP'}
            </span>
          </button>

          {/* Protocol split */}
          <div className="flex flex-col gap-gutter-sm">
            <h3 className="font-headline text-headline-sm">Protocol split</h3>
            <div className="flex flex-col gap-gutter-xs font-mono text-mono-sm tabular-nums">
              {selectedHost.protocols.slice(0, 6).map((p, idx) => (
                <div key={p.protocol} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between">
                    <span>{p.protocol}</span>
                    <span className="text-light-on-surface-muted dark:text-dark-on-surface-muted">
                      {formatPercent(p.share)} ({formatBytes(p.bytes)})
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-sm bg-light-surface-secondary dark:bg-dark-surface-secondary overflow-hidden">
                    <div
                      className={`h-full ${CHART_BG_CLASSES[idx % CHART_BG_CLASSES.length]}`}
                      style={{ width: `${Math.max(2, p.share)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Top peers */}
          <div className="flex flex-col gap-gutter-sm">
            <h3 className="font-headline text-headline-sm">Top peers ({selectedHost.peers.length})</h3>
            <ul className="divide-y divide-light-border dark:divide-dark-border border border-light-border dark:border-dark-border rounded">
              {selectedHost.peers.slice(0, 8).map((peer) => (
                <li
                  key={peer.ip}
                  className="px-gutter-sm py-gutter-xs flex items-center justify-between font-mono text-mono-sm tabular-nums"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedIp(peer.ip)}
                    className="text-left hover:underline cursor-pointer truncate"
                  >
                    {peer.ip}
                  </button>
                  <span className="text-light-on-surface-muted dark:text-dark-on-surface-muted shrink-0">
                    {formatBytes(peer.bytes)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      )}
    </main>
  );
}
