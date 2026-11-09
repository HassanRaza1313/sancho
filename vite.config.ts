import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Relative paths let the same build run at a domain root or under a GitHub Pages /repo/ path.
export default defineConfig({ base: "./", plugins: [react()] });
