import { useMemo } from 'react';
import { create } from 'zustand';
import type { Dataset, Filters, Flow } from '../engine/types';
import { buildSampleUniversityDataset, SAMPLE_HOST_LABELS } from '../engine/sampleData';
import { filterFlows } from '../engine/analytics';
import { RFC1918 } from '../engine/ip';

const THEME_KEY = 'netflow-theme';
const LABELS_KEY = 'netflow-host-labels';

export type ThemeMode = 'light' | 'dark';

function readInitialTheme(): ThemeMode {
  try {
    return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function applyThemeClass(theme: ThemeMode): void {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('dark', theme === 'dark');
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore storage errors
  }
}

function readInitialLabels(): Record<string, string> {
  try {
    const raw = localStorage.getItem(LABELS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return { ...SAMPLE_HOST_LABELS, ...parsed };
      }
    }
  } catch {
    // ignore storage errors
  }
  return { ...SAMPLE_HOST_LABELS };
}

export const DEFAULT_FILTERS: Filters = {
  protocol: 'All',
  ip: '',
  timeRange: 'all',
  subnet: RFC1918,
  scope: 'all',
};

interface NetflowState {
  datasets: Dataset[];
  activeDatasetId: string | null;
  filters: Filters;
  hostLabels: Record<string, string>;
  theme: ThemeMode;

  setActiveDataset: (id: string) => void;
  addDataset: (dataset: Dataset) => void;
  deleteDataset: (id: string) => void;
  loadSampleDataset: () => void;

  setFilter: <K extends keyof Filters>(key: K, value: Filters[K]) => void;
  resetFilters: () => void;

  setHostLabel: (ip: string, label: string) => void;
  toggleTheme: () => void;
  setTheme: (theme: ThemeMode) => void;
}

const initialSample = buildSampleUniversityDataset();
const initialTheme = readInitialTheme();
applyThemeClass(initialTheme);

export const useNetflowStore = create<NetflowState>((set, get) => ({
  datasets: [initialSample],
  activeDatasetId: initialSample.id,
  filters: { ...DEFAULT_FILTERS },
  hostLabels: readInitialLabels(),
  theme: initialTheme,

  setActiveDataset: (id) => {
    const exists = get().datasets.some((d) => d.id === id);
    if (exists) {
      set({ activeDatasetId: id });
    }
  },

  addDataset: (dataset) =>
    set((state) => ({
      datasets: [dataset, ...state.datasets.filter((d) => d.id !== dataset.id)],
      activeDatasetId: dataset.id,
    })),

  deleteDataset: (id) =>
    set((state) => {
      const remaining = state.datasets.filter((d) => d.id !== id);
      const nextActive =
        state.activeDatasetId === id ? (remaining[0]?.id ?? null) : state.activeDatasetId;
      return { datasets: remaining, activeDatasetId: nextActive };
    }),

  loadSampleDataset: () => {
    const sample = buildSampleUniversityDataset();
    set((state) => ({
      datasets: [sample, ...state.datasets.filter((d) => d.id !== sample.id)],
      activeDatasetId: sample.id,
    }));
  },

  setFilter: (key, value) =>
    set((state) => ({
      filters: { ...state.filters, [key]: value },
    })),

  resetFilters: () => set({ filters: { ...DEFAULT_FILTERS } }),

  setHostLabel: (ip, label) =>
    set((state) => {
      const next = { ...state.hostLabels };
      const trimmed = label.trim();
      if (trimmed) next[ip] = trimmed;
      else delete next[ip];
      try {
        localStorage.setItem(LABELS_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return { hostLabels: next };
    }),

  toggleTheme: () => {
    const next: ThemeMode = get().theme === 'dark' ? 'light' : 'dark';
    applyThemeClass(next);
    set({ theme: next });
  },

  setTheme: (theme) => {
    applyThemeClass(theme);
    set({ theme });
  },
}));

/** Convenience selector for the active dataset (returns stable object reference). */
export function selectActiveDataset(state: NetflowState): Dataset | null {
  if (!state.activeDatasetId) return null;
  return state.datasets.find((d) => d.id === state.activeDatasetId) ?? null;
}

/** Memoized hook returning globally filtered flows without triggering Zustand v5 snapshot loops. */
export function useFilteredFlows(): Flow[] {
  const ds = useNetflowStore(selectActiveDataset);
  const filters = useNetflowStore((s) => s.filters);
  return useMemo(() => (ds ? filterFlows(ds.flows, filters) : []), [ds, filters]);
}
