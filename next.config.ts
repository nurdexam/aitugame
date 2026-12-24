import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  // Чтобы друзья могли открыть dev-сборку по IP в локальной сети и по ссылке cloudflared.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.*.*.*", "*.trycloudflare.com"],
};

export default nextConfig;
