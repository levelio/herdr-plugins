// Rows for Studio's "Go to…": Herdr's picker structure (spaces with something going on
// first, quiet spaces folded, new-work rows last) but with the tab titles the Studio
// tab bar shows. Pure so `node --test` can import it; goTo.js draws it.

// Logical px per row, to size the overlay before it opens.
export const ROW_HEIGHT = { head: 31, earlier: 35, new: 36, space: 32, ctx: 32, empty: 54 };

export const pickableRows = rows => rows.filter(r => r.kind !== "head" && r.kind !== "empty");

export function goToHeight(rows) {
  return rows.reduce((sum, r) => sum + (ROW_HEIGHT[r.kind] ?? 32), 0);
}

// `titles`: tab id -> the label the tab bar shows (resolveTabLabel).
export function buildGoToRows({
  spaces,
  agents,
  terminals,
  titles = {},
  filter = "",
  showEarlier = false,
  machines = [],
}) {
  const q = filter.trim().toLowerCase();
  const live = (terminals ?? []).filter(x => x.state === "live");
  const teamOf = addrs => {
    let n = 0;
    const walk = a => live.filter(x => x.parent === a).forEach(k => (n++, walk(k.address)));
    addrs.forEach(walk);
    return n;
  };
  const groups = (spaces ?? []).map(w => {
    const ctxs = w.tabs
      .map(ctx => {
        const mine = (agents ?? []).filter(a => a.tab === ctx.id);
        const who = [...new Set(mine.map(a => a.program?.name ?? "agent"))];
        const label = titles[ctx.id] || ctx.name;
        const haystack = [w.name, ctx.name, label, ...who].join(" ").toLowerCase();
        return { w, ctx, mine, who, team: teamOf(mine.map(a => a.address)), label, haystack };
      })
      .filter(c => !q || c.haystack.includes(q));
    // Tabs that ended up with the same label show their position, so they stay told apart.
    const twins = new Map();
    for (const c of ctxs) twins.set(c.label, (twins.get(c.label) ?? 0) + 1);
    for (const c of ctxs) c.twin = twins.get(c.label) > 1;
    return { w, ctxs };
  });
  const busy = groups.filter(p => p.w.status && p.ctxs.length);
  const quiet = groups.filter(p => !p.w.status && p.ctxs.length);
  busy.sort((a, b) => (b.w.status === "blocked") - (a.w.status === "blocked"));
  const out = [];
  const add = p => {
    out.push({ kind: "head", w: p.w });
    for (const c of p.ctxs) out.push({ kind: "ctx", ...c });
  };
  busy.forEach(add);
  if (quiet.length) {
    out.push({ kind: "earlier", count: quiet.length });
    if (showEarlier || q) quiet.forEach(add);
  }
  if (q && !busy.length && !quiet.length) out.push({ kind: "empty" });
  out.push({ kind: "new" });
  out.push({ kind: "space", machine: null });
  for (const m of machines) out.push({ kind: "space", machine: m });
  return out;
}
