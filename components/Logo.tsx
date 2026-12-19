// The Ruko Zara mark: a clock face with a raised palm. "Wait a moment."
export function Mark({ size = 36, title }: { size?: number; title?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" role={title ? "img" : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <circle cx="60" cy="60" r="54" fill="#F8F1E2" />
      <circle cx="60" cy="60" r="54" fill="none" stroke="#1A2526" strokeWidth="7" />
      <g fill="#F8C29B">
        <rect x="41" y="36" width="9.5" height="34" rx="4.75" />
        <rect x="51.5" y="28" width="9.5" height="42" rx="4.75" />
        <rect x="62" y="31" width="9.5" height="39" rx="4.75" />
        <rect x="72.5" y="39" width="9" height="31" rx="4.5" />
        <rect x="27" y="62" width="9.5" height="26" rx="4.75" transform="rotate(-38 31.75 75)" />
        <rect x="40" y="56" width="42" height="36" rx="16" />
      </g>
      <rect x="57" y="8" width="6" height="11" rx="3" fill="#E16B28" />
    </svg>
  );
}

export const MARK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><circle cx="60" cy="60" r="54" fill="#F8F1E2"/><circle cx="60" cy="60" r="54" fill="none" stroke="#1A2526" stroke-width="7"/><g fill="#F8C29B"><rect x="41" y="36" width="9.5" height="34" rx="4.75"/><rect x="51.5" y="28" width="9.5" height="42" rx="4.75"/><rect x="62" y="31" width="9.5" height="39" rx="4.75"/><rect x="72.5" y="39" width="9" height="31" rx="4.5"/><rect x="27" y="62" width="9.5" height="26" rx="4.75" transform="rotate(-38 31.75 75)"/><rect x="40" y="56" width="42" height="36" rx="16"/></g><rect x="57" y="8" width="6" height="11" rx="3" fill="#E16B28"/></svg>`;
