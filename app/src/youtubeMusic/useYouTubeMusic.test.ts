import { describe, expect, it } from "vitest";
import { YouTubeError } from "./api";
import { AuthError } from "./auth";
import { errorText, resultText } from "./useYouTubeMusic";

describe("texts", () => {
  it("result", () => {
    expect(resultText({ playlistId: "p", added: 3, removed: 1, missing: 0 })).toBe(
      "Playlist à jour : 3 ajoutés, 1 retiré",
    );
    expect(resultText({ playlistId: "p", added: 0, removed: 0, missing: 2 })).toBe(
      "Playlist déjà à jour (2 openings sans vidéo YouTube)",
    );
  });

  it("errors", () => {
    expect(errorText(new AuthError("denied"))).toBe("Connexion Google annulée");
    expect(errorText(new YouTubeError(403, "quotaExceeded"))).toBe(
      "Quota YouTube du jour atteint, reprendre demain",
    );
    expect(errorText(new YouTubeError(401, "authError"))).toBe("Connexion Google expirée, recommencer");
    expect(errorText(new Error("x"))).toBe("Échec de la synchronisation");
  });
});
