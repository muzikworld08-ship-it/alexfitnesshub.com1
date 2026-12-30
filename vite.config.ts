import { defineConfig, Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

function buildMetadataPlugin(): Plugin {
  const commit = (process.env.RENDER_GIT_COMMIT || process.env.GIT_COMMIT || "").slice(0, 7) || "local";
  let buildId = "dev-local";
  const builtAt = new Date().toISOString();

  return {
    name: "afh-build-metadata-plugin",
    configResolved(config) {
      buildId =
        config.command === "serve"
          ? "dev-local"
          : Date.now().toString(36) + (commit && commit !== "local" ? `-${commit}` : "");
    },
    transformIndexHtml(html) {
      return html.replace(/__BUILD_ID__/g, buildId);
    },
    generateBundle(_options, bundle) {
      const metadata = {
        buildId,
        commit,
        builtAt,
        deploymentId: buildId,
        commitHash: commit,
        buildTimestamp: builtAt
      };
      this.emitFile({
        type: "asset",
        fileName: "build-metadata.json",
        source: JSON.stringify(metadata, null, 2)
      });
      this.emitFile({
        type: "asset",
        fileName: "commit.txt",
        source: commit
      });

      const precacheUrls = new Set<string>([
        "/",
        "/index.html",
        "/manifest.json",
        "/offline.html",
        "/favicon.png",
        "/apple-touch-icon.png",
        "/icons/icon-192.png",
        "/icons/icon-512.png"
      ]);
      for (const fileName of Object.keys(bundle)) {
        if (/\.(js|mjs|css|woff2?|ttf|png|jpg|jpeg|svg|webp|ico)$/i.test(fileName)) {
          precacheUrls.add("/" + fileName.replace(/^\/+/, ""));
        }
      }
      this.emitFile({
        type: "asset",
        fileName: "offline-precache.json",
        source: JSON.stringify(
          {
            version: buildId,
            urls: Array.from(precacheUrls)
          },
          null,
          2
        )
      });
    }
  };
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    buildMetadataPlugin()
  ],
  server: {
    port: 3000,
    host: "0.0.0.0",
    allowedHosts: true,
    watch: {
      ignored: [
        "**/src/data/program_schedule_overrides.json",
        "**/src/data/*.json.tmp"
      ]
    }
  },
  build: {
    outDir: "dist",
    assetsDir: "static",
    emptyOutDir: true,
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return;
          if (/[\\/]node_modules[\\/](react|react-dom|scheduler|react-is)[\\/]/.test(id)) {
            return "vendor-react";
          }
          if (/[\\/]node_modules[\\/](@firebase[\\/]firestore|firebase[\\/]firestore|@firebase[\\/]webchannel-wrapper)[\\/]/.test(id)) {
            return "vendor-firebase-firestore";
          }
          if (/[\\/]node_modules[\\/](@firebase[\\/]storage|firebase[\\/]storage)[\\/]/.test(id)) {
            return "vendor-firebase-storage";
          }
          if (/[\\/]node_modules[\\/](@firebase[\\/]messaging|firebase[\\/]messaging|@firebase[\\/]installations)[\\/]/.test(id)) {
            return "vendor-firebase-messaging";
          }
          if (/[\\/]node_modules[\\/](firebase|@firebase)[\\/]/.test(id)) {
            return "vendor-firebase";
          }
          if (/[\\/]node_modules[\\/](motion|framer-motion)[\\/]/.test(id)) {
            return "vendor-motion";
          }
          if (/[\\/]node_modules[\\/]lucide-react[\\/]/.test(id)) {
            return "vendor-icons";
          }
          if (/[\\/]node_modules[\\/]@google[\\/]genai[\\/]/.test(id)) {
            return "vendor-ai";
          }
          if (/[\\/]node_modules[\\/]pdf-lib[\\/]/.test(id)) {
            return "vendor-pdf";
          }
        }
      }
    }
  }
});
