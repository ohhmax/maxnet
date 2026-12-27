import { promises as fs } from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { defineConfig, type Plugin } from 'vite';

const COPYRIGHT_BANNER =
  '/*! MAXNET Router OS | Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved. */\n';

function cssCopyrightBanner(): Plugin {
  return {
    name: 'vite-plugin-css-copyright-banner',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      for (const item of Object.values(bundle)) {
        if (item.type === 'asset' && item.fileName.endsWith('.css')) {
          const text =
            typeof item.source === 'string'
              ? item.source
              : Buffer.from(item.source).toString('utf8');
          if (!text.startsWith('/*! MAXNET Router OS')) {
            item.source = COPYRIGHT_BANNER + text;
          }
        }
      }
    },
  };
}

function gzipPrecompression(): Plugin {
  return {
    name: 'vite-plugin-gzip-precompression',
    apply: 'build',
    enforce: 'post',
    async closeBundle() {
      const distDir = path.resolve(import.meta.dirname, '../files/www/dist');
      async function processDir(dir: string): Promise<void> {
        let entries;
        try {
          entries = await fs.readdir(dir, { withFileTypes: true });
        } catch {
          return;
        }
        for (const entry of entries) {
          const fullPath = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            await processDir(fullPath);
          } else if (
            entry.isFile() &&
            /\.(js|css|html|svg|json)$/i.test(entry.name) &&
            !entry.name.endsWith('.gz')
          ) {
            const data = await fs.readFile(fullPath);
            const compressed = zlib.gzipSync(data, { level: 9 });
            await fs.writeFile(`${fullPath}.gz`, compressed);
          }
        }
      }
      await processDir(distDir);
    },
  };
}

export default defineConfig({
  plugins: [cssCopyrightBanner(), gzipPrecompression()],
  build: {
    outDir: '../files/www/dist',
    emptyOutDir: true,
    target: 'es2020',
    sourcemap: false,
    chunkSizeWarningLimit: 1500,
    rolldownOptions: {
      output: {
        entryFileNames: 'assets/[name]-[hash].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
        postBanner: COPYRIGHT_BANNER,
        comments: {
          legal: true,
        },
      },
    },
  },
  server: {
    port: 3000,
    proxy: {
      '/cgi-bin': {
        target: 'http://10.0.0.1',
        changeOrigin: true,
      },
      '/ws': {
        target: 'ws://10.0.0.1:7681',
        ws: true,
      },
    },
  },
});
