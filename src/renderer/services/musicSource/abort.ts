// Older Android WebViews can expose AbortController without throwIfAborted or reason.
export function checkSourceAbort(signal?: AbortSignal): void {
  if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError');
}
