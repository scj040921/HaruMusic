/** Bounded fallback: give the preferred source a head start, never wait for a
 * slow source before accepting another enabled source's valid result. */
export function firstAvailable<T>(
  tasks: Array<() => Promise<T | null>>,
  delay = 350,
  signal?: AbortSignal,
  concurrency = 2,
  canStart: () => boolean = () => true
): Promise<T | null> {
  return new Promise((resolve) => {
    let next = 0,
      active = 0,
      done = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (value: T | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
      resolve(value);
    };
    const cancel = () => finish(null);
    if (signal?.aborted) {
      finish(null);
      return;
    }
    signal?.addEventListener('abort', cancel, { once: true });
    const arm = () => {
      if (!done && next < tasks.length && active < concurrency && !timer)
        timer = setTimeout(() => {
          timer = undefined;
          launch();
        }, delay);
    };
    const launch = () => {
      if (done || active >= concurrency) return;
      if (next >= tasks.length || !canStart()) {
        if (!active) finish(null);
        return;
      }
      active++;
      Promise.resolve()
        .then(tasks[next++])
        .catch(() => null)
        .then((value) => {
          active--;
          if (done) return;
          if (value !== null) {
            finish(value);
            return;
          }
          launch();
          arm();
        });
      arm();
    };
    launch();
  });
}
