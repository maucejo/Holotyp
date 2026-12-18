/**
 * Strongly connected component of each node (Tarjan's algorithm, without recursion).
 * Two nodes are in the same component if and only if a cycle goes through both.
 */
export function components<T>(nodes: Iterable<T>, successors: (node: T) => T[]): Map<T, number> {
  const component = new Map<T, number>();
  const order = new Map<T, number>();
  const low = new Map<T, number>();
  const open: T[] = [];
  let count = 0;

  for (const root of nodes) {
    if (order.has(root)) continue;
    const path: { node: T; next: Iterator<T> }[] = [];
    const enter = (node: T) => {
      order.set(node, order.size);
      low.set(node, order.get(node)!);
      open.push(node);
      path.push({ node, next: successors(node)[Symbol.iterator]() });
    };
    const lower = (node: T, value: number) => low.set(node, Math.min(low.get(node)!, value));

    enter(root);
    while (path.length > 0) {
      const { node, next } = path.at(-1)!;
      const { done, value } = next.next();
      if (!done) {
        if (!order.has(value)) enter(value);
        else if (!component.has(value)) lower(node, order.get(value)!);
        continue;
      }
      path.pop();
      const parent = path.at(-1);
      if (parent) lower(parent.node, low.get(node)!);
      if (low.get(node) === order.get(node)) {
        let member: T;
        do {
          member = open.pop()!;
          component.set(member, count);
        } while (member !== node);
        count++;
      }
    }
  }
  return component;
}
