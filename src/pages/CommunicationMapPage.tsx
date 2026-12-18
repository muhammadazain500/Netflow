import { useEffect, useMemo, useRef, useState } from 'react';
import cytoscape from 'cytoscape';
import { Info, ZoomIn, ZoomOut, Maximize2, Filter } from 'lucide-react';
import { useNetflowStore, useFilteredFlows } from '../store/useNetflowStore';
import { computeGraph, computeHosts, type GraphEdge } from '../engine/analytics';
import {
  CHART_BG_CLASSES,
  CHART_COLORS,
  formatBytes,
  formatInt,
  formatPercent,
} from '../engine/format';
import { EmptyState } from '../components/EmptyState';

type TopNOption = 20 | 50 | 'all';

type Selection =
  | { kind: 'node'; ip: string }
  | { kind: 'edge'; edgeId: string }
  | null;

export function CommunicationMapPage() {
  const filteredFlows = useFilteredFlows();
  const filters = useNetflowStore((s) => s.filters);
  const setFilter = useNetflowStore((s) => s.setFilter);
  const hostLabels = useNetflowStore((s) => s.hostLabels);
  const setHostLabel = useNetflowStore((s) => s.setHostLabel);
  const theme = useNetflowStore((s) => s.theme);

  const [topN, setTopN] = useState<TopNOption>(20);
  const [selection, setSelection] = useState<Selection>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cyRef = useRef<cytoscape.Core | null>(null);

  const graph = useMemo(
    () => computeGraph(filteredFlows, filters.subnet, topN),
    [filteredFlows, filters.subnet, topN],
  );

  const allHosts = useMemo(
    () => computeHosts(filteredFlows, filters.subnet),
    [filteredFlows, filters.subnet],
  );

  // Default selection to the heaviest host so the inspector drawer is immediately populated
  const effectiveSelection: Selection = useMemo(() => {
    if (selection?.kind === 'node' && graph.nodes.some((n) => n.id === selection.ip)) {
      return selection;
    }
    if (selection?.kind === 'edge' && graph.edges.some((e) => e.id === selection.edgeId)) {
      return selection;
    }
    if (graph.nodes.length > 0) {
      return { kind: 'node', ip: graph.nodes[0].id };
    }
    return null;
  }, [selection, graph]);

  const selectedHost = useMemo(() => {
    if (effectiveSelection?.kind !== 'node') return null;
    return allHosts.find((h) => h.ip === effectiveSelection.ip) ?? null;
  }, [effectiveSelection, allHosts]);

  const selectedEdge: GraphEdge | null = useMemo(() => {
    if (effectiveSelection?.kind !== 'edge') return null;
    return graph.edges.find((e) => e.id === effectiveSelection.edgeId) ?? null;
  }, [effectiveSelection, graph.edges]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || graph.nodes.length === 0) return;

    const isDark = theme === 'dark';
    const maxNodeBytes = graph.nodes[0]?.bytes || 1;
    const maxEdgeBytes = graph.edges[0]?.bytes || 1;

    const elements: cytoscape.ElementDefinition[] = [
      ...graph.nodes.map((n, idx) => ({
        data: {
          id: n.id,
          label: n.id,
          size: Math.round(24 + Math.sqrt(n.bytes / maxNodeBytes) * 26),
          color: CHART_COLORS[idx % CHART_COLORS.length],
          isTop: idx === 0 ? 'yes' : 'no',
        },
      })),
      ...graph.edges.map((e, idx) => ({
        data: {
          id: e.id,
          source: e.source,
          target: e.target,
          label: e.bytes >= maxEdgeBytes * 0.18 ? formatBytes(e.bytes) : '',
          width: Math.max(1.2, 1.2 + Math.sqrt(e.bytes / maxEdgeBytes) * 4.8),
          color: CHART_COLORS[(idx + 1) % CHART_COLORS.length],
        },
      })),
    ];

    const cy = cytoscape({
      container: el,
      elements,
      style: [
        {
          selector: 'node',
          style: {
            width: 'data(size)',
            height: 'data(size)',
            label: 'data(label)',
            'font-family': 'JetBrains Mono Variable, JetBrains Mono, monospace',
            'font-size': 11,
            'text-valign': 'bottom',
            'text-margin-y': 6,
            color: isDark ? '#ffffff' : '#000000',
            'background-color': isDark ? '#141414' : '#ffffff',
            'border-width': 2.5,
            'border-color': 'data(color)',
          },
        },
        {
          selector: 'node[isTop = "yes"]',
          style: {
            'background-color': isDark ? '#ffffff' : '#032430',
            'border-color': isDark ? '#ffffff' : '#032430',
            'font-weight': 600,
          },
        },
        {
          selector: 'node:selected',
          style: {
            'background-color': '#2563eb',
            'border-color': '#2563eb',
            'border-width': 3.5,
          },
        },
        {
          selector: 'edge',
          style: {
            width: 'data(width)',
            'line-color': 'data(color)',
            'line-opacity': isDark ? 0.65 : 0.7,
            'curve-style': 'bezier',
            label: 'data(label)',
            'font-family': 'JetBrains Mono Variable, JetBrains Mono, monospace',
            'font-size': 10,
            color: isDark ? '#a3a3a3' : '#525252',
            'text-background-color': isDark ? '#141414' : '#ffffff',
            'text-background-opacity': 0.85,
            'text-background-padding': '2px',
          },
        },
        {
          selector: 'edge:selected',
          style: {
            'line-color': '#dc2626',
            'line-opacity': 0.95,
          },
        },
      ],
      layout: {
        name: graph.nodes.length <= 25 ? 'cose' : 'concentric',
        animate: false,
        padding: 36,
      },
      minZoom: 0.35,
      maxZoom: 2.5,
    });

    cy.on('tap', 'node', (evt) => {
      const id = evt.target.id();
      setSelection({ kind: 'node', ip: id });
    });

    cy.on('tap', 'edge', (evt) => {
      const id = evt.target.id();
      setSelection({ kind: 'edge', edgeId: id });
    });

    cyRef.current = cy;

    return () => {
      cy.destroy();
      cyRef.current = null;
    };
  }, [graph, theme]);

  return (
    <main className="flex-1 flex min-h-0">
      {/* Left Graph Canvas Area */}
      <div className="flex-1 min-w-0 p-page-margin flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-gutter-md">
          <h1 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Communication Map
          </h1>
          {/* Subtle Banner Label */}
          <div className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded bg-light-surface-secondary dark:bg-dark-surface-secondary border border-light-border dark:border-dark-border text-light-on-surface-muted dark:text-dark-on-surface-muted font-body text-body-sm">
            <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Observed communication only, not physical network topology.</span>
          </div>
        </div>

        {filteredFlows.length === 0 ? (
          <EmptyState />
        ) : (
          <div className="flex-1 min-h-[540px] bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-md relative flex flex-col justify-between p-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <span className="font-mono text-mono-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                Click any IP node or edge to inspect observed volume (scroll to zoom, drag to pan)
              </span>
              <div className="flex items-center gap-gutter-sm">
                <span className="font-label text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  Nodes:
                </span>
                <div
                  className="inline-flex items-center rounded border border-light-border dark:border-dark-border bg-light-surface-secondary dark:bg-dark-surface-secondary p-0.5"
                  role="group"
                  aria-label="Top N node selector"
                >
                  {([20, 50, 'all'] as TopNOption[]).map((opt) => (
                    <button
                      key={String(opt)}
                      type="button"
                      onClick={() => setTopN(opt)}
                      className={`px-2 py-0.5 rounded-sm font-mono text-mono-sm cursor-pointer ${
                        topN === opt
                          ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                          : 'text-light-on-surface dark:text-dark-on-surface'
                      }`}
                    >
                      {opt === 'all' ? 'All' : `Top ${opt}`}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="relative flex-1 min-h-[450px]">
              <div ref={containerRef} className="w-full h-full min-h-[450px]" />
              <div
                aria-label="Graph viewport controls"
                className="absolute bottom-3 right-3 z-10 inline-flex items-center gap-1 p-1 rounded border border-light-border dark:border-dark-border bg-light-surface/95 dark:bg-dark-surface/95 shadow-xs"
              >
                <button
                  type="button"
                  title="Zoom in"
                  aria-label="Zoom in"
                  onClick={() => {
                    const cy = cyRef.current;
                    if (cy) cy.zoom({ level: Math.min(2.5, cy.zoom() * 1.25), renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } });
                  }}
                  className="p-1.5 rounded hover:bg-light-surface-secondary dark:hover:bg-dark-surface-secondary cursor-pointer"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Zoom out"
                  aria-label="Zoom out"
                  onClick={() => {
                    const cy = cyRef.current;
                    if (cy) cy.zoom({ level: Math.max(0.35, cy.zoom() * 0.8), renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } });
                  }}
                  className="p-1.5 rounded hover:bg-light-surface-secondary dark:hover:bg-dark-surface-secondary cursor-pointer"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Fit graph to view"
                  aria-label="Fit graph to view"
                  onClick={() => cyRef.current?.fit(undefined, 36)}
                  className="p-1.5 rounded hover:bg-light-surface-secondary dark:hover:bg-dark-surface-secondary cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between pt-gutter-sm border-t border-light-border dark:border-dark-border font-mono text-mono-sm text-light-on-surface-muted dark:text-dark-on-surface-muted tabular-nums">
              <span>
                Nodes visible: {graph.nodes.length} / {graph.totalHosts}
              </span>
              <span>Edges visible: {graph.edges.length} (line weight: observed bytes)</span>
            </div>
          </div>
        )}
      </div>

      {/* Right-Side Inspector Drawer */}
      <aside
        aria-label="Host or edge inspector"
        className="w-[320px] shrink-0 bg-light-surface dark:bg-dark-surface border-l border-light-border dark:border-dark-border p-gutter-md flex flex-col gap-gutter-md overflow-y-auto"
      >
        {selectedHost ? (
          <>
            <div className="pb-gutter-sm border-b border-light-border dark:border-dark-border flex items-center justify-between">
              <div className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  Selected host IP
                </span>
                <h2 className="font-mono text-headline-lg text-light-on-surface dark:text-dark-on-surface tabular-nums">
                  {selectedHost.ip}
                </h2>
              </div>
              <span className="inline-flex items-center px-gutter-sm py-gutter-xs rounded bg-light-surface-secondary dark:bg-dark-surface-secondary font-mono text-mono-sm">
                {selectedHost.internal ? 'Internal' : 'External'}
              </span>
            </div>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md">Friendly label</span>
              <input
                type="text"
                value={hostLabels[selectedHost.ip] ?? ''}
                onChange={(e) => setHostLabel(selectedHost.ip, e.target.value)}
                placeholder="Assign host label..."
                className="w-full px-gutter-sm py-gutter-sm rounded bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-body text-body-md focus:outline-none focus:border-light-primary dark:focus:border-dark-primary"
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

            <button
              type="button"
              onClick={() => setFilter('ip', filters.ip === selectedHost.ip ? '' : selectedHost.ip)}
              className="w-full inline-flex items-center justify-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded border border-light-border dark:border-dark-border bg-light-surface-secondary dark:bg-dark-surface-secondary hover:border-light-primary dark:hover:border-dark-primary font-label text-label-sm cursor-pointer transition-colors"
            >
              <Filter className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{filters.ip === selectedHost.ip ? 'Clear global IP filter' : 'Filter dashboard by host'}</span>
            </button>

            <div className="flex flex-col gap-gutter-sm">
              <h3 className="font-headline text-headline-sm">Top peers</h3>
              <ul className="divide-y divide-light-border dark:divide-dark-border border border-light-border dark:border-dark-border rounded">
                {selectedHost.peers.slice(0, 6).map((peer) => (
                  <li
                    key={peer.ip}
                    className="px-gutter-sm py-gutter-xs flex items-center justify-between font-mono text-mono-sm tabular-nums"
                  >
                    <button
                      type="button"
                      onClick={() => setSelection({ kind: 'node', ip: peer.ip })}
                      className="hover:underline cursor-pointer truncate"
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

            <div className="flex flex-col gap-gutter-sm">
              <h3 className="font-headline text-headline-sm">Protocol split</h3>
              <div className="flex flex-col gap-gutter-xs font-mono text-mono-sm tabular-nums">
                {selectedHost.protocols.slice(0, 5).map((p, idx) => (
                  <div key={p.protocol} className="flex flex-col gap-1">
                    <div className="flex items-center justify-between">
                      <span>{p.protocol}</span>
                      <span className="text-light-on-surface-muted dark:text-dark-on-surface-muted">
                        {formatPercent(p.share)}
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
          </>
        ) : selectedEdge ? (
          <>
            <div className="pb-gutter-sm border-b border-light-border dark:border-dark-border flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                Observed peer link
              </span>
              <h2 className="font-mono text-headline-md tabular-nums">
                {selectedEdge.source} &lt;-&gt; {selectedEdge.target}
              </h2>
            </div>

            <div className="grid grid-cols-2 gap-gutter-sm">
              <div className="p-gutter-sm rounded border border-light-border dark:border-dark-border bg-light-surface-secondary/50 dark:bg-dark-surface-secondary/50 flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  Combined Volume
                </span>
                <span className="font-mono text-mono-md tabular-nums">{formatBytes(selectedEdge.bytes)}</span>
              </div>
              <div className="p-gutter-sm rounded border border-light-border dark:border-dark-border bg-light-surface-secondary/50 dark:bg-dark-surface-secondary/50 flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  Flows / Packets
                </span>
                <span className="font-mono text-mono-md tabular-nums">
                  {formatInt(selectedEdge.flows)} / {formatInt(selectedEdge.packets)}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-gutter-sm">
              <h3 className="font-headline text-headline-sm">Protocols on this link</h3>
              <ul className="divide-y divide-light-border dark:divide-dark-border border border-light-border dark:border-dark-border rounded">
                {selectedEdge.protocols.map((p) => (
                  <li
                    key={p.protocol}
                    className="px-gutter-sm py-gutter-xs flex items-center justify-between font-mono text-mono-sm tabular-nums"
                  >
                    <span>{p.protocol}</span>
                    <span className="text-light-on-surface-muted dark:text-dark-on-surface-muted">
                      {formatBytes(p.bytes)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </>
        ) : (
          <p className="font-body text-body-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
            Select a node or edge on the map to inspect observed communication.
          </p>
        )}
      </aside>
    </main>
  );
}

export default CommunicationMapPage;
