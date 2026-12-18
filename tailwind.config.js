/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}', './shared/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['"Space Grotesk"', 'system-ui', 'sans-serif'],
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace']
      },
      colors: {
        stage: {
          bg: '#070910',
          surface: '#101422',
          card: '#171C2E',
          border: '#262E4A'
        }
      },
      boxShadow: {
        neon: '0 2px 6px rgba(0, 0, 0, 0.22)',
        card: '0 6px 16px -8px rgba(0, 0, 0, 0.45)'
      }
    }
  },
  plugins: []
};
