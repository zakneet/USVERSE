/**
 * The files of our world stay on the device once downloaded: the island is the
 * first page, so it must not ask the network for each of them every morning.
 * Their names change with their content, so a kept one is never out of date.
 */
const BOX = 'usverse-world';
const developing = () => typeof __DEV__ !== 'undefined' && __DEV__;
let box: Promise<Cache | null> | null = null;
const opened = () => (box ??= developing() || typeof caches === 'undefined' ? Promise.resolve(null) : caches.open(BOX).catch(() => null));

export async function grab(url: string): Promise<Response> {
  const c = await opened();
  if (!c) return fetch(url);
  const kept = await c.match(url).catch(() => undefined);
  if (kept) return kept;
  const r = await fetch(url);
  // Without room for it, it is simply downloaded again.
  if (r.ok) void c.put(url, r.clone()).catch(() => undefined);
  return r;
}

/** Throws away what an earlier version of the app has left. */
export async function tidy(ours: Iterable<string>) {
  const c = await opened();
  if (!c) return;
  const known = new Set([...ours].map((u) => new URL(u, location.href).href));
  for (const r of await c.keys()) if (!known.has(r.url)) await c.delete(r);
}
