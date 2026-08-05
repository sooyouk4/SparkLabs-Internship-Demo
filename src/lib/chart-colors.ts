export const CHART_COLORS = [
  "#3b8ef0",
  "#ff8a3d",
  "#0abf74",
  "#f472b6",
  "#e6b800",
  "#ff5c5c",
];

const EXTRA_COLORS = [
  "#15adc1",
  "#945fdd",
  "#73a630",
  "#d651d6",
  "#5d6de5",
  "#279b8c",
];

const PALETTE = [...CHART_COLORS, ...EXTRA_COLORS];

const RINGS = [
  { l: 0, s: 0 },
  { l: -15, s: -10 },
  { l: 16, s: -14 },
  { l: -27, s: -18 },
];

function hexToRgb(hex: string): [number, number, number] {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const [rn, gn, bn] = [r / 255, g / 255, b / 255];
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l * 100];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h =
    max === rn ? (gn - bn) / d + (gn < bn ? 6 : 0) : max === gn ? (bn - rn) / d + 2 : (rn - gn) / d + 4;
  return [(h / 6) * 360, s * 100, l * 100];
}

function hslToHex(h: number, s: number, l: number): string {
  const sn = s / 100;
  const ln = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = sn * Math.min(ln, 1 - ln);
  const f = (n: number) => ln - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const to255 = (x: number) => Math.round(Math.max(0, Math.min(1, x)) * 255);
  return `#${[to255(f(0)), to255(f(8)), to255(f(4))].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

export function chartColorAt(index: number): string {
  const base = PALETTE[index % PALETTE.length];
  const ring = Math.floor(index / PALETTE.length);
  if (ring === 0) return base;

  const { l, s } = RINGS[ring % RINGS.length];
  const hueShift = Math.floor(ring / RINGS.length) * 13;
  const [h, sat, light] = rgbToHsl(...hexToRgb(base));
  return hslToHex((h + hueShift) % 360, clamp(sat + s, 12, 82), clamp(light + l, 18, 88));
}
