/** Fixed card-to-column assignment for the Settings page (U.2): in order, each card goes to the currently shortest column,
 *  measured by a rough static weight, never the live height. A card that grows later (Advanced) only pushes the cards below it
 *  in its own column; nothing moves between columns. Keyboard order is column by column. */
export function stacks<T extends { weight: number }>(cards: readonly T[], columns: number): T[][] {
  const n = Math.max(1, Math.floor(columns)), cols: T[][] = Array.from({ length: n }, () => []), heights = new Array<number>(n).fill(0);
  for (const c of cards) { const i = heights.indexOf(Math.min(...heights)); cols[i].push(c); heights[i] += c.weight; }
  return cols;
}
