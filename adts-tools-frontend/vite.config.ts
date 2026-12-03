import { defineConfig } from "vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";

// https://vite.dev/config/
export default defineConfig({
  base: '/logger-dev',
  plugins: [
    tailwindcss(),
    react(),
    babel({ presets: [reactCompilerPreset()] }),
  ],
  server: {
    port: 6786,
    host: "0.0.0.0",
    allowedHosts: ["plane.pharynxai.in","192.168.10.56", "127.0.0.1", "localhost"],
  },
  preview: {
    port: 6786,
    host: "0.0.0.0",
    allowedHosts: ["192.168.10.56","plane.pharynxai.in", "127.0.0.1", "localhost"],
  }
});
