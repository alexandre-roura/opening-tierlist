import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/db";
import { readSettings, type Settings } from "./settings";

export function useSettings(): Settings | undefined {
  return useLiveQuery(async () => readSettings(await db.settings.toArray()));
}
