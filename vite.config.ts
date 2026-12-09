import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';
import {buildZipBuffer, collectDirectoryEntries} from './server/zipArchive';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
        ],
        manifest: {
          id: '/',
          name: 'Aston Inn Mataram - Dashboard',
          short_name: 'AIM Dash',
          description:
            'Aston Inn Mataram - Dashboard dengan pemantauan koneksi real-time, penerjemah suara, Signage, TV Fleet, dan Remote Desk.',
          theme_color: '#081428',
          background_color: '#081428',
          display: 'standalone',
          orientation: 'portrait-primary',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          globIgnores: ['downloads/**'],
          navigateFallbackDenylist: [/^\/api\//, /^\/uploads\//, /^\/downloads\//],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: process.env.DISABLE_HMR !== 'true',
          type: 'module',
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }

          if (fs.existsSync(distDir)) {
            const downloadsDir = path.resolve(distDir, 'downloads');
            fs.mkdirSync(downloadsDir, {recursive: true});

            const androidProjectDir = path.resolve(__dirname, 'android-tv-agent');
            if (fs.existsSync(androidProjectDir)) {
              const entries = collectDirectoryEntries(
                androidProjectDir,
                'android-tv-agent',
                (relPath, content) => {
                  if (relPath.endsWith('.bat')) {
                    return Buffer.from(
                      content.toString('utf8').replace(/\r?\n/g, '\r\n'),
                      'utf8',
                    );
                  }
                  return content;
                },
              );
              const zipBuffer = buildZipBuffer(entries);
              fs.writeFileSync(
                path.join(downloadsDir, 'DisplayGridAgent-AndroidProject.zip'),
                zipBuffer,
              );
            }

            const singleFiles: Array<{src: string; dest: string; crlf?: boolean}> = [
              {
                src: 'android-tv-agent/app/src/main/java/com/displaygrid/agent/AgentForegroundService.kt',
                dest: 'AgentForegroundService.kt',
              },
              {
                src: 'android-tv-agent/provision-tv-adb.bat',
                dest: 'provision-tv-adb.bat',
                crlf: true,
              },
              {
                src: 'hotel-adb-relay.mjs',
                dest: 'hotel-adb-relay.mjs',
              },
              {
                src: 'start-adb-relay.bat',
                dest: 'start-adb-relay.bat',
                crlf: true,
              },
              {
                src: 'start-displaygrid.bat',
                dest: 'start-displaygrid.bat',
                crlf: true,
              },
              {
                src: 'start-public-tunnel.bat',
                dest: 'start-public-tunnel.bat',
                crlf: true,
              },
            ];

            for (const item of singleFiles) {
              const absSrc = path.resolve(__dirname, item.src);
              if (!fs.existsSync(absSrc)) continue;
              const raw = fs.readFileSync(absSrc);
              const out = item.crlf
                ? Buffer.from(raw.toString('utf8').replace(/\r?\n/g, '\r\n'), 'utf8')
                : raw;
              fs.writeFileSync(path.join(downloadsDir, item.dest), out);
            }
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    preview: {
      allowedHosts: true as const,
    },
  };
});
