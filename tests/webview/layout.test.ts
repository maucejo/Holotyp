import { expect, test } from "vitest";
import { arrangeInSteps, type Place } from "../../src/webview/layout.ts";

const count = 200;
const id = (index: number) => `n${index % count}`;
const stacked: Place[] = Array.from({ length: count }, (_, i) => ({ id: id(i), x: 500, y: 500 }));
const links = stacked.map((_, i) => ({ source: id(i), target: id(i * 7 + 3) })).filter(({ source, target }) => source !== target);

const arrange = (places: Place[], randomize: boolean) =>
  new Promise<Place[]>((resolve) => void arrangeInSteps(places, links, randomize, resolve));

function closest(places: Place[]): number {
  return Math.min(...places.flatMap((a, i) => places.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.y - b.y))));
}

test("a large graph is spread out, always in the same way", async () => {
  const [first, second] = await Promise.all([arrange(stacked, true), arrange(stacked, true)]);
  expect(first.map((place) => place.id)).toEqual(stacked.map((place) => place.id));
  expect(closest(first)).toBeGreaterThan(30);
  expect(second).toEqual(first);
});

test("notes that already have a position move little when one is added", async () => {
  const before = await arrange(stacked, true);
  const after = await arrange(before, false);
  const moves = after.map(({ x, y }, i) => Math.hypot(x - before[i]!.x, y - before[i]!.y)).sort((a, b) => a - b);
  const width = Math.max(...before.map(({ x }) => x)) - Math.min(...before.map(({ x }) => x));
  expect(moves[count / 2]).toBeLessThan(width / 10);
});

test("the computation leaves time for the page, and can be cancelled", async () => {
  let done = false;
  let pauses = 0;
  const cancel = arrangeInSteps(stacked, links, true, () => (done = true));
  expect(done).toBe(false);
  const timer = setInterval(() => pauses++, 1);
  await arrange(stacked, true);
  clearInterval(timer);
  expect(pauses).toBeGreaterThan(1);
  cancel();

  let cancelled = true;
  arrangeInSteps(stacked, links, true, () => (cancelled = false))();
  await arrange(stacked, true);
  expect(cancelled).toBe(true);
});
