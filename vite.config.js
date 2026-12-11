import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

const here = (p) => fileURLToPath(new URL(p, import.meta.url))

// https://vite.dev/config/
export default defineConfig(async ({ command }) => ({
  plugins: [
    react(),
    // GNREVIEW_MOCK=1 npm run dev: a stand-in for the catalog's sign-in (its session check, a sign-in page and the cookie)
    // for the GuessNYC photo review (scripts/gnreview-mock.js). First, so it answers the session check before the radio's
    // mocks answer every other catalog route. Dev server only, like them.
    command === 'serve' && process.env.GNREVIEW_MOCK === '1' && (await import('./scripts/gnreview-mock.js')).gnreviewMock({
      others: process.env.RADIO_MOCK === '1' || process.env.RADIO_ADMIN_MOCK === '1',
    }),
    // RADIO_ADMIN_MOCK=1 npm run dev: the catalog routes the radio admin calls (crates, search, reorder, the radio's list)
    // answered from a library in memory (scripts/radio-admin-mock.js). Dev server only, like the radio's mock below.
    command === 'serve' && process.env.RADIO_ADMIN_MOCK === '1' && (await import('./scripts/radio-admin-mock.js')).radioAdminMock(),
    // RADIO_MOCK=1 npm run dev: the radio's catalog routes answered here with short test songs (scripts/radio-mock.js).
    // Loaded only by the dev server with that set, so none of it can reach a build.
    command === 'serve' && process.env.RADIO_MOCK === '1' && (await import('./scripts/radio-mock.js')).radioMock(),
  ].filter(Boolean),
  build: {
    rollupOptions: {
      // three pages: the desktop; the radio on its own at /radio/ (REL pops it out); and /radio/embed/, the radio for
      // Max's stream (an OBS browser source). Neither radio page loads any desktop code.
      input: { main: here('./index.html'), radio: here('./radio/index.html'), embed: here('./radio/embed/index.html') },
      output: {
        assetFileNames: (assetInfo) => {
          if (assetInfo.names?.[0]?.endsWith('.mjs')) {
            return 'assets/[name]-[hash].js'
          }
          return 'assets/[name]-[hash][extname]'
        }
      }
    }
  },
  server: {
    host: true,
    port: 5173,
    // the contact form and /share talk to the express server in server/ (npm start there, port 3001)
    proxy: {
      '/api': 'http://localhost:3001',
      '/socket.io': { target: 'http://localhost:3001', ws: true },
      // the radio reads the catalog's public radio routes: the live site, or CATALOG_API (RADIO_MOCK=1 answers locally)
      '/catalog/api': { target: process.env.CATALOG_API || 'https://maxharris.io', changeOrigin: true },
      // the photo review (src/gnreview) talks to the GuessNYC server: a dev server of it here (GUESSNYC_API, its port 3005 by
      // default), never the live one. The Host is kept, so the server takes the review's changes as from its own page.
      '/catalog/guessnyc-review': { target: process.env.GUESSNYC_API || 'http://127.0.0.1:3005' },
    },
  },
  preview: {
    host: true,
    port: 4173,
    allowedHosts: [
      'maxharris.io',
      'www.maxharris.io',
      'localhost',
      '.maxharris.io'
    ]
  }
}))
