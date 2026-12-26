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

// Sample the same oscillator once for compositor-driven transitions. End at
// zero velocity on a return so opacity and thumbnail handoff never reverse.
export function springStops(damping: number, frequency: number) {
  const position = (t: number) => stepDamped(0, 0, 1, t, damping, frequency).position;
  const end = position(1);
  return Array.from({ length: 41 }, (_, i) => Number((position(i / 40) / end).toFixed(5)));
}

function curve(damping: number, frequency: number, fallback: string) {
  return typeof CSS !== 'undefined' && CSS.supports('animation-timing-function', 'linear(0, 1)')
    ? 'linear(' + springStops(damping, frequency).join(',') + ')'
    : fallback;
}

export const motion = {
  // Less than 1% overshoot for long flights, about 4% for small controls.
  expand: curve(7.4, 4.85, 'cubic-bezier(.23,.88,.23,1.055)'),
  settle: curve(7.5, 7.5, 'cubic-bezier(.18,1.24,.28,1)'),
  close: curve(5.1, Math.PI, 'cubic-bezier(.25,.64,.24,1)')
};

export function nearestTab(center: number, centers: number[]) {
  return centers.reduce(
    (best, value, index) =>
      Math.abs(value - center) < Math.abs(centers[best] - center) ? index : best,
    0
  );
}
