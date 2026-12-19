// Loading mark: a plain dial whose hands keep turning while the review runs.
export function Clock({ size = 140, spinning = true }: { size?: number; spinning?: boolean }) {
  return (
    <svg className="clock" width={size} height={size} viewBox="0 0 120 120" aria-hidden="true">
      <circle cx="60" cy="60" r="52" fill="#F8F1E2" />
      <circle cx="60" cy="60" r="52" fill="none" stroke="#1A2526" strokeWidth="6" />
      {["Z", "A", "R", "A"].map((ch, i) => {
        const a = (i * 90 - 90) * (Math.PI / 180);
        return (
          <text key={i} x={60 + Math.cos(a) * 38} y={60 + Math.sin(a) * 38 + 5} textAnchor="middle"
            fontFamily="JetBrains Mono, monospace" fontWeight="700" fontSize="14" fill="#1A2526">{ch}</text>
        );
      })}
      <g className={`hand ${spinning ? "h1" : ""}`}><rect x="56.5" y="30" width="7" height="34" rx="3.5" fill="#1A2526" /></g>
      <g className={`hand ${spinning ? "h2" : ""}`} style={spinning ? undefined : { transform: "rotate(120deg)", transformOrigin: "60px 60px" }}>
        <rect x="57.5" y="22" width="5" height="42" rx="2.5" fill="#E16B28" />
      </g>
      <circle cx="60" cy="60" r="6" fill="#1A2526" />
    </svg>
  );
}
