// The engraved flower on banknotes and share certificates: r = base + depth * cos(petals * t).
// Returned as cubic segments, so 72 of them stay smooth at any size.
export function rosettePath(petals: number, base: number, depth: number) {
  const steps = petals * 8;
  const dt = (Math.PI * 2) / steps;
  const at = (t: number) => {
    const r = base + depth * Math.cos(petals * t);
    const dr = -depth * petals * Math.sin(petals * t);
    return {
      x: r * Math.cos(t),
      y: r * Math.sin(t),
      dx: dr * Math.cos(t) - r * Math.sin(t),
      dy: dr * Math.sin(t) + r * Math.cos(t),
    };
  };
  const n = (v: number) => v.toFixed(1);

  let a = at(0);
  let d = `M${n(a.x)} ${n(a.y)}`;
  for (let i = 1; i <= steps; i++) {
    const b = at(i * dt);
    d += `C${n(a.x + (a.dx * dt) / 3)} ${n(a.y + (a.dy * dt) / 3)} ${n(b.x - (b.dx * dt) / 3)} ${n(b.y - (b.dy * dt) / 3)} ${n(b.x)} ${n(b.y)}`;
    a = b;
  }
  return d + "Z";
}
