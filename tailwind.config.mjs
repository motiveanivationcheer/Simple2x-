/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/**/*.{astro,html,js,jsx,md,mdx,svelte,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          obsidian: '#070B14',
          surface: '#0D1424',
          gold: '#D4AF37',
          goldBright: '#FDE68A',
          blue: '#2563EB',
          cyan: '#38BDF8',
        },
      },
    },
  },
  plugins: [],
};
