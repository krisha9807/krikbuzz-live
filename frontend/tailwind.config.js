/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        kb: {
          bg: '#0B1220',
          card: '#111C2E',
          border: '#1E2D45',
          primary: '#16A34A',
          accent: '#22C55E',
          text: '#F8FAFC',
          secondary: '#94A3B8',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'],
      },
      boxShadow: {
        card: '0 10px 30px -15px rgba(0, 0, 0, 0.55)',
      },
    },
  },
  plugins: [],
};
