import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string;
};

function resolveShortCommit(): string {
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    const envSha = process.env.GITHUB_SHA || process.env.APP_COMMIT;
    return envSha ? envSha.trim().slice(0, 7) : 'local';
  }
}

const appVersion = pkg.version;
const appCommit = resolveShortCommit();
const appBuiltAt = new Date().toISOString();
const appBuildId = `${appVersion}+${appCommit}`;

const versionPayload = JSON.stringify(
  {
    version: appVersion,
    commit: appCommit,
    buildId: appBuildId,
    builtAt: appBuiltAt,
  },
  null,
  2,
);

function familyHubVersionPlugin(): Plugin {
  return {
    name: 'family-hub-version-manifest',
    configureServer(server) {
      server.middlewares.use('/version.json', (_req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.end(versionPayload);
      });
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: versionPayload,
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), familyHubVersionPlugin()],
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
    __APP_COMMIT__: JSON.stringify(appCommit),
    __APP_BUILD_ID__: JSON.stringify(appBuildId),
    __APP_BUILT_AT__: JSON.stringify(appBuiltAt),
  },
  build: {
    target: 'esnext',
  },
});
