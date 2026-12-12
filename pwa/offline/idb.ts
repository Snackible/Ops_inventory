import { openDB, type DBSchema, type IDBPDatabase } from "idb";

export interface QueuedRequest {
  id: string; // = the Idempotency-Key, also the primary key
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string | null; // JSON string, or null
  createdAt: number;
  label: string; // shown in the pending UI
  error?: string; // set when the server permanently rejected it — needs a human
}

interface OpsDB extends DBSchema {
  queue: { key: string; value: QueuedRequest };
}

let dbp: Promise<IDBPDatabase<OpsDB>> | null = null;
function db() {
  if (!dbp) {
    dbp = openDB<OpsDB>("ops-inventory", 1, {
      upgrade(d) {
        d.createObjectStore("queue", { keyPath: "id" });
      },
    });
  }
  return dbp;
}

export async function qAdd(r: QueuedRequest) {
  await (await db()).put("queue", r);
}
export async function qAll(): Promise<QueuedRequest[]> {
  return (await db()).getAll("queue");
}
export async function qGet(id: string): Promise<QueuedRequest | undefined> {
  return (await db()).get("queue", id);
}
export async function qDel(id: string) {
  await (await db()).delete("queue", id);
}
