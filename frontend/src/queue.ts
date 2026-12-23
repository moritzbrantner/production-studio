// What a queue task is (#1691): a new candidate a producer made, or content the game already
// ships, submitted to be reviewed as it is (an established task).

import type { Summary, TaskState } from "./api";

export type KindFilter = "all" | "candidate" | "established";

export const KIND_FILTERS: { value: KindFilter; label: string }[] = [
  { value: "all", label: "New and established" },
  { value: "candidate", label: "New candidates" },
  { value: "established", label: "Established (shipped)" },
];

/** Whether `task` is shown under `kind`; a studio that predates the flag sends none, which is a candidate. */
export function matchesKind(task: Pick<Summary, "established">, kind: KindFilter): boolean {
  return kind === "all" || (kind === "established") === (task.established === true);
}

/** An asset ID as its group and its name inside it: `village-garden.kit.yard.barrel` is `yard.barrel` of `village-garden`. */
export function splitAsset(asset: string): { group: string; name: string; prefix: string } {
  const kit = asset.indexOf(".kit.");
  const cut = kit > 0 ? kit + ".kit.".length : Math.max(asset.lastIndexOf("/"), asset.lastIndexOf(".")) + 1;
  return { group: kit > 0 ? asset.slice(0, kit) : asset.slice(0, Math.max(cut - 1, 0)), name: asset.slice(cut), prefix: asset.slice(0, cut) };
}

export type TaskGroup<T> = { group: string; tasks: T[] };

/** Tasks of one kit or family together, groups and tasks each in the order they arrive. */
export function groupTasks<T extends { asset: string }>(tasks: readonly T[]): TaskGroup<T>[] {
  const groups = new Map<string, T[]>();
  for (const task of tasks) {
    const { group } = splitAsset(task.asset);
    groups.set(group, [...(groups.get(group) ?? []), task]);
  }
  return [...groups].map(([group, members]) => ({ group, tasks: members }));
}

/**
 * The next task to open in the queue's own order, after the open one and around the end; never the
 * open one itself. A task that has just left the queue is remembered by the place it had.
 */
export function neighbour<T extends { id: number }>(tasks: readonly T[], open: number | null, lastPlace: number, direction: 1 | -1, eligible: (task: T) => boolean): T | null {
  const place = tasks.findIndex((task) => task.id === open);
  // Without the open task in the list, its old place holds the one after it.
  const start = place >= 0 ? place + direction : direction === 1 ? lastPlace : lastPlace - 1;
  for (let i = 0; i < tasks.length; i++) {
    const task = tasks[(((start + i * direction) % tasks.length) + tasks.length) % tasks.length];
    if (task.id !== open && eligible(task)) { return task; }
  }
  return null;
}

export type StateFilter = "open" | TaskState | "all";
export type Order = "suggested" | "ready" | "newest" | "oldest" | "name";

export type QueueView = {
  status: StateFilter;
  assigned: "all" | "mine" | "unassigned";
  kind: KindFilter;
  checks: "all" | "passing" | "failing";
  order: Order;
  grouped: boolean;
};

export const DEFAULT_VIEW: QueueView = { status: "open", assigned: "all", kind: "all", checks: "all", order: "suggested", grouped: true };

export const STATE_FILTERS: { value: StateFilter; label: string }[] = [
  { value: "open", label: "To decide" },
  { value: "pending", label: "Pending" },
  { value: "in_review", label: "In review" },
  { value: "changes_requested", label: "Changes requested" },
  { value: "rejected", label: "Rejected" },
  { value: "approved", label: "Approved" },
  { value: "all", label: "Every task" },
];

export const ORDERS: { value: Order; label: string }[] = [
  { value: "suggested", label: "Mine, then oldest" },
  { value: "ready", label: "Checks pass first" },
  { value: "newest", label: "Changed last" },
  { value: "oldest", label: "Changed longest ago" },
  { value: "name", label: "Name" },
];

const VALUES: { [K in keyof QueueView]: readonly QueueView[K][] } = {
  status: STATE_FILTERS.map((each) => each.value),
  assigned: ["all", "mine", "unassigned"],
  kind: KIND_FILTERS.map((each) => each.value),
  checks: ["all", "passing", "failing"],
  order: ORDERS.map((each) => each.value),
  grouped: [true, false],
};

/** A remembered view, any part of it that is unknown replaced by the default. */
export function parseView(text: string | null): QueueView {
  let stored: Record<string, unknown> = {};
  try { const parsed: unknown = JSON.parse(text ?? "{}"); if (parsed && typeof parsed === "object") { stored = parsed as Record<string, unknown>; } } catch { /* damaged: the default */ }
  return Object.fromEntries(Object.entries(DEFAULT_VIEW).map(([key, fallback]) =>
    [key, (VALUES[key as keyof QueueView] as readonly unknown[]).includes(stored[key]) ? stored[key] : fallback])) as QueueView;
}

export function matchesState(task: Pick<Summary, "state">, status: StateFilter): boolean {
  return status === "all" || (status === "open" ? task.state === "pending" || task.state === "in_review" : task.state === status);
}

/** Every word of the search in the asset's ID, in any order; `#12` or `12` is also task 12. */
export function matchesSearch(task: Pick<Summary, "asset" | "id">, search: string): boolean {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const asset = task.asset.toLowerCase();
  return words.every((word) => asset.includes(word) || word.replace(/^#/, "") === String(task.id));
}

/** Mine in review, then unclaimed, then another reviewer's, then decided. */
function rank(task: Summary, me: string): number {
  if (task.state === "in_review") { return task.reviewer === me ? 0 : 2; }
  return task.state === "pending" ? 1 : 3;
}

/** The tasks a view shows, in its order. */
export function arrange(tasks: readonly Summary[], view: QueueView, search: string, me: string): Summary[] {
  const suggested = (a: Summary, b: Summary) => rank(a, me) - rank(b, me) || a.updated_at - b.updated_at || a.id - b.id;
  const orders: Record<Order, (a: Summary, b: Summary) => number> = {
    suggested,
    ready: (a, b) => Number(a.failed_checks > 0) - Number(b.failed_checks > 0) || suggested(a, b),
    newest: (a, b) => b.updated_at - a.updated_at || b.id - a.id,
    oldest: (a, b) => a.updated_at - b.updated_at || a.id - b.id,
    name: (a, b) => a.asset.localeCompare(b.asset, "en", { numeric: true }) || a.id - b.id,
  };
  return tasks
    .filter((task) => matchesState(task, view.status) && matchesKind(task, view.kind) && matchesSearch(task, search))
    .filter((task) => view.assigned === "all" || (view.assigned === "mine" ? task.reviewer === me : task.reviewer === null))
    .filter((task) => view.checks === "all" || (task.failed_checks > 0) === (view.checks === "failing"))
    .sort(orders[view.order]);
}
