<template>
  <!-- Sibling masks keep each blur on the scrolling content, below the controls. -->
  <div class="top-edge-blur" aria-hidden="true">
    <span class="edge-soft" />
    <span class="edge-mid" />
    <span class="edge-strong" />
  </div>
</template>
<style scoped>
.top-edge-blur {
  position: absolute;
  inset-inline: 0;
  top: 0;
  pointer-events: none;
  user-select: none;
  --edge-tint: var(--canvas, #fff);
}
.top-edge-blur span {
  position: absolute;
  inset: 0;
  opacity: 1;
  transition-property: opacity;
}
.edge-soft {
  backdrop-filter: blur(2px);
  mask-image: linear-gradient(black 56%, transparent);
}
.android-liquidglass .edge-mid {
  display: none;
}
.edge-mid {
  backdrop-filter: blur(7px);
  mask-image: linear-gradient(black 43%, transparent 88%);
}
.edge-strong {
  backdrop-filter: blur(16px) saturate(1.25);
  background: linear-gradient(
    color-mix(in srgb, var(--edge-tint) 80%, transparent),
    color-mix(in srgb, var(--edge-tint) 36%, transparent) 55%,
    transparent
  );
  mask-image: linear-gradient(black 38%, transparent 78%);
}
.top-edge-blur.is-clear span {
  opacity: 0;
}
@media (prefers-reduced-motion: no-preference) {
  html:not([data-reduce-motion]) .top-edge-blur span {
    transition: opacity 200ms ease;
  }
}
html[data-reduce-transparency] .top-edge-blur span {
  backdrop-filter: none;
}
html[data-reduce-transparency] .top-edge-blur .edge-strong {
  background: var(--edge-tint);
  mask-image: linear-gradient(black 60%, transparent 96%);
}
@supports not (backdrop-filter: blur(2px)) {
  .edge-strong {
    background: var(--edge-tint);
    mask-image: linear-gradient(black 55%, transparent);
  }
}
</style>
