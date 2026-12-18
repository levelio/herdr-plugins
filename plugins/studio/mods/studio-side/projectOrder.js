// Project switcher ordering: pinned first, then most recently used, then projects
// that were never used (alphabetically). Pure so `node --test` can import it.

const usedAt = (p, lastAt) => Number(lastAt[p.key]) || 0;

export function compareProjects(a, b, lastAt = {}) {
  if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
  const at = usedAt(a, lastAt);
  const bt = usedAt(b, lastAt);
  if (Boolean(at) !== Boolean(bt)) return at ? -1 : 1;
  if (at && bt && at !== bt) return bt - at;
  return a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) || a.key.localeCompare(b.key);
}

export function sortProjects(list, lastAt = {}) {
  return [...list].sort((a, b) => compareProjects(a, b, lastAt));
}
