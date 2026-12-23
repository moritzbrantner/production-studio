import { expect, test } from "bun:test";
import type { Summary } from "./api";
import { arrange, DEFAULT_VIEW, groupTasks, matchesSearch, parseView, matchesKind, neighbour, splitAsset } from "./queue";

test("the queue tells established tasks from new candidates", () => {
  const shipped = { established: true }, candidate = { established: false }, older = {};
  expect([shipped, candidate, older].map((task) => matchesKind(task, "all"))).toEqual([true, true, true]);
  expect([shipped, candidate, older].map((task) => matchesKind(task, "established"))).toEqual([true, false, false]);
  expect([shipped, candidate, older].map((task) => matchesKind(task, "candidate"))).toEqual([false, true, true]);
});

test("an asset is grouped by its kit or family", () => {
  expect(splitAsset("village-garden.kit.yard.barrel")).toEqual({ group: "village-garden", name: "yard.barrel", prefix: "village-garden.kit." });
  expect(splitAsset("figure/ranger")).toEqual({ group: "figure", name: "ranger", prefix: "figure/" });
  expect(splitAsset("crate")).toEqual({ group: "", name: "crate", prefix: "" });
  const groups = groupTasks([{ asset: "a.kit.x" }, { asset: "b.kit.y" }, { asset: "a.kit.z" }]);
  expect(groups.map((each) => [each.group, each.tasks.length])).toEqual([["a", 2], ["b", 1]]);
});

test("next moves past the open task, around the end, and on from one that left the queue", () => {
  const tasks = [{ id: 1 }, { id: 2 }, { id: 3 }];
  const any = () => true;
  expect(neighbour(tasks, null, 0, 1, any)?.id).toBe(1);
  expect(neighbour(tasks, 1, 0, 1, any)?.id).toBe(2);
  expect(neighbour(tasks, 3, 2, 1, any)?.id).toBe(1);
  expect(neighbour(tasks, 1, 0, -1, any)?.id).toBe(3);
  // Task 9 stood second and was decided: task 2 took its place, task 1 is still before it.
  expect(neighbour(tasks, 9, 1, 1, any)?.id).toBe(2);
  expect(neighbour(tasks, 9, 1, -1, any)?.id).toBe(1);
  expect(neighbour(tasks, 1, 0, 1, (task) => task.id !== 2)?.id).toBe(3);
  expect(neighbour([{ id: 1 }], 1, 0, 1, any)).toBeNull();
  expect(neighbour([], 1, 0, 1, any)).toBeNull();
});

const task = (id: number, more: Partial<Summary> = {}): Summary => ({
  id, asset: `kit.kit.piece-${id}`, state: "pending", reviewer: null, revision: 1, updated_at: 100 - id, checks: 7, failed_checks: 0, integrated_revision: null, established: false, ...more,
} as Summary);

test("the queue is arranged by filter and order", () => {
  const tasks = [task(1), task(2, { failed_checks: 1 }), task(10, { state: "in_review", reviewer: "me" }), task(4, { state: "approved" })];
  const ids = (view: Partial<typeof DEFAULT_VIEW>, search = "") => arrange(tasks, { ...DEFAULT_VIEW, ...view }, search, "me").map((each) => each.id);
  expect(ids({})).toEqual([10, 2, 1]);
  expect(ids({ order: "ready" })).toEqual([10, 1, 2]);
  expect(ids({ order: "newest" })).toEqual([1, 2, 10]);
  expect(ids({ order: "name", status: "all" })).toEqual([1, 2, 4, 10]);
  expect(ids({ checks: "failing" })).toEqual([2]);
  expect(ids({ assigned: "mine" })).toEqual([10]);
  expect(ids({}, "#2")).toEqual([2]);
});

test("a search finds words in any order", () => {
  const barrel = { id: 6, asset: "village-garden.kit.yard.barrel" };
  expect(matchesSearch(barrel, "barrel GARDEN")).toBe(true);
  expect(matchesSearch(barrel, "barrel siege")).toBe(false);
  expect(matchesSearch(barrel, " ")).toBe(true);
});

test("a remembered view keeps what is still known", () => {
  expect(parseView(null)).toEqual(DEFAULT_VIEW);
  expect(parseView("{broken")).toEqual(DEFAULT_VIEW);
  expect(parseView('{"order":"name","status":"gone","grouped":false}')).toEqual({ ...DEFAULT_VIEW, order: "name", grouped: false });
});
