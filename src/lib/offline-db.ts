import Dexie, { type EntityTable } from "dexie";

export type LocalStar = {
  key: string;
  targetType: "event" | "sport";
  targetId: string;
  following: boolean;
  updatedAt: number;
};

class AarohanOfflineDb extends Dexie {
  stars!: EntityTable<LocalStar, "key">;
  meta!: EntityTable<{ key: string; value: string; updatedAt: number }, "key">;
  catalog!: EntityTable<{ key: string; value: unknown; updatedAt: number }, "key">;

  constructor() {
    super("aarohan26-offline");
    this.version(1).stores({
      stars: "key, targetType, targetId, updatedAt",
      meta: "key",
      catalog: "key",
    });
  }
}

export const offlineDb = typeof indexedDB === "undefined" ? null : new AarohanOfflineDb();
