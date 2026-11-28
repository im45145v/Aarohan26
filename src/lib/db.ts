import mongoose from "mongoose";
import { getDatabaseEnv } from "@/lib/env";

type ConnectionCache = {
  connection: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
};
const globalCache = globalThis as typeof globalThis & { mongooseCache?: ConnectionCache };
const cache = (globalCache.mongooseCache ??= { connection: null, promise: null });

export async function connectDb() {
  if (cache.connection && mongoose.connection.readyState === 1) return cache.connection;
  if (cache.connection && mongoose.connection.readyState === 0) {
    cache.connection = null;
    cache.promise = null;
  }
  if (!cache.promise) {
    const { MONGODB_URI, MONGODB_DB } = getDatabaseEnv();
    cache.promise = mongoose.connect(MONGODB_URI, { dbName: MONGODB_DB });
  }
  try {
    cache.connection = await cache.promise;
    return cache.connection;
  } catch (error) {
    cache.promise = null;
    throw error;
  }
}
