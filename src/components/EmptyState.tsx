import { Link } from 'react-router';
import { Database, RotateCcw } from 'lucide-react';
import { useNetflowStore, selectActiveDataset } from '../store/useNetflowStore';

export function EmptyState({ title = 'No matching traffic flows' }: { title?: string }) {
  const activeDataset = useNetflowStore(selectActiveDataset);
  const resetFilters = useNetflowStore((s) => s.resetFilters);
  const loadSampleDataset = useNetflowStore((s) => s.loadSampleDataset);

  return (
    <div className="border border-light-border dark:border-dark-border rounded-md bg-light-surface dark:bg-dark-surface p-gutter-xl flex flex-col items-center justify-center text-center gap-gutter-sm">
      <Database className="w-7 h-7 text-light-on-surface-muted dark:text-dark-on-surface-muted" />
      <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">{title}</h2>
      <p className="font-body text-body-sm text-light-on-surface-muted dark:text-dark-on-surface-muted max-w-md">
        {activeDataset
          ? 'The current global filters exclude all flows in this dataset. Clear filters to view traffic.'
          : 'No dataset is currently loaded. Upload a Wireshark or NetFlow/IPFIX CSV, or load the synthetic university sample.'}
      </p>
      <div className="flex items-center gap-gutter-sm pt-1">
        {activeDataset ? (
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset filters</span>
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={loadSampleDataset}
              className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded border border-light-border dark:border-dark-border bg-light-surface dark:bg-dark-surface font-label text-label-md hover:bg-light-surface-secondary dark:hover:bg-dark-surface-secondary cursor-pointer"
            >
              <span>Load sample dataset</span>
            </button>
            <Link
              to="/sources"
              className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md"
            >
              <span>Go to Data Sources</span>
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
