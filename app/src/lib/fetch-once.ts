/**
 * A JSON GET asked once per page, then shared: the landing views' data (the
 * Country, Realm and Specialist Group tabs) is read through this, so a
 * background preload (usePrefetchViews) and the view that opens later get
 * the same request instead of the view starting its own. A failure is
 * forgotten, so the next caller asks again.
 */
const requests = new Map<string, Promise<unknown>>();

export function fetchJsonOnce<T>(url: string, what = "Request"): Promise<T> {
  let p = requests.get(url) as Promise<T> | undefined;
  if (!p) {
    p = fetch(url)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`${what} failed (${res.status})`))))
      .catch((e) => { requests.delete(url); throw e; });
    requests.set(url, p);
  }
  return p;
}
