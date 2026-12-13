import { preloadVideo } from "./preload";

describe("preloadVideo", () => {
  it("loads the opening in a <video> that never enters the document, then seeks to its start", () => {
    const made: HTMLVideoElement[] = [];
    const create = document.createElement.bind(document);
    const spy = vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      const el = create(tag);
      if (el instanceof HTMLVideoElement) made.push(el);
      return el;
    });
    const dispose = preloadVideo("/media/a.webm", (d) => Math.min(45, d));
    spy.mockRestore();
    const v = made[0];
    if (!v) throw new Error("no video");
    expect(v.isConnected).toBe(false);
    expect(document.querySelectorAll("video")).toHaveLength(0);
    expect(v.muted).toBe(true);
    expect(v.preload).toBe("auto");
    expect(v.getAttribute("src")).toBe("/media/a.webm");
    Object.defineProperty(v, "duration", { value: 30, configurable: true });
    v.dispatchEvent(new Event("loadedmetadata"));
    expect(v.currentTime).toBe(30);
    dispose();
    expect(v.hasAttribute("src")).toBe(false);
  });
});
