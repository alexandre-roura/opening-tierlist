import { keyAt } from "./order";

describe("keyAt", () => {
  it("inserts between neighbours", () => {
    const first = keyAt([], 0);
    const k = [first];
    expect(keyAt(k, 0) < first).toBe(true);
    expect(keyAt(k, 1) > first).toBe(true);
  });

  it("keeps order when inserting in the middle of three keys", () => {
    let keys: string[] = [];
    for (let i = 0; i < 3; i++) keys.push(keyAt(keys, keys.length));
    const mid = keyAt(keys, 1);
    keys = [keys[0] as string, mid, keys[1] as string, keys[2] as string];
    expect([...keys].sort()).toEqual(keys);
  });
});
