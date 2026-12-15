// An H whose crossbar is the handover: gold, passing from one stem to the other.
export function LogoMark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="var(--brand)" />
      <path d="M9.5 8.5h4v15h-4zM18.5 8.5h4v15h-4z" fill="#fff" />
      <path d="M7.5 8.5h8M7.5 23.5h8M16.5 8.5h8M16.5 23.5h8" stroke="#fff" strokeWidth="0.9" />
      <path d="M11.5 16h9" stroke="var(--champagne)" strokeWidth="1.8" />
    </svg>
  );
}
