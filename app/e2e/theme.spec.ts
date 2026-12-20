import { expect, test } from "@playwright/test";

const theme = () => document.documentElement.dataset.theme;

test("le bouton change de thème, l'encre passe, le choix survit au rechargement @desktop @mobile", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("parametres");
  const button = page.getByRole("button", { name: "Thème sombre" });
  expect(await page.evaluate(theme)).toBe("light");
  await button.click();
  // Pendant la bascule, la nouvelle page porte une seule animation de découpe ; après, plus rien ne reste.
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document.getAnimations().filter((a) => (a.effect as KeyframeEffect).getKeyframes().length > 20)
            .length,
      ),
    )
    .toBe(1);
  await expect(page.locator("html")).not.toHaveAttribute("data-switching");
  expect(await page.evaluate(theme)).toBe("dark");
  await page.reload();
  expect(await page.evaluate(theme)).toBe("dark");
  await expect(button).toHaveAttribute("aria-pressed", "true");
  expect(errors).toEqual([]);
});

test.describe("appareil réglé en sombre", () => {
  test.use({ colorScheme: "dark" });
  test("l'app s'ouvre en sombre @desktop", async ({ page }) => {
    await page.goto("liste");
    expect(await page.evaluate(theme)).toBe("dark");
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#151411");
  });
});

test("deux clics de suite reviennent au départ sans rien laisser @desktop", async ({ page }) => {
  await page.goto("parametres");
  const button = page.getByRole("button", { name: "Thème sombre" });
  await button.click();
  await button.click();
  await expect(page.locator("html")).not.toHaveAttribute("data-switching");
  expect(await page.evaluate(theme)).toBe("light");
});
