import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cwebpArgs, ffmpegArgs, localThumbArgs, makeThumbs, probeDuration, type Runner } from "./thumbs.ts";

describe("thumbs", () => {
  it("writes thumbs/<id>.webp when ffmpeg succeeds", async () => {
    const dir = await mkdtemp(join(tmpdir(), "thumbs-"));
    const runner: Runner = async (_cmd, args) => {
      await writeFile(args[args.length - 1] as string, "webp");
      return { stdout: "" };
    };
    const res = await makeThumbs([{ id: "A-OP1", videoUrl: "u", at: 47, fallback: "cover" }], dir, {
      runner,
    });
    expect(res).toEqual([{ id: "A-OP1", thumb: "thumbs/A-OP1.webp", fallback: false }]);
  });

  it("falls back to cover when ffmpeg fails", async () => {
    const dir = await mkdtemp(join(tmpdir(), "thumbs-"));
    const runner: Runner = async () => {
      throw new Error("403");
    };
    const res = await makeThumbs([{ id: "B-OP1", videoUrl: "u", at: 0, fallback: "https://cover" }], dir, {
      runner,
      retryDelay: 0,
    });
    expect(res).toEqual([{ id: "B-OP1", thumb: "https://cover", fallback: true }]);
  });

  it("reuses an existing file without calling ffmpeg", async () => {
    const dir = await mkdtemp(join(tmpdir(), "thumbs-"));
    await writeFile(join(dir, "C-OP1.webp"), "x");
    let calls = 0;
    const runner: Runner = async () => {
      calls++;
      return { stdout: "" };
    };
    await makeThumbs([{ id: "C-OP1", videoUrl: "u", at: 0, fallback: "f" }], dir, { runner });
    expect(calls).toBe(0);
  });

  it("ffmpeg args seek before input, crop square; cwebp writes the webp", () => {
    const args = ffmpegArgs("https://v/x.webm", 47, "out.png");
    expect(args.indexOf("-ss")).toBeLessThan(args.indexOf("-i"));
    expect(args.join(" ")).toContain("scale=200:200");
    expect(args.at(-1)).toBe("out.png");
    expect(cwebpArgs("out.png", "out.webp")).toEqual(["-quiet", "-q", "72", "out.png", "-o", "out.webp"]);
  });

  it("probeDuration parses ffprobe output, undefined on failure", async () => {
    expect(await probeDuration("u", async () => ({ stdout: "89.506000\n" }))).toBe(89.51);
    expect(
      await probeDuration("u", async () => {
        throw new Error("x");
      }),
    ).toBeUndefined();
  });

  it("local mirror video: one ffmpeg call, most representative frame of the 8 s highlight, libwebp", async () => {
    const dir = await mkdtemp(join(tmpdir(), "thumbs-"));
    const calls: Array<[string, string[]]> = [];
    const runner: Runner = async (cmd, args) => {
      calls.push([cmd, args]);
      await writeFile(args[args.length - 1] as string, "webp");
      return { stdout: "" };
    };
    const res = await makeThumbs(
      [{ id: "D-OP1", videoUrl: "u", at: 30, fallback: "f", localFile: "M:/media/D-OP1.webm" }],
      dir,
      { runner },
    );
    expect(res).toEqual([{ id: "D-OP1", thumb: "thumbs/D-OP1.webp", fallback: false }]);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.[1]).toEqual(localThumbArgs("M:/media/D-OP1.webm", 30, join(dir, "D-OP1.webp")));
  });

  it("localThumbArgs seeks to the highlight, reads 8 s, picks a thumbnail frame", () => {
    const args = localThumbArgs("in.webm", 42, "out.webp");
    expect(args.indexOf("-ss")).toBeLessThan(args.indexOf("-i"));
    expect(args[args.indexOf("-ss") + 1]).toBe("42");
    expect(args[args.indexOf("-t") + 1]).toBe("8");
    expect(args.join(" ")).toContain("thumbnail=120,crop='min(iw,ih)':'min(iw,ih)',scale=200:200");
    expect(args.join(" ")).toContain("-c:v libwebp");
    expect(args.at(-1)).toBe("out.webp");
  });
});
