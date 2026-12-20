import { copyFileSync } from "node:fs";
import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig, type Plugin } from "vitest/config";

const BASE = "/opening-tierlist/";

// GitHub Pages sert 404.html pour les routes inconnues : on y copie l'app.
const spaFallback = (): Plugin => {
  let outDir = "dist";
  return {
    name: "spa-404-fallback",
    apply: "build",
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      copyFileSync(resolve(outDir, "index.html"), resolve(outDir, "404.html"));
    },
  };
};

export default defineConfig({
  base: BASE,
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      // Enregistré dans main.tsx : une nouvelle version recharge la page dès qu'elle prend la main.
      injectRegister: false,
      manifest: {
        name: "Tier list Openings",
        short_name: "Openings",
        lang: "fr",
        start_url: BASE,
        scope: BASE,
        display: "standalone",
        background_color: "#f4f3f1",
        theme_color: "#f4f3f1",
        icons: [
          { src: "pwa-192x192.png", sizes: "192x192", type: "image/png" },
          { src: "pwa-512x512.png", sizes: "512x512", type: "image/png" },
          {
            src: "maskable-icon-512x512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,woff2,svg,png,ico,json}"],
        navigateFallback: "index.html",
        skipWaiting: true,
        clientsClaim: true,
      },
      devOptions: { enabled: false },
    }),
    spaFallback(),
  ],
  // Le catalogue a son propre fichier : avec le code, il dépassait les 2 Mio que le service worker accepte.
  build: {
    rolldownOptions: { output: { codeSplitting: { groups: [{ name: "catalog", test: /catalog\.json$/ }] } } },
  },
  server: { fs: { allow: [".."] } },
  css: { modules: { localsConvention: "camelCaseOnly" } },
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: ["./test/setup.ts"],
    exclude: ["e2e/**", "node_modules/**"],
  },
});
