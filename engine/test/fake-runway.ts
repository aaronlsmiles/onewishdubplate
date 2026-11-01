import { TaskFailedError, TaskTimedOutError } from "@runwayml/sdk";
import type { ImageToVideoBody, PendingTask, RunwayClient, SucceededTask, WaitOptions } from "../src/runway.ts";

/** What the fake does for one create() call. */
export type Outcome =
  | { kind: "ok"; output: string[]; cost?: number; estimated?: number }
  | { kind: "failed"; failure: string; failureCode?: string; cost: number }
  | { kind: "cancelled"; cost: number }
  | { kind: "timeout" }
  | { kind: "poll-error"; error: Error }
  | { kind: "submit-error"; error: Error };

export interface FakeRunway extends RunwayClient {
  creates: { body: ImageToVideoBody; options: { maxRetries?: number } | undefined }[];
  waits: (WaitOptions | undefined)[];
}

const AT = "2026-11-02T10:00:00.000Z";

/** A Runway client that plays the given outcomes in order; throws if asked for more. Errors are the SDK's own classes. */
export function fakeRunway(outcomes: Outcome[]): FakeRunway {
  const queue = [...outcomes];
  const creates: FakeRunway["creates"] = [];
  const waits: FakeRunway["waits"] = [];
  let n = 0;
  return {
    creates,
    waits,
    imageToVideo: {
      create(body, options) {
        creates.push({ body, options });
        const o = queue.shift();
        if (!o) throw new Error("fake runway: no outcome left");
        n += 1;
        const id = `task-${n}`;
        const created =
          o.kind === "submit-error"
            ? Promise.reject(o.error)
            : Promise.resolve({ id, estimatedCost: { credits: o.kind === "ok" ? (o.estimated ?? o.cost ?? 0) : 0 } });
        created.catch(() => {});
        const wait = async (options?: WaitOptions): Promise<SucceededTask> => {
          waits.push(options);
          await created;
          switch (o.kind) {
            case "ok":
              return { id, status: "SUCCEEDED", output: o.output, ...(o.cost === undefined ? {} : { cost: { credits: o.cost } }) };
            case "failed":
              throw new TaskFailedError({
                id, createdAt: AT, status: "FAILED", failure: o.failure,
                ...(o.failureCode === undefined ? {} : { failureCode: o.failureCode }),
                cost: { credits: o.cost },
              });
            case "cancelled":
              throw new TaskFailedError({ id, createdAt: AT, status: "CANCELLED", cost: { credits: o.cost } });
            case "timeout":
              throw new TaskTimedOutError({ id, createdAt: AT, status: "RUNNING", progress: 0.5, estimatedCost: { credits: 24 } });
            case "poll-error":
              throw o.error;
            default:
              throw new Error("unreachable");
          }
        };
        return Object.assign(created, { waitForTaskOutput: wait }) as PendingTask;
      },
    },
  };
}

/** A data: URL of the given bytes (Node's fetch reads data: URLs, so downloads run with no network). */
export function dataUrl(bytes: Buffer, mime = "video/mp4"): string {
  return `data:${mime};base64,${bytes.toString("base64")}`;
}
