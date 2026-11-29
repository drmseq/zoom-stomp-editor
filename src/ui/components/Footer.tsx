/** Credit line shown under every screen. */
export function Footer() {
  return (
    <footer className="shrink-0 border-t border-line bg-surface-1 px-4 py-1.5 text-center text-xs text-ink-faint">
      Made by{' '}
      <a
        href="https://linktr.ee/drmseq"
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium text-ink-muted underline-offset-2 hover:text-accent hover:underline focus-visible:text-accent"
      >
        drmseq
      </a>
      . 2026
    </footer>
  );
}
