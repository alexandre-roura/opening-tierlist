import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { easeOutCubic, useCountUp } from "./useCountUp";

describe("useCountUp", () => {
  it("ease-out cubic: 0 to 1, fast then slow", () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(0.5)).toBe(0.875);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(2)).toBe(1);
  });

  it("counts from 0 up to the value", async () => {
    const { result } = renderHook(() => useCountUp(4.2, true));
    expect(result.current).toBeLessThan(4.2);
    await waitFor(() => expect(result.current).toBe(4.2), { timeout: 2000 });
  });

  it("without the reveal, shows the value at once, then follows its changes", async () => {
    const { result, rerender } = renderHook(({ v }) => useCountUp(v, false), { initialProps: { v: 3 } });
    expect(result.current).toBe(3);
    rerender({ v: 4 });
    await waitFor(() => expect(result.current).toBe(4));
  });
});
