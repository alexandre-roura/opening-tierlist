import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { usePageTitle } from "./usePageTitle";

describe("usePageTitle", () => {
  it("suffixes the page title with the app name", () => {
    renderHook(() => usePageTitle("Critères"));
    expect(document.title).toBe("Critères · Openings");
  });

  it("null gives the app name alone", () => {
    document.title = "x";
    renderHook(() => usePageTitle(null));
    expect(document.title).toBe("Openings");
  });
});
