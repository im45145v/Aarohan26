import Dexie, { type EntityTable } from "dexie";

export type LocalStar = {
  key: string;
  targetType: "event" | "sport";
  targetId: string;
  following: boolean;
  updatedAt: number;
};
export type CachedChat = {
  key: string;
  userId: string;
  channelId: string;
  value: unknown;
  updatedAt: number;
};
export type CachedTicket = {
  key: string;
  userId: string;
  registrationId: string;
  value: unknown;
  updatedAt: number;
};
export type CachedScanQueueItem = {
  key: string;
  userId: string;
  eventId: string;
  registrationId?: string;
  ticketToken?: string;
  shortCode?: string;
  gate: string;
  method: "qr" | "manual";
  scannedAt: string;
  synced: boolean;
};

class AarohanOfflineDb extends Dexie {
  stars!: EntityTable<LocalStar, "key">;
  meta!: EntityTable<{ key: string; value: string; updatedAt: number }, "key">;
  catalog!: EntityTable<{ key: string; value: unknown; updatedAt: number }, "key">;
  chat!: EntityTable<CachedChat, "key">;
  tickets!: EntityTable<CachedTicket, "key">;
  scanManifest!: EntityTable<{ key: string; userId: string; value: unknown; updatedAt: number }, "key">;
  scanQueue!: EntityTable<CachedScanQueueItem, "key">;

  constructor() {
    super("aarohan26-offline");
    this.version(1).stores({
      stars: "key, targetType, targetId, updatedAt",
      meta: "key",
      catalog: "key",
    });
    this.version(2).stores({
      stars: "key, targetType, targetId, updatedAt",
      meta: "key",
      catalog: "key",
      chat: "key, userId, channelId, updatedAt",
    });
    this.version(3).stores({
      stars: "key, targetType, targetId, updatedAt",
      meta: "key",
      catalog: "key",
      chat: "key, userId, channelId, updatedAt",
      tickets: "key, userId, registrationId, updatedAt",
      scanManifest: "key, userId, updatedAt",
      scanQueue: "key, userId, eventId, synced, scannedAt",
    });
  }
}

export const offlineDb = typeof indexedDB === "undefined" ? null : new AarohanOfflineDb();

export async function clearPrivateOfflineData(userId: string) {
  if (localStorage.getItem("aarohan26-scan-owner") === userId)
    localStorage.removeItem("aarohan26-scan-owner");
  if (!offlineDb) return;
  await offlineDb.transaction("rw", offlineDb.chat, offlineDb.scanManifest, offlineDb.scanQueue, async () => {
    await Promise.all([
      offlineDb.chat.where("userId").equals(userId).delete(),
      offlineDb.scanManifest.where("userId").equals(userId).delete(),
      offlineDb.scanQueue.where("userId").equals(userId).delete(),
    ]);
  });
}
