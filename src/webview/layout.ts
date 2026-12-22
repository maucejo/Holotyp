import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationNodeDatum } from "d3-force";

export interface Place {
  id: string;
  x: number;
  y: number;
}

/** Longest computation between two pauses, in milliseconds: the view stays responsive. */
const slice = 12;

/**
 * Computes the positions of a large graph little by little, without blocking the page.
 *
 * @param randomize Whether to ignore the current positions. Otherwise, notes move as little as possible.
 * @param onDone Receives the positions, unless the computation has been cancelled.
 * @returns Cancels the computation.
 */
export function arrangeInSteps(
  places: Place[],
  links: { source: string; target: string }[],
  randomize: boolean,
  onDone: (places: Place[]) => void,
): () => void {
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / (values.length || 1);
  const center = randomize
    ? { x: 0, y: 0 }
    : { x: mean(places.map(({ x }) => x)), y: mean(places.map(({ y }) => y)) };
  // Without positions, the simulation starts from a spiral: the result is always the same.
  const nodes = places.map(({ id, x, y }): SimulationNodeDatum & { id: string } => (randomize ? { id } : { id, x, y }));
  const simulation = forceSimulation(nodes)
    .stop()
    .alpha(randomize ? 1 : 0.3)
    .force("link", forceLink<(typeof nodes)[number], { source: string; target: string }>(
      links.map(({ source, target }) => ({ source, target })),
    ).id(({ id }) => id).distance(90))
    .force("charge", forceManyBody().strength(-320).distanceMax(1500))
    // Keeps the parts that are not connected together.
    .force("x", forceX(center.x).strength(0.05))
    .force("y", forceY(center.y).strength(0.05))
    // Leaves some room for the titles.
    .force("collide", forceCollide(30));

  let timer: ReturnType<typeof setTimeout>;
  const step = () => {
    const end = performance.now() + slice;
    do simulation.tick();
    while (simulation.alpha() >= simulation.alphaMin() && performance.now() < end);
    if (simulation.alpha() >= simulation.alphaMin()) timer = setTimeout(step);
    else onDone(nodes.map(({ id, x = 0, y = 0 }) => ({ id, x, y })));
  };
  timer = setTimeout(step);
  return () => clearTimeout(timer);
}
