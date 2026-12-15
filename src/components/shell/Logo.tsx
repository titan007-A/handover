export function LogoMark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" aria-hidden="true">
      <rect x="1" y="1" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" />
      <rect x="9" y="9" width="16" height="16" fill="var(--brand)" stroke="currentColor" strokeWidth="2.5" />
    </svg>
  );
}
