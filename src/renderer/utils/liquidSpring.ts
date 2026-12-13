/** Exact underdamped solution. A dropped frame no longer slows the spring down. */
export function stepLiquidSpring(position: number, velocity: number, target: number, dt: number) {
  return stepDamped(position, velocity, target, dt, 16, 15);
}

// Lyrics use the existing 180 stiffness / 26 damping, with a much softer
// landing than the tab slider. Integrate elapsed time exactly, even after GC.
export function stepLyricSpring(position: number, velocity: number, target: number, dt: number) {
  return stepDamped(position, velocity, target, dt, 13, Math.sqrt(11));
}

function stepDamped(
  position: number,
  velocity: number,
  target: number,
  dt: number,
  damping: number,
  frequency: number
) {
  const elapsed = Math.max(0, dt);
  const stiffness = damping * damping + frequency * frequency;
  const decay = Math.exp(-damping * elapsed);
  const displacement = position - target;
  const cos = Math.cos(frequency * elapsed);
  const sin = Math.sin(frequency * elapsed) / frequency;
  return {
    position: target + decay * (displacement * cos + (velocity + damping * displacement) * sin),
    velocity: decay * (velocity * cos - (stiffness * displacement + damping * velocity) * sin)
  };
}

export function nearestTab(center: number, centers: number[]) {
  return centers.reduce(
    (best, value, index) =>
      Math.abs(value - center) < Math.abs(centers[best] - center) ? index : best,
    0
  );
}
