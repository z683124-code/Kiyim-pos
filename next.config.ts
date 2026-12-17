import type { NextConfig } from 'next';
import path from 'path';

const isVercel = process.env.VERCEL === "1" || process.env.VERCEL === "true";
const isElectronBuild = process.env.BUILD_TARGET === "electron" || !isVercel;

const nextConfig: NextConfig = {
  ...(isElectronBuild ? { output: 'standalone' } : {}),
  turbopack: {
    root: path.resolve(__dirname),
  },
};

export default nextConfig;
