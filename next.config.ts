import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  // Чтобы друзья из локальной сети могли открыть dev-сборку по IP.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.*.*.*"],
};

export default nextConfig;
