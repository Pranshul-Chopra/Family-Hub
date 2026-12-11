import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const require = createRequire(import.meta.url);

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
      // input-switch-polyfill fetches ./input-switch-polyfill.css via import.meta.resolve at runtime.
      this.emitFile({
        type: 'asset',
        fileName: 'assets/input-switch-polyfill.css',
        source: readFileSync(
          require.resolve('input-switch-polyfill/input-switch-polyfill.css'),
          'utf8',
        ),
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), familyHubVersionPlugin()],
  optimizeDeps: {
    exclude: ['input-switch-polyfill'],
  },
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
    __APP_COMMIT__: JSON.stringify(appCommit),
    __APP_BUILD_ID__: JSON.stringify(appBuildId),
    __APP_BUILT_AT__: JSON.stringify(appBuiltAt),
  },
  build: {
    target: 'esnext',
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'firebase-firestore',
              test: /node_modules[\\/]@firebase[\\/]firestore/,
              priority: 40,
            },
            {
              name: 'firebase-vendor',
              test: /node_modules[\\/](?:firebase|@firebase)/,
              priority: 30,
            },
            {
              name: 'react-vendor',
              test: /node_modules[\\/](?:react|react-dom|scheduler)/,
              priority: 20,
            },
          ],
        },
      },
    },
  },
});
