import { createDb } from "@ima-jin/db/server";
import * as schema from "./schema";

type Database = ReturnType<typeof createDb<typeof schema>>;
let database: Database | undefined;

// Route discovery and client type imports must not require runtime credentials.
// The shared package still owns URL resolution and the process pool.
export const db = new Proxy({} as Database, {
  get(_target, property) {
    database ??= createDb(schema, { url: process.env.DATABASE_URL!, allocation: 1 });
    const value = Reflect.get(database, property, database);
    return typeof value === "function" ? value.bind(database) : value;
  },
});
export * from "./schema";
