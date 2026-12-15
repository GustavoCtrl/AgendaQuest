/** Escurece (factor < 1) ou clareia (> 1) uma cor #RRGGBB: sombras e detalhes de roupa. */
export function shade(hex: string, factor: number): string {
  const channel = (start: number) => {
    const value = Number.parseInt(hex.slice(start, start + 2), 16);
    const next = factor < 1 ? value * factor : value + (255 - value) * (factor - 1);
    return Math.round(Math.min(255, Math.max(0, next)))
      .toString(16)
      .padStart(2, '0');
  };
  return `#${channel(1)}${channel(3)}${channel(5)}`;
}

/** Mistura duas cores #RRGGBB (t = 0 só a primeira, 1 só a segunda): sombras e contornos quentes. */
export function mix(from: string, to: string, t: number): string {
  const channel = (start: number) => {
    const a = Number.parseInt(from.slice(start, start + 2), 16);
    const b = Number.parseInt(to.slice(start, start + 2), 16);
    return Math.round(a + (b - a) * Math.min(1, Math.max(0, t)))
      .toString(16)
      .padStart(2, '0');
  };
  return `#${channel(1)}${channel(3)}${channel(5)}`;
}
