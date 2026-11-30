import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  eslint: {
    // Monorepo ESLint runs separately at repository root during CI and pre-commit
    ignoreDuringBuilds: true,
  },
  // Standalone output requires OS symlink permissions; on Windows host environments, default to standard build unless explicitly requested.
  output:
    process.env.BUILD_STANDALONE === 'true' || process.platform !== 'win32'
      ? 'standalone'
      : undefined,
  outputFileTracingRoot: path.resolve(__dirname, '../../'),
  transpilePackages: ['@nyx/contracts'],
};

export default nextConfig;
