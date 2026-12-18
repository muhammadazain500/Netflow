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
  Menu,
  X,
  Activity,
} from 'lucide-react';
import { LogoMark } from './LogoMark';
import {
  useNetflowStore,
  selectActiveDataset,
  useFilteredFlows,
  DEFAULT_FILTERS,
} from '../store/useNetflowStore';
import { formatInt } from '../engine/format';
import type { ScopeKey, TimeRangeKey } from '../engine/types';

const NAV_SECTIONS = [
  {
    title: 'Telemetry',
    items: [
      { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
      { to: '/hosts', label: 'Hosts', icon: Server, end: false },
      { to: '/protocols', label: 'Protocols', icon: Layers, end: false },
    ],
  },
  {
    title: 'Explore',
    items: [
      { to: '/explorer', label: 'Traffic Explorer', icon: Search, end: false },
      { to: '/map', label: 'Communication Map', icon: Share2, end: false },
    ],
  },
  {
    title: 'Workspace',
    items: [
      { to: '/sources', label: 'Data Sources', icon: Database, end: false },
      { to: '/reports', label: 'Reports', icon: FileText, end: false },
    ],
  },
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
  const filteredFlows = useFilteredFlows();

  const [openPopover, setOpenPopover] = useState<OpenPopover>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setOpenPopover(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenPopover(null);
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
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

  const activeFilterCount = [
    filters.protocol !== DEFAULT_FILTERS.protocol,
    filters.ip !== DEFAULT_FILTERS.ip,
    filters.timeRange !== DEFAULT_FILTERS.timeRange,
    filters.scope !== DEFAULT_FILTERS.scope || filters.subnet !== DEFAULT_FILTERS.subnet,
  ].filter(Boolean).length;

  const subnetSummary =
    filters.scope === 'all'
      ? filters.subnet.split(',')[0]?.trim() || 'RFC1918'
      : filters.scope;

  const sidebarContent = (
    <>
      <div className="flex flex-col">
        {/* Brand Mark (52px) */}
        <div className="h-[52px] px-gutter-md border-b border-light-border dark:border-dark-border flex items-center justify-between gap-gutter-sm">
          <Link to="/" className="flex items-center gap-gutter-sm group" onClick={() => setMobileMenuOpen(false)}>
            <LogoMark />
            <div className="flex flex-col">
              <span className="font-mono text-headline-md tracking-tight leading-none text-light-on-surface dark:text-dark-on-surface">
                NETFLOW
              </span>
              <span className="font-mono text-[10px] tracking-wider uppercase text-light-on-surface-muted dark:text-dark-on-surface-muted mt-0.5">
                Traffic Telemetry
              </span>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="md:hidden p-1 rounded border border-light-border dark:border-dark-border"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Grouped Primary Navigation */}
        <nav aria-label="Primary" className="p-gutter-sm flex flex-col gap-gutter-md">
          {NAV_SECTIONS.map((section) => (
            <div key={section.title} className="flex flex-col gap-0.5">
              <span className="px-gutter-sm pb-1 font-mono text-[10px] uppercase tracking-wider text-light-on-surface-muted dark:text-dark-on-surface-muted">
                {section.title}
              </span>
              {section.items.map(({ to, label, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `relative flex items-center gap-gutter-sm px-gutter-sm py-2 rounded font-label text-label-lg transition-colors duration-state-change ${
                      isActive
                        ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary shadow-xs'
                        : 'text-light-on-surface dark:text-dark-on-surface hover:bg-light-primary/8 dark:hover:bg-dark-primary/10'
                    }`
                  }
                >
                  <Icon className="w-[16px] h-[16px] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span>{label}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
      </div>

      {/* Sidebar Footer: Active Telemetry Status + Theme Toggle */}
      <div className="p-gutter-sm border-t border-light-border dark:border-dark-border flex flex-col gap-gutter-sm">
        {activeDataset && (
          <div className="px-gutter-sm py-gutter-xs rounded border border-light-border dark:border-dark-border bg-light-surface dark:bg-dark-surface flex flex-col gap-0.5">
            <div className="flex items-center justify-between font-mono text-[11px]">
              <span className="inline-flex items-center gap-1.5 text-light-on-surface dark:text-dark-on-surface font-medium">
                <Activity className="w-3 h-3 text-chart-2" aria-hidden="true" />
                Active Scope
              </span>
              <span className="tabular-nums text-light-on-surface-muted dark:text-dark-on-surface-muted">
                {formatInt(filteredFlows.length)} / {formatInt(activeDataset.flows.length)}
              </span>
            </div>
            <span className="font-mono text-[10px] text-light-on-surface-muted dark:text-dark-on-surface-muted truncate">
              {activeDataset.format === 'wireshark' ? 'Wireshark L2' : 'NetFlow/IPFIX L3'}
              {activeDataset.synthetic ? ' (Sample)' : ''}
            </span>
          </div>
        )}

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
    </>
  );

  return (
    <div className="min-h-screen flex bg-light-background dark:bg-dark-background text-light-on-surface dark:text-dark-on-surface">
      {/* Desktop Fixed Slim Left Sidebar (220px) */}
      <aside className="hidden md:flex w-[220px] shrink-0 sticky top-0 h-screen bg-light-surface-secondary dark:bg-dark-surface-secondary border-r border-light-border dark:border-dark-border flex-col justify-between overflow-y-auto">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 md:hidden flex">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-50 w-[240px] max-w-[80vw] h-full bg-light-surface-secondary dark:bg-dark-surface-secondary border-r border-light-border dark:border-dark-border flex flex-col justify-between overflow-y-auto">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Slim Top Utility Bar (52px) */}
        <header className="min-h-[52px] sticky top-0 z-20 bg-light-surface/95 dark:bg-dark-surface/95 backdrop-blur-xs border-b border-light-border dark:border-dark-border px-gutter-md lg:px-gutter-lg py-1.5 flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex flex-wrap items-center gap-gutter-sm min-w-0" ref={popoverRef}>
            {/* Mobile Menu Trigger */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="md:hidden inline-flex items-center justify-center w-8 h-8 rounded border border-light-border dark:border-dark-border bg-light-surface-secondary dark:bg-dark-surface-secondary"
            >
              <Menu className="w-4 h-4" />
            </button>

            {/* Active Dataset Selector */}
            <div className="flex items-center gap-gutter-xs shrink-0">
              <label
                htmlFor="dataset-select"
                className="font-label text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted hidden sm:inline"
              >
                Dataset:
              </label>
              <select
                id="dataset-select"
                value={activeDatasetId ?? ''}
                onChange={(e) => setActiveDataset(e.target.value)}
                disabled={datasets.length === 0}
                className="max-w-[220px] truncate bg-light-surface-secondary dark:bg-dark-surface-secondary border border-light-border dark:border-dark-border rounded px-gutter-sm py-gutter-xs font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:border-light-primary dark:focus:border-dark-primary cursor-pointer"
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

            <div className="hidden lg:block h-4 w-px bg-light-border dark:bg-dark-border mx-0.5" aria-hidden="true" />

            {/* Global Filter Chips */}
            <div className="flex flex-wrap items-center gap-gutter-xs relative" role="group" aria-label="Global filters">
              {/* Protocol Filter */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenPopover(openPopover === 'protocol' ? null : 'protocol')}
                  className={`inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded border font-label text-label-sm transition-colors duration-state-change cursor-pointer ${
                    filters.protocol !== 'All'
                      ? 'border-light-primary dark:border-dark-primary bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                      : 'border-light-border dark:border-dark-border bg-light-surface dark:bg-dark-surface hover:bg-light-surface-secondary dark:hover:bg-dark-surface-secondary'
                  }`}
                >
                  <span className={filters.protocol !== 'All' ? 'opacity-75' : 'text-light-on-surface-muted dark:text-dark-on-surface-muted'}>
                    Protocol:
                  </span>
                  <span className="font-mono text-mono-sm">{filters.protocol}</span>
                  <ChevronDown className="w-3 h-3 opacity-60" />
                </button>
                {openPopover === 'protocol' && (
                  <div className="animate-fade-in absolute left-0 top-full mt-1.5 w-48 max-h-64 overflow-y-auto rounded border border-light-border dark:border-dark-border bg-light-surface dark:bg-dark-surface shadow-md z-30 p-1">
                    {protocolOptions.map((proto) => (
                      <button
                        key={proto}
                        type="button"
                        onClick={() => {
                          setFilter('protocol', proto);
                          setOpenPopover(null);
                        }}
                        className={`w-full text-left px-2.5 py-1.5 rounded font-mono text-mono-sm cursor-pointer transition-colors ${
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
                      ? 'border-light-primary dark:border-dark-primary bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                      : 'border-light-border dark:border-dark-border bg-light-surface dark:bg-dark-surface hover:bg-light-surface-secondary dark:hover:bg-dark-surface-secondary'
                  }`}
                >
                  <span className={filters.ip ? 'opacity-75' : 'text-light-on-surface-muted dark:text-dark-on-surface-muted'}>
                    IP:
                  </span>
                  <span className="font-mono text-mono-sm max-w-[115px] truncate">{filters.ip || 'Any'}</span>
                </button>
                {openPopover === 'ip' && (
                  <div className="animate-fade-in absolute left-0 top-full mt-1.5 w-64 rounded border border-light-border dark:border-dark-border bg-light-surface dark:bg-dark-surface shadow-md z-30 p-gutter-sm flex flex-col gap-gutter-xs">
                    <label className="font-label text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                      Filter by IP or CIDR
                    </label>
                    <input
                      type="text"
                      value={filters.ip}
                      onChange={(e) => setFilter('ip', e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') setOpenPopover(null);
                      }}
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
                        className="px-2.5 py-0.5 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm cursor-pointer"
                      >
                        Apply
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
                      ? 'border-light-primary dark:border-dark-primary bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                      : 'border-light-border dark:border-dark-border bg-light-surface dark:bg-dark-surface hover:bg-light-surface-secondary dark:hover:bg-dark-surface-secondary'
                  }`}
                >
                  <span className={filters.timeRange !== 'all' ? 'opacity-75' : 'text-light-on-surface-muted dark:text-dark-on-surface-muted'}>
                    Time:
                  </span>
                  <span className="font-mono text-mono-sm">
                    {TIME_RANGES.find((t) => t.value === filters.timeRange)?.label ?? 'All'}
                  </span>
                </button>
                {openPopover === 'timeRange' && (
                  <div className="animate-fade-in absolute left-0 top-full mt-1.5 w-36 rounded border border-light-border dark:border-dark-border bg-light-surface dark:bg-dark-surface shadow-md z-30 p-1">
                    {TIME_RANGES.map((tr) => (
                      <button
                        key={tr.value}
                        type="button"
                        onClick={() => {
                          setFilter('timeRange', tr.value);
                          setOpenPopover(null);
                        }}
                        className={`w-full text-left px-2.5 py-1.5 rounded font-mono text-mono-sm cursor-pointer ${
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
                      ? 'border-light-primary dark:border-dark-primary bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                      : 'border-light-border dark:border-dark-border bg-light-surface dark:bg-dark-surface hover:bg-light-surface-secondary dark:hover:bg-dark-surface-secondary'
                  }`}
                >
                  <span
                    className={
                      filters.scope !== 'all' || filters.subnet !== DEFAULT_FILTERS.subnet
                        ? 'opacity-75'
                        : 'text-light-on-surface-muted dark:text-dark-on-surface-muted'
                    }
                  >
                    Subnet:
                  </span>
                  <span className="font-mono text-mono-sm max-w-[120px] truncate">{subnetSummary}</span>
                </button>
                {openPopover === 'subnet' && (
                  <div className="animate-fade-in absolute left-0 top-full mt-1.5 w-72 rounded border border-light-border dark:border-dark-border bg-light-surface dark:bg-dark-surface shadow-md z-30 p-gutter-sm flex flex-col gap-gutter-sm">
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
                      <div className="flex flex-col gap-0.5">
                        {SCOPES.map((sc) => (
                          <button
                            key={sc.value}
                            type="button"
                            onClick={() => setFilter('scope', sc.value)}
                            className={`w-full text-left px-2.5 py-1.5 rounded font-label text-label-sm cursor-pointer ${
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

              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={resetFilters}
                  title="Reset all global filters"
                  className="inline-flex items-center gap-1 px-gutter-sm py-gutter-xs rounded border border-light-border dark:border-dark-border text-light-on-surface-muted dark:text-dark-on-surface-muted hover:text-light-on-surface dark:hover:text-dark-on-surface hover:border-light-primary/40 font-label text-label-sm cursor-pointer transition-colors"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset ({activeFilterCount})</span>
                </button>
              )}
            </div>
          </div>

          {/* Primary Action: Upload CSV */}
          <Link
            to="/sources"
            className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg transition-opacity duration-state-change hover:opacity-90 shrink-0"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Upload CSV</span>
          </Link>
        </header>

        {/* Active Page Body */}
        <Outlet />
      </div>
    </div>
  );
}
