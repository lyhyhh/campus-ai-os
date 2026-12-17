import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["unpdf", "mammoth", "xlsx", "jszip"],
  // 开发服务器默认只放行 localhost。用 127.0.0.1 打开时，热更新资源会被拦下，页面停在服务端壳上。
  allowedDevOrigins: ["127.0.0.1"],
};

export default nextConfig;
