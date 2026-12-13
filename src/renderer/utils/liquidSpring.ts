/** Exact underdamped solution. A dropped frame no longer slows the spring down. */
export function stepLiquidSpring(position: number, velocity: number, target: number, dt: number) {
  const elapsed = Math.max(0, dt);
  const decay = Math.exp(-16 * elapsed);
  const displacement = position - target;
  const cos = Math.cos(15 * elapsed);
  const sin = Math.sin(15 * elapsed) / 15;
  return {
    position: target + decay * (displacement * cos + (velocity + 16 * displacement) * sin),
    velocity: decay * (velocity * cos - (481 * displacement + 16 * velocity) * sin)
  };
}

export function nearestTab(center: number, centers: number[]) {
  return centers.reduce(
    (best, value, index) =>
      Math.abs(value - center) < Math.abs(centers[best] - center) ? index : best,
    0
  );
}
