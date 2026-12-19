import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../db/db";
import { useUi } from "../state/ui";
import { ReportButton } from "./ReportButton";

beforeEach(async () => {
  await db.delete();
  await db.open();
  useUi.setState({ toast: null });
});

const trigger = () => screen.getByRole("button", { name: /Signaler|Modifier le signalement/ });
const choice = (name: string) => screen.getByRole("menuitemcheckbox", { name });

describe("ReportButton", () => {
  it("one choice reports with the file playing, and closes; the toast takes it back", async () => {
    render(<ReportButton themeId="a" source={() => "youtube:x"} />);
    fireEvent.click(trigger());
    expect(choice("Mauvaise vidéo")).toHaveFocus();
    fireEvent.click(choice("Mauvaise version"));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger()).toHaveFocus();
    await waitFor(() => expect(useUi.getState().toast?.text).toBe("Version signalée"));
    expect(await db.reports.toArray()).toMatchObject([
      { themeId: "a", type: "version", auto: false, source: "youtube:x" },
    ]);
    await waitFor(() => expect(trigger()).toHaveAccessibleName("Modifier le signalement"));
    await useUi.getState().toast?.onUndo?.();
    await waitFor(() => expect(trigger()).toHaveAccessibleName("Signaler"));
  });

  it("choosing a checked type takes it back", async () => {
    await db.reports.put({ themeId: "a", type: "clip", at: 1, auto: true });
    render(<ReportButton themeId="a" source={() => undefined} />);
    await waitFor(() => expect(trigger()).toHaveAccessibleName("Modifier le signalement"));
    fireEvent.click(trigger());
    expect(choice("Mauvais extrait")).toHaveAttribute("aria-checked", "true");
    expect(choice("Mauvaise vidéo")).toHaveAttribute("aria-checked", "false");
    fireEvent.click(choice("Mauvais extrait"));
    await waitFor(() => expect(useUi.getState().toast?.text).toBe("Signalement retiré"));
    expect(await db.reports.count()).toBe(0);
  });

  it("arrows move, Escape and a press outside close; gestures never reach the video", () => {
    const onHold = vi.fn();
    const onVideo = vi.fn();
    render(
      // biome-ignore lint/a11y/noStaticElementInteractions: l'écran du lecteur
      // biome-ignore lint/a11y/useKeyWithClickEvents: idem
      <div onClick={onVideo} onPointerDown={onVideo}>
        <ReportButton themeId="a" source={() => undefined} onHold={onHold} />
      </div>,
    );
    fireEvent.pointerDown(trigger());
    fireEvent.click(trigger());
    expect(onHold).toHaveBeenLastCalledWith(true);
    const menu = screen.getByRole("menu");
    fireEvent.keyDown(menu, { key: "ArrowUp" });
    expect(choice("Mauvais extrait")).toHaveFocus();
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(choice("Mauvaise vidéo")).toHaveFocus();
    fireEvent.keyDown(menu, { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger()).toHaveFocus();
    expect(onHold).toHaveBeenLastCalledWith(false);
    expect(onVideo).not.toHaveBeenCalled();

    fireEvent.click(trigger());
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
});
