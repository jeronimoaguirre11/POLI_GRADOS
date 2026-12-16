import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, searchForWorkspaceRoot } from "vite";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: { dedupe: ["react"] },
  server: {
    fs: { allow: [searchForWorkspaceRoot(process.cwd()), fileURLToPath(new URL("../shared/", import.meta.url))] },
    host: true,
    port: 5175,
    strictPort: true,
  },
});
