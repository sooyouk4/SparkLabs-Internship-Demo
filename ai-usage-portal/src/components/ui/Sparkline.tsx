export default function Sparkline({
  points,
  width = 240,
  height = 56,
  tone = "accent",
}: {
  points: number[];
  width?: number;
  height?: number;
  tone?: "accent" | "onColor";
}) {
  if (points.length === 0) return null;

  const stroke = tone === "onColor" ? "var(--surface)" : "var(--accent)";
  const fillOpacity = tone === "onColor" ? 0.22 : 0.08;

  if (points.length === 1) {
    return (
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible">
        <circle cx={width - 4} cy={height / 2} r="3" fill={stroke} />
      </svg>
    );
  }

  const min = Math.min(...points);
  const max = Math.max(...points);
  const range = max - min || 1;
  const stepX = width / (points.length - 1);
  const coords = points.map((p, i) => {
    const x = i * stepX;
    const y = height - ((p - min) / range) * (height - 8) - 4;
    return [x, y] as const;
  });

  const linePath = coords.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const areaPath = `${linePath} L${width},${height} L0,${height} Z`;
  const [lastX, lastY] = coords[coords.length - 1];

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible">
      <path d={areaPath} fill={stroke} fillOpacity={fillOpacity} />
      <path d={linePath} stroke={stroke} fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={lastX} cy={lastY} r="3.5" fill={stroke} />
      {tone === "onColor" && <circle cx={lastX} cy={lastY} r="6" fill={stroke} fillOpacity={0.3} />}
    </svg>
  );
}
