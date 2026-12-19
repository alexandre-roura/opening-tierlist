import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SettingsPage } from "../settings/SettingsPage";
import { savedText } from "./AutosaveRows";

afterEach(() => void vi.unstubAllGlobals());

const page = () =>
  render(
    <MemoryRouter>
      <SettingsPage />
    </MemoryRouter>,
  );

describe("AutosaveRows", () => {
  it("nothing in a browser without the API, the manual export stays", async () => {
    page();
    await screen.findByText("S, A, B, C, D");
    expect(screen.queryByText(/Sauvegarde automatique/)).toBeNull();
    expect(screen.getByRole("button", { name: "Exporter" })).toBeInTheDocument();
  });

  it("offers a new or an existing file", async () => {
    vi.stubGlobal("showSaveFilePicker", () => {});
    page();
    expect(await screen.findByText("Sauvegarde automatique")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Nouveau fichier" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Fichier existant" })).toBeInTheDocument();
  });
});

describe("savedText", () => {
  const now = new Date(2026, 11, 19, 22, 0);
  const at = (y: number, m: number, d: number) => new Date(y, m, d, 21, 4).toISOString();

  it("the time today, the date before", () => {
    expect(savedText(at(2026, 11, 19), false, now)).toBe("Enregistré à 21:04");
    expect(savedText(at(2026, 11, 18), false, now)).toBe("Enregistré le 18 déc. à 21:04");
    expect(savedText(at(2025, 11, 18), false, now)).toBe("Enregistré le 18 déc. 2025 à 21:04");
    expect(savedText(at(2026, 11, 18), true, now)).toBe("Dernière sauvegarde le 18 déc. à 21:04");
    expect(savedText(null, false, now)).toBe("Jamais enregistré");
  });
});
