import { defineConfig, minimal2023Preset } from "@vite-pwa/assets-generator/config";

export default defineConfig({
  headLinkOptions: { preset: "2023" },
  preset: {
    ...minimal2023Preset,
    transparent: { ...minimal2023Preset.transparent, sizes: [192, 512], favicons: [] },
    maskable: { ...minimal2023Preset.maskable, resizeOptions: { background: "#f4f3f1" } },
    apple: { ...minimal2023Preset.apple, resizeOptions: { background: "#f4f3f1" } },
  },
  images: ["public/icon.svg"],
});
