import { globSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

// À la construction, la compression du CSS jette `translate`, `scale` ou `rotate` quand la même règle a `transform`.
it("aucune règle ne mélange transform et translate, scale ou rotate", () => {
  const mixed = globSync("src/**/*.css").flatMap((file) => {
    const css = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    return [...css.matchAll(/([^{};]+)\{([^{}]*)\}/g)]
      .filter(
        ([, , body = ""]) =>
          /(^|[;\s])transform\s*:/.test(body) && /(^|[;\s])(translate|scale|rotate)\s*:/.test(body),
      )
      .map(([, selector = ""]) => `${file} ${selector.trim()}`);
  });
  expect(mixed).toEqual([]);
});
