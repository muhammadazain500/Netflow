import { useMemo, useState, useRef, useEffect } from 'react';
import { NavLink, Outlet, Link } from 'react-router';
import {
  LayoutDashboard,
  Server,
  Layers,
  Search,
  Share2,
  Database,
  FileText,
  Upload,
  Contrast,
  RotateCcw,
  ChevronDown,
} from 'lucide-react';
import { LogoMark } from './LogoMark';
import { useNetflowStore, selectActiveDataset, DEFAULT_FILTERS } from '../store/useNetflowStore';
import type { ScopeKey, TimeRangeKey } from '../engine/types';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/hosts', label: 'Hosts', icon: Server, end: false },
  { to: '/protocols', label: 'Protocols', icon: Layers, end: false },
  { to: '/explorer', label: 'Traffic Explorer', icon: Search, end: false },
  { to: '/map', label: 'Communication Map', icon: Share2, end: false },
  { to: '/sources', label: 'Data Sources', icon: Database, end: false },
  { to: '/reports', label: 'Reports', icon: FileText, end: false },
];

const TIME_RANGES: { value: TimeRangeKey; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: '5m', label: '5m' },
  { value: '15m', label: '15m' },
  { value: '30m', label: '30m' },
  { value: '1h', label: '1h' },
  { value: '6h', label: '6h' },
  { value: '24h', label: '24h' },
];

const SCOPES: { value: ScopeKey; label: string }[] = [
  { value: 'all', label: 'All traffic' },
  { value: 'internal', label: 'Internal only' },
  { value: 'external', label: 'External only' },
  { value: 'outbound', label: 'Outbound (Int -> Ext)' },
  { value: 'inbound', label: 'Inbound (Ext -> Int)' },
];

type OpenPopover = 'protocol' | 'ip' | 'timeRange' | 'subnet' | null;

export function AppShell() {
  const datasets = useNetflowStore((s) => s.datasets);
  const activeDatasetId = useNetflowStore((s) => s.activeDatasetId);
  const setActiveDataset = useNetflowStore((s) => s.setActiveDataset);
  const filters = useNetflowStore((s) => s.filters);
  const setFilter = useNetflowStore((s) => s.setFilter);
  const resetFilters = useNetflowStore((s) => s.resetFilters);
  const theme = useNetflowStore((s) => s.theme);
  const toggleTheme = useNetflowStore((s) => s.toggleTheme);

  const activeDataset = useNetflowStore(selectActiveDataset);
  const [openPopover, setOpenPopover] = useState<OpenPopover>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setOpenPopover(null);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const protocolOptions = useMemo(() => {
    const set = new Set<string>();
    if (activeDataset) {
      for (const f of activeDataset.flows) {
        set.add(f.protocol);
      }
    }
    return ['All', ...Array.from(set).sort()];
  }, [activeDataset]);

  const hasActiveFilters =
    filters.protocol !== DEFAULT_FILTERS.protocol ||
    filters.ip !== DEFAULT_FILTERS.ip ||
    filters.timeRange !== DEFAULT_FILTERS.timeRange ||
    filters.scope !== DEFAULT_FILTERS.scope ||
    filters.subnet !== DEFAULT_FILTERS.subnet;

  const subnetSummary =
    filters.scope === 'all'
      ? filters.subnet.split(',')[0]?.trim() || 'RFC1918'
      : `${filters.scope}`;

  return (
    <div className="min-h-screen flex bg-light-background dark:bg-dark-background text-light-on-surface dark:text-dark-on-surface">
      {/* Fixed Slim Left Sidebar (220px) */}
      <aside className="w-[220px] shrink-0 min-h-screen sticky top-0 h-screen bg-light-surface-secondary dark:bg-dark-surface-secondary border-r border-light-border dark:border-dark-border flex flex-col justify-between">
        <div className="flex flex-col">
          {/* Brand Mark (52px) */}
          <div className="h-[52px] px-gutter-md border-b border-light-border dark:border-dark-border flex items-center gap-gutter-sm">
            <LogoMark />
            <span className="font-mono text-headline-md tracking-tight text-light-on-surface dark:text-dark-on-surface">
              NETFLOW
            </span>
          </div>

          {/* Primary Navigation */}
          <nav aria-label="Primary" className="p-gutter-sm flex flex-col gap-gutter-xs">
            {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `flex items-center gap-gutter-sm px-gutter-sm py-gutter-sm rounded font-label text-label-lg transition-colors duration-state-change ${
                    isActive
                      ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                      : 'text-light-on-surface dark:text-dark-on-surface hover:bg-light-primary/10 dark:hover:bg-dark-primary/10'
                  }`
                }
              >
                <Icon className="w-[17px] h-[17px] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>
        </div>

        {/* Compact Light/Dark Theme Toggle */}
        <div className="p-gutter-sm border-t border-light-border dark:border-dark-border">
          <div className="flex items-center justify-between px-gutter-sm py-gutter-xs">
            <span className="font-label text-label-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
              Theme
            </span>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle Light or Dark theme"
              className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded border border-light-border dark:border-dark-border bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface font-label text-label-sm transition-colors duration-state-change hover:border-light-primary/50 dark:hover:border-dark-primary/50 cursor-pointer"
            >
              <Contrast className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{theme === 'dark' ? 'Dark' : 'Light'}</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Slim Top Utility Bar (52px) */}
        <header className="h-[52px] sticky top-0 z-20 bg-light-surface dark:bg-dark-surface border-b border-light-border dark:border-dark-border px-gutter-lg flex items-center justify-between gap-gutter-md">
          <div className="flex items-center gap-gutter-md min-w-0" ref={popoverRef}>
            {/* Active Dataset Selector */}
            <div className="flex items-center gap-gutter-xs shrink-0">
              <label
                htmlFor="dataset-select"
                className="font-label text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted"
              >
                Dataset:
              </label>
              <select
                id="dataset-select"
                value={activeDatasetId ?? ''}
                onChange={(e) => setActiveDataset(e.target.value)}
                disabled={datasets.length === 0}
                className="max-w-[240px] truncate bg-light-surface-secondary dark:bg-dark-surface-secondary border border-light-border dark:border-dark-border rounded px-gutter-sm py-gutter-xs font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:border-light-primary dark:focus:border-dark-primary"
              >
                {datasets.length === 0 ? (
                  <option value="">No dataset loaded</option>
                ) : (
                  datasets.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))
                )}
              </select>
            </div>

            {/* Global Filter Chips */}
            <div className="flex items-center gap-gutter-xs relative" role="group" aria-label="Global filters">
              {/* Protocol Filter */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenPopover(openPopover === 'protocol' ? null : 'protocol')}
                  className={`inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded border font-label text-label-sm transition-colors duration-state-change cursor-pointer ${
                    filters.protocol !== 'All'
                      ? 'border-light-primary dark:border-dark-primary bg-light-primary/5 dark:bg-dark-primary/10'
                      : 'border-light-border dark:border-dark-border bg-light-surface dark:bg-dark-surface hover:bg-light-surface-secondary dark:hover:bg-dark-surface-secondary'
                  }`}
                >
                  <span className="text-light-on-surface-muted dark:text-dark-on-surface-muted">Protocol:</span>
                  <span className="font-mono text-mono-sm">{filters.protocol}</span>
                  <ChevronDown className="w-3 h-3 opacity-60" />
                </button>
                {openPopover === 'protocol' && (
                  <div className="absolute left-0 top-full mt-1 w-48 max-h-64 overflow-y-auto rounded border border-light-border dark:border-dark-border bg-light-surface dark:bg-dark-surface shadow-sm z-30 p-1">
                    {protocolOptions.map((proto) => (
                      <button
                        key={proto}
                        type="button"
                        onClick={() => {
                          setFilter('protocol', proto);
                          setOpenPopover(null);
                        }}
                        className={`w-full text-left px-2 py-1.5 rounded font-mono text-mono-sm cursor-pointer ${
                          filters.protocol === proto
                            ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                            : 'hover:bg-light-surface-secondary dark:hover:bg-dark-surface-secondary'
                        }`}
                      >
                        {proto}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* IP Filter */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenPopover(openPopover === 'ip' ? null : 'ip')}
                  className={`inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded border font-label text-label-sm transition-colors duration-state-change cursor-pointer ${
                    filters.ip
                      ? 'border-light-primary dark:border-dark-primary bg-light-primary/5 dark:bg-dark-primary/10'
                      : 'border-light-border dark:border-dark-border bg-light-surface dark:bg-dark-surface hover:bg-light-surface-secondary dark:hover:bg-dark-surface-secondary'
                  }`}
                >
                  <span className="text-light-on-surface-muted dark:text-dark-on-surface-muted">IP:</span>
                  <span className="font-mono text-mono-sm max-w-[110px] truncate">{filters.ip || 'Any'}</span>
                </button>
                {openPopover === 'ip' && (
                  <div className="absolute left-0 top-full mt-1 w-64 rounded border border-light-border dark:border-dark-border bg-light-surface dark:bg-dark-surface shadow-sm z-30 p-gutter-sm flex flex-col gap-gutter-xs">
                    <label className="font-label text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                      Filter by IP or CIDR
                    </label>
                    <input
                      type="text"
                      value={filters.ip}
                      onChange={(e) => setFilter('ip', e.target.value)}
                      placeholder="e.g. 192.168.1.24 or 10.4.0.0/16"
                      autoFocus
                      className="w-full px-gutter-sm py-gutter-xs rounded border border-light-border dark:border-dark-border bg-light-surface-secondary dark:bg-dark-surface-secondary font-mono text-mono-sm focus:outline-none focus:border-light-primary dark:focus:border-dark-primary"
                    />
                    <div className="flex justify-between items-center pt-1">
                      <button
                        type="button"
                        onClick={() => setFilter('ip', '')}
                        className="font-label text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted hover:underline cursor-pointer"
                      >
                        Clear
                      </button>
                      <button
                        type="button"
                        onClick={() => setOpenPopover(null)}
                        className="px-2 py-0.5 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm cursor-pointer"
                      >
                        Done
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Time Range Filter */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenPopover(openPopover === 'timeRange' ? null : 'timeRange')}
                  className={`inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded border font-label text-label-sm transition-colors duration-state-change cursor-pointer ${
                    filters.timeRange !== 'all'
                      ? 'border-light-primary dark:border-dark-primary bg-light-primary/5 dark:bg-dark-primary/10'
                      : 'border-light-border dark:border-dark-border bg-light-surface dark:bg-dark-surface hover:bg-light-surface-secondary dark:hover:bg-dark-surface-secondary'
                  }`}
                >
                  <span className="text-light-on-surface-muted dark:text-dark-on-surface-muted">Time Range:</span>
                  <span className="font-mono text-mono-sm">
                    {TIME_RANGES.find((t) => t.value === filters.timeRange)?.label ?? 'All'}
                  </span>
                </button>
                {openPopover === 'timeRange' && (
                  <div className="absolute left-0 top-full mt-1 w-36 rounded border border-light-border dark:border-dark-border bg-light-surface dark:bg-dark-surface shadow-sm z-30 p-1">
                    {TIME_RANGES.map((tr) => (
                      <button
                        key={tr.value}
                        type="button"
                        onClick={() => {
                          setFilter('timeRange', tr.value);
                          setOpenPopover(null);
                        }}
                        className={`w-full text-left px-2 py-1.5 rounded font-mono text-mono-sm cursor-pointer ${
                          filters.timeRange === tr.value
                            ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                            : 'hover:bg-light-surface-secondary dark:hover:bg-dark-surface-secondary'
                        }`}
                      >
                        {tr.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Subnet / Scope Filter */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenPopover(openPopover === 'subnet' ? null : 'subnet')}
                  className={`inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded border font-label text-label-sm transition-colors duration-state-change cursor-pointer ${
                    filters.scope !== 'all' || filters.subnet !== DEFAULT_FILTERS.subnet
                      ? 'border-light-primary dark:border-dark-primary bg-light-primary/5 dark:bg-dark-primary/10'
                      : 'border-light-border dark:border-dark-border bg-light-surface dark:bg-dark-surface hover:bg-light-surface-secondary dark:hover:bg-dark-surface-secondary'
                  }`}
                >
                  <span className="text-light-on-surface-muted dark:text-dark-on-surface-muted">Subnet:</span>
                  <span className="font-mono text-mono-sm max-w-[125px] truncate">{subnetSummary}</span>
                </button>
                {openPopover === 'subnet' && (
                  <div className="absolute left-0 top-full mt-1 w-72 rounded border border-light-border dark:border-dark-border bg-light-surface dark:bg-dark-surface shadow-sm z-30 p-gutter-sm flex flex-col gap-gutter-sm">
                    <div className="flex flex-col gap-gutter-xs">
                      <label className="font-label text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                        Internal Subnet CIDRs (comma separated)
                      </label>
                      <input
                        type="text"
                        value={filters.subnet}
                        onChange={(e) => setFilter('subnet', e.target.value)}
                        className="w-full px-gutter-sm py-gutter-xs rounded border border-light-border dark:border-dark-border bg-light-surface-secondary dark:bg-dark-surface-secondary font-mono text-mono-sm focus:outline-none focus:border-light-primary dark:focus:border-dark-primary"
                      />
                    </div>
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-label text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                        Traffic Scope
                      </span>
                      <div className="flex flex-col gap-1">
                        {SCOPES.map((sc) => (
                          <button
                            key={sc.value}
                            type="button"
                            onClick={() => setFilter('scope', sc.value)}
                            className={`w-full text-left px-2 py-1 rounded font-label text-label-sm cursor-pointer ${
                              filters.scope === sc.value
                                ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                                : 'hover:bg-light-surface-secondary dark:hover:bg-dark-surface-secondary'
                            }`}
                          >
                            {sc.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  title="Reset all global filters"
                  className="inline-flex items-center gap-1 px-gutter-sm py-gutter-xs rounded border border-light-border dark:border-dark-border text-light-on-surface-muted dark:text-dark-on-surface-muted hover:text-light-on-surface dark:hover:text-dark-on-surface font-label text-label-sm cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              )}
            </div>
          </div>

          {/* Primary Action: Upload CSV */}
          <Link
            to="/sources"
            className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg transition-colors duration-state-change hover:opacity-90 shrink-0"
          >
            <Upload className="w-4 h-4" aria-hidden="true" />
            <span>Upload CSV</span>
          </Link>
        </header>

        {/* Active Page Body */}
        <Outlet />
      </div>
    </div>
  );
}
