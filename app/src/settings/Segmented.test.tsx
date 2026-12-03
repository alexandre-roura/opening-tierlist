import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Segmented } from "./Segmented";

describe("Segmented", () => {
  it("one pressed", () => {
    const onChange = vi.fn();
    render(
      <Segmented
        label="Durée"
        options={[
          { value: 15, label: "15 s" },
          { value: 20, label: "20 s" },
          { value: 30, label: "30 s" },
        ]}
        value={20}
        onChange={onChange}
      />,
    );

    const group = screen.getByRole("group", { name: "Durée" });
    const pressed = within(group)
      .getAllByRole("button")
      .filter((b) => b.getAttribute("aria-pressed") === "true");
    expect(pressed.map((b) => b.textContent)).toEqual(["20 s"]);
    fireEvent.click(screen.getByRole("button", { name: "30 s" }));
    expect(onChange).toHaveBeenCalledWith(30);
  });
});
