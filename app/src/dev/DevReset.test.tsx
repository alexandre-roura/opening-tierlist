import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../db/db";
import { DevReset } from "./DevReset";

beforeEach(async () => {
  await db.delete();
  await db.open();
});
afterEach(() => vi.unstubAllGlobals());

describe("DevReset", () => {
  it("cancel keeps data", async () => {
    await db.placements.put({
      themeId: "a",
      tier: "A",
      order: "a1",
      snapshot: { song: "s", anime: "n", thumb: "" },
    });
    const confirm = vi.fn(() => false);
    vi.stubGlobal("confirm", confirm);

    render(<DevReset />);
    await userEvent.click(screen.getByRole("button", { name: "Réinitialiser (dev)" }));

    expect(confirm).toHaveBeenCalledWith("Effacer toute la progression locale ?");
    expect(await db.placements.count()).toBe(1);
  });
});
