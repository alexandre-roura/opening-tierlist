import { expect, type Page, test } from "@playwright/test";

// The system's file picker cannot be driven: a real file of the browser's private file system (OPFS) stands in. Its
// handle is stored in IndexedDB and written with createWritable like a file of the disk. Only the permission, which
// OPFS always grants, is simulated: `e2e-permission` in localStorage.
const FILE = "sauvegarde.json";

async function setup(page: Page) {
  await page.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort());
  await page.addInitScript((name) => {
    const file = async (create: boolean) =>
      (await navigator.storage.getDirectory()).getFileHandle(name, { create });
    const proto = FileSystemHandle.prototype as unknown as Record<string, unknown>;
    proto.queryPermission = async () => localStorage.getItem("e2e-permission") ?? "granted";
    proto.requestPermission = async () => {
      if (!navigator.userActivation.isActive) throw new DOMException("no gesture", "SecurityError");
      localStorage.removeItem("e2e-permission");
      return "granted";
    };
    Object.assign(window, {
      showSaveFilePicker: () => file(true),
      showOpenFilePicker: async () => [await file(false)],
    });
  }, FILE);
}

type Saved = { placements: { themeId: string; tier: string }[]; exportedAt: string } & Record<
  string,
  unknown
>;

const readFile = (page: Page) =>
  page.evaluate(async (name) => {
    const dir = await navigator.storage.getDirectory();
    return (await (await dir.getFileHandle(name)).getFile()).text();
  }, FILE);
const writeFile = (page: Page, text: string) =>
  page.evaluate(
    async ([name, content]) => {
      const dir = await navigator.storage.getDirectory();
      const w = await (await dir.getFileHandle(name as string, { create: true })).createWritable();
      await w.write(content as string);
      await w.close();
    },
    [FILE, text],
  );
const saved = async (page: Page) => JSON.parse((await readFile(page)) || "{}") as Partial<Saved>;
const tiersInFile = async (page: Page) => (await saved(page)).placements?.map((p) => p.tier).sort();

const row = (page: Page, text: string | RegExp) => page.getByText(text, { exact: true });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const toast = (page: Page) => page.locator('[role="status"]:not([id^="DndLiveRegion"])');
const settingsLink = (page: Page) => page.getByRole("link", { name: /^Paramètres/ });
const PAUSED = /sauvegarde en pause/;

async function rankTo(page: Page, key: string, tier: string, count: number) {
  await page.keyboard.press(key);
  await expect(page.locator(`[data-tier="${tier}"] [data-theme-id]`)).toHaveCount(count);
}
async function openGame(page: Page) {
  await page.goto("partie?mute");
  await expect(page.locator("[data-drag-handle] h1")).toBeVisible();
}
/** Chosen with `n` openings ranked in S. */
async function startWith(page: Page, n: number) {
  await setup(page);
  await openGame(page);
  for (let i = 1; i <= n; i++) await rankTo(page, "1", "S", i);
  await page.goto("parametres");
  await button(page, "Nouveau fichier").click();
  await expect(page.getByText(/^Enregistré à /)).toBeVisible();
}

test.describe("desktop", { tag: "@desktop" }, () => {
  test("saves after each change, resumes after a reload, the import reads the file", async ({ page }) => {
    await startWith(page, 1);
    await expect(row(page, FILE)).toBeVisible();
    expect(await tiersInFile(page)).toEqual(["S"]);

    await openGame(page);
    await rankTo(page, "2", "A", 1);
    await rankTo(page, "3", "B", 1);
    await expect.poll(() => tiersInFile(page)).toEqual(["A", "B", "S"]);
    // A change of another table, through the same watch.
    await page.goto("parametres");
    await button(page, "15 s").click();
    await expect.poll(async () => JSON.stringify((await saved(page)).settings)).toContain('"clipLen"');

    // The last change leaves with the page: saved at the next launch at the latest.
    await button(page, "20 s").click();
    await expect(button(page, "20 s")).toHaveAttribute("aria-pressed", "true");
    await page.reload();
    await expect.poll(async () => JSON.stringify((await saved(page)).settings)).toContain("20");
    await expect(page.getByText(/^Enregistré à /)).toBeVisible();

    // The manual export has the same fields, and nothing of the autosave.
    const [download] = await Promise.all([page.waitForEvent("download"), button(page, "Exporter").click()]);
    const chunks: Buffer[] = [];
    for await (const c of await download.createReadStream()) chunks.push(c as Buffer);
    const manual = JSON.parse(Buffer.concat(chunks).toString()) as Saved;
    const auto = (await saved(page)) as Saved;
    expect({ ...auto, exportedAt: "" }).toEqual({ ...manual, exportedAt: "" });

    await page
      .locator('input[type="file"]')
      .setInputFiles({ name: FILE, mimeType: "application/json", buffer: Buffer.from(await readFile(page)) });
    await button(page, "Remplacer").click();
    await expect(toast(page)).toContainText("Sauvegarde importée");
  });

  test("permission to give again: paused, visible in the menu, one click resumes", async ({ page }) => {
    await startWith(page, 1);
    await page.evaluate(() => localStorage.setItem("e2e-permission", "prompt"));
    await openGame(page);
    await expect(settingsLink(page)).toHaveAccessibleName(PAUSED);
    await rankTo(page, "2", "A", 1);
    await settingsLink(page).click();
    await expect(row(page, "Sauvegarde automatique en pause")).toBeVisible();
    await expect(page.getByText(/^Dernière sauvegarde à /)).toBeVisible();
    await page.waitForTimeout(2500);
    expect(await tiersInFile(page)).toEqual(["S"]);

    await button(page, "Reprendre").press("Enter");
    await expect(row(page, "Sauvegarde automatique")).toBeVisible();
    await expect(settingsLink(page)).not.toHaveAccessibleName(PAUSED);
    await expect(button(page, "Arrêter")).toBeFocused();
    expect(await tiersInFile(page)).toEqual(["A", "S"]);
  });

  test("an emptied tier list does not replace the file; Annuler resumes by itself", async ({ page }) => {
    await startWith(page, 3);
    await button(page, "Tout effacer").click();
    await expect(row(page, "Openings classés : 3 dans le fichier, 0 ici")).toBeVisible();
    expect(await tiersInFile(page)).toEqual(["S", "S", "S"]);
    await toast(page).getByRole("button", { name: "Annuler" }).click();
    await expect(row(page, "Sauvegarde automatique")).toBeVisible();

    await button(page, "Tout effacer").click();
    await button(page, "Remplacer le fichier").click();
    await expect(row(page, "Sauvegarde automatique")).toBeVisible();
    expect(await tiersInFile(page)).toEqual([]);
  });

  test("an existing fuller file is kept and can be imported; another kind of file is refused", async ({
    page,
  }) => {
    await startWith(page, 3);
    const full = await readFile(page);
    await button(page, "Arrêter").click();
    await expect(button(page, "Nouveau fichier")).toBeVisible();
    await button(page, "Tout effacer").click();
    await page.waitForTimeout(2500);
    expect(await readFile(page)).toBe(full);

    await writeFile(page, "autre chose");
    await button(page, "Fichier existant").click();
    await expect(toast(page)).toContainText("Fichier non reconnu");
    await expect(button(page, "Arrêter")).toHaveCount(0);
    expect(await readFile(page)).toBe("autre chose");

    await writeFile(page, full);
    await button(page, "Fichier existant").click();
    await button(page, "Importer le fichier").click();
    await expect(toast(page)).toContainText("Sauvegarde importée");
    await expect(row(page, "Sauvegarde automatique")).toBeVisible();
    expect(await tiersInFile(page)).toEqual(["S", "S", "S"]);
  });

  test("deleted file: said so, and another one can be chosen", async ({ page }) => {
    await startWith(page, 1);
    await page.evaluate(async (name) => (await navigator.storage.getDirectory()).removeEntry(name), FILE);
    await button(page, "15 s").click();
    await expect(row(page, "Fichier introuvable")).toBeVisible();
    await button(page, "Nouveau fichier").click();
    await expect(row(page, "Sauvegarde automatique")).toBeVisible();
    expect(await tiersInFile(page)).toEqual(["S"]);
  });

  test("full disk: the good file stays, the pause is shown, then it recovers", async ({ page }) => {
    await startWith(page, 1);
    const good = await readFile(page);
    await page.evaluate(() => {
      const proto = FileSystemWritableFileStream.prototype;
      const close = proto.close;
      proto.close = () => Promise.reject(new DOMException("full", "QuotaExceededError"));
      Object.assign(window, { repair: () => Object.assign(proto, { close }) });
    });
    await button(page, "15 s").click();
    await expect(row(page, "Enregistrement impossible")).toBeVisible({ timeout: 10_000 });
    expect(await readFile(page)).toBe(good);
    await page.evaluate(() => (window as unknown as { repair(): void }).repair());
    await button(page, "Réessayer").click();
    await expect(row(page, "Sauvegarde automatique")).toBeVisible();
    expect(await readFile(page)).not.toBe(good);
  });

  test("two tabs: both changes end up in the file", async ({ page, context }) => {
    await startWith(page, 1);
    const other = await context.newPage();
    await setup(other);
    await openGame(other);
    await rankTo(other, "2", "A", 1);
    await button(page, "15 s").click();
    await expect.poll(() => tiersInFile(page)).toEqual(["A", "S"]);
    await expect.poll(async () => JSON.stringify((await saved(page)).settings)).toContain("15");
    for (const p of [page, other]) await expect(settingsLink(p)).not.toHaveAccessibleName(PAUSED);

    // Stopped in one tab, stopped in both.
    await button(page, "Arrêter").click();
    const before = await readFile(page);
    await rankTo(other, "3", "B", 1);
    await other.waitForTimeout(2500);
    expect(await readFile(page)).toBe(before);
  });
});

test.describe("mobile", { tag: "@mobile" }, () => {
  test("no automatic backup on a phone, the export stays", async ({ page }) => {
    await page.goto("parametres");
    await expect(button(page, "Exporter")).toBeVisible();
    await expect(page.getByText("S, A, B, C, D")).toBeVisible();
    await expect(page.getByText(/Sauvegarde automatique/)).toHaveCount(0);
  });
});
