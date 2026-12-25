// Polyfill MessageChannel & MessagePort before React/react-dom loads in Cloudflare Workers runtime
if (typeof globalThis.MessageChannel === 'undefined') {
  class PolyfillMessagePort {
    onmessage = null;
    _other = null;
    postMessage(data) {
      const target = this._other;
      if (target && typeof target.onmessage === 'function') {
        queueMicrotask(() => target.onmessage({ data }));
      }
    }
    start() {}
    close() {
      this.onmessage = null;
    }
    addEventListener() {}
    removeEventListener() {}
  }
  // @ts-ignore
  globalThis.MessagePort = globalThis.MessagePort || PolyfillMessagePort;
  // @ts-ignore
  globalThis.MessageChannel = class MessageChannel {
    constructor() {
      this.port1 = new PolyfillMessagePort();
      this.port2 = new PolyfillMessagePort();
      this.port1._other = this.port2;
      this.port2._other = this.port1;
    }
  };
}

import { defineConfig, envField } from 'astro/config';
import react from '@astrojs/react';
import tailwind from '@astrojs/tailwind';
import cloudflare from '@astrojs/cloudflare';
import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';
import { devApiPlugin } from './src/server/devApiMiddleware';

try {
  const envPath = path.resolve('./.env');
  const parsedEnv = fs.existsSync(envPath) ? dotenv.parse(fs.readFileSync(envPath, 'utf8')) : {};
  for (const key of [
    'ADMIN_EMAILS',
    'CLOUDINARY_CLOUD_NAME',
    'CLOUDINARY_API_KEY',
    'CLOUDINARY_API_SECRET',
    'FIREBASE_PROJECT_ID',
    'BNB_RPC_URL',
    'BNB_RECEIVING_WALLET',
    'BNB_CHAIN_ID',
    'VITE_WALLET_CONNECT_PROJECT_ID',
    'VITE_WALLETCONNECT_PROJECT_ID',
    'VITE_PROJECT_ID',
    'WALLETCONNECT_PROJECT_ID',
    'PUBLIC_BNB_CHAIN_ID',
    'PUBLIC_BNB_RECEIVING_WALLET',
    'PUBLIC_WALLETCONNECT_PROJECT_ID',
    'VITE_GOOGLE_MAPS_API_KEY',
    'GOOGLE_MAPS_API_KEY',
  ]) {
    const cur = (process.env[key] || '').trim();
    const fromEnv = (parsedEnv[key] || '').trim();
    const isPlaceholder =
      !cur || cur.includes('placeholder') || cur.includes('REPLACE_WITH');
    if (isPlaceholder && fromEnv && !fromEnv.includes('REPLACE_WITH') && !fromEnv.includes('placeholder')) {
      process.env[key] = fromEnv;
    }
  }
} catch {
  // Safe fallback
}

const WORKER_POLYFILL_BANNER = `globalThis.process ??= {}; globalThis.process.env ??= {};
if (typeof globalThis.MessageChannel === "undefined") {
  class _MP { constructor() { this.onmessage = null; this._o = null; } postMessage(d) { const t = this._o; if (t && typeof t.onmessage === "function") queueMicrotask(() => t.onmessage({ data: d })); } start() {} close() { this.onmessage = null; } addEventListener() {} removeEventListener() {} }
  globalThis.MessagePort = globalThis.MessagePort || _MP;
  globalThis.MessageChannel = class MessageChannel { constructor() { this.port1 = new _MP(); this.port2 = new _MP(); this.port1._o = this.port2; this.port2._o = this.port1; } };
}`;

export default defineConfig({
  output: 'server',
  env: {
    schema: {
      PUBLIC_BNB_CHAIN_ID: envField.string({
        context: 'client',
        access: 'public',
        optional: true,
        default: '56',
      }),
      PUBLIC_BNB_RECEIVING_WALLET: envField.string({
        context: 'client',
        access: 'public',
        optional: true,
      }),
      PUBLIC_WALLETCONNECT_PROJECT_ID: envField.string({
        context: 'client',
        access: 'public',
        optional: true,
      }),
      VITE_WALLET_CONNECT_PROJECT_ID: envField.string({
        context: 'client',
        access: 'public',
        optional: true,
      }),
      BNB_RPC_URL: envField.string({
        context: 'server',
        access: 'public',
        optional: true,
        default: 'https://bsc-dataseed.binance.org/',
      }),
      BNB_RECEIVING_WALLET: envField.string({
        context: 'server',
        access: 'public',
        optional: true,
      }),
      BNB_CHAIN_ID: envField.string({
        context: 'server',
        access: 'public',
        optional: true,
        default: '56',
      }),
      WALLETCONNECT_PROJECT_ID: envField.string({
        context: 'server',
        access: 'public',
        optional: true,
      }),
      FIREBASE_PROJECT_ID: envField.string({
        context: 'server',
        access: 'public',
        optional: true,
        default: 'cdsure-c360f',
      }),
    },
  },
  devToolbar: {
    enabled: false,
  },
  session: {
    driver: 'memory',
  },
  adapter: cloudflare({
    platformProxy: { enabled: true },
    imageService: 'passthrough',
  }),
  integrations: [
    react(),
    tailwind({
      applyBaseStyles: false,
    }),
  ],
  vite: {
    server: {
      hmr: false,
      allowedHosts: true,
    },
    envPrefix: ['PUBLIC_', 'VITE_'],
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
      ],
      esbuildOptions: {
        define: {
          'process.env.NODE_ENV': JSON.stringify(
            process.argv.includes('dev') ? 'development' : 'production'
          ),
        },
      },
    },
    ssr: {
      noExternal: process.argv.includes('dev') ? [] : ['react-dom'],
    },
    build: {
      target: ['es2020', 'chrome87', 'safari14', 'edge88'],
    },
    plugins: [
      devApiPlugin(),
      {
        name: 'worker-polyfill-banner',
        enforce: 'post',
        renderChunk(code, _chunk, outputOptions) {
          const outDir = String(outputOptions?.dir || '');
          const isWorkerOutput =
            this?.environment?.name === 'ssr' ||
            (outDir.includes('_worker.js') && !outDir.includes('_astro'));
          if (!isWorkerOutput) return null;
          return {
            code: `${WORKER_POLYFILL_BANNER}\n${code}`,
            map: null,
          };
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve('./src'),
      },
    },
  },
  server: {
    port: 3000,
    host: '0.0.0.0',
    allowedHosts: true,
  },
});
