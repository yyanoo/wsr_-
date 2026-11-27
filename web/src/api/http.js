const BASE = import.meta.env.BASE_URL;
const cache = new Map();

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

/** GET JSON with native fetch; identical in-flight / finished requests are shared. */
export function fetchJson(path) {
  const url = /^https?:/.test(path) ? path : BASE + path.replace(/^\//, '');
  if (cache.has(url)) return cache.get(url);

  const p = fetch(url, { headers: { Accept: 'application/json' } })
    .then(async (res) => {
      if (!res.ok) throw new ApiError(`載入失敗 (${res.status})：${url}`, res.status);
      return res.json();
    })
    .catch((err) => {
      cache.delete(url); // allow retry
      throw err instanceof ApiError ? err : new ApiError(`網路錯誤：${err.message}`, 0);
    });

  cache.set(url, p);
  return p;
}
