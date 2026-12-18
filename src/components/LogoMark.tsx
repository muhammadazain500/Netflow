export function LogoMark() {
  return (
    <svg
      viewBox="0 0 28 28"
      width="28"
      height="28"
      aria-hidden="true"
      className="w-7 h-7 rounded-full border border-light-primary/15 dark:border-dark-border bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface shrink-0"
    >
      <circle cx="9" cy="14" r="2.2" fill="currentColor" />
      <circle cx="19" cy="9" r="2.2" fill="currentColor" />
      <circle cx="19" cy="19" r="2.2" fill="currentColor" />
      <line x1="11" y1="13" x2="17" y2="10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <line x1="11" y1="15" x2="17" y2="18" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <line x1="19" y1="11.2" x2="19" y2="16.8" stroke="currentColor" strokeWidth="1.2" strokeOpacity="0.45" />
    </svg>
  );
}
