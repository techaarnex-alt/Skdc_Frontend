// Wait for the current effect setup/cleanup cycle to finish. This skips
// discarded Strict Mode mounts and cancels obsolete reads on navigation.
export function scheduleCatalogueRead(load) {
  const controller = new AbortController();
  queueMicrotask(() => {
    if (!controller.signal.aborted) load(controller.signal);
  });
  return () => controller.abort();
}
