// 並べ替え(OD-stock-lists-03・09)。動かした行の並びの値だけを、前後の真ん中にする(2人が別の行を動かしても、互いの並びを壊さない)。
type Sorted = { id: string; sortOrder: number };

/** rows は今の並び。id の行を toIndex 番目に置くために変える行と値 */
export function planMove(rows: readonly Sorted[], id: string, toIndex: number): Array<{ id: string; sortOrder: number }> {
  const from = rows.findIndex((r) => r.id === id);
  const to = Math.min(Math.max(toIndex, 0), rows.length - 1);
  if (from < 0 || from === to) return [];
  const rest = rows.filter((r) => r.id !== id);
  const prev = rest[to - 1]?.sortOrder;
  const next = rest[to]?.sortOrder;
  const value = prev === undefined ? next - 1 : next === undefined ? prev + 1 : (prev + next) / 2;
  if ((prev === undefined || prev < value) && (next === undefined || value < next)) return [{ id, sortOrder: value }];
  // 前後の値が同じ(2台が同時に足した)か、差が尽きた: 1 から振り直す
  const moved = [...rest.slice(0, to), rows[from], ...rest.slice(to)];
  return moved.map((r, i) => ({ id: r.id, sortOrder: i + 1 })).filter((r) => rows.find((x) => x.id === r.id)?.sortOrder !== r.sortOrder);
}
