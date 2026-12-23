import { expect, test } from "bun:test";
import { complete, type Task } from "./api";

test("a manifest without technical checks or a review configuration reads as empty ones", () => {
  const bare = { id: 1, revisions: [{ number: 1, manifest: { asset: "a" } }] } as unknown as Task;
  expect(complete(bare).revisions[0].manifest).toMatchObject({ asset: "a", technical: [], review_config: {} });
  const checks = [{ name: "lod-order", status: "pass" as const }];
  const full = { id: 1, revisions: [{ number: 1, manifest: { asset: "a", technical: checks, review_config: { cameras: ["orbit"] } } }] } as unknown as Task;
  expect(complete(full).revisions[0].manifest).toMatchObject({ technical: checks, review_config: { cameras: ["orbit"] } });
});
