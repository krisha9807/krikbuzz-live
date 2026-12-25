/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        kb: {
          bg: '#080D18',
          card: '#111827',
          surface: '#1B2638',
          border: '#243247',
          'border-hover': '#334663',
          primary: '#00D68F',
          accent: '#00D68F',
          'primary-hover': '#00BF80',
          'on-primary': '#041B12',
          gold: '#F5C451',
          danger: '#F05252',
          text: '#F8FAFC',
          secondary: '#94A3B8',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'],
        display: ['Manrope', 'Inter', 'system-ui', 'sans-serif'],
      },
      opacity: {
        6: '0.06',
        8: '0.08',
        12: '0.12',
      },
      boxShadow: {
        card: '0 8px 30px -12px rgba(0, 0, 0, 0.65)',
        soft: '0 2px 12px -4px rgba(0, 0, 0, 0.5)',
      },
      keyframes: {
        'score-pop': {
          '0%': { transform: 'scale(1)', color: '#00D68F' },
          '40%': { transform: 'scale(1.06)', color: '#00D68F' },
          '100%': { transform: 'scale(1)', color: '#F8FAFC' },
        },
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'ball-in': {
          '0%': { opacity: '0', transform: 'scale(0.8)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
        'pulse-dot': {
          '0%, 100%': { opacity: '1', transform: 'scale(1)' },
          '50%': { opacity: '0.45', transform: 'scale(0.85)' },
        },
      },
      animation: {
        'score-pop': 'score-pop 0.55s ease-out',
        'fade-up': 'fade-up 0.35s ease-out both',
        'ball-in': 'ball-in 0.3s cubic-bezier(0.22, 1, 0.36, 1) both',
        'pulse-dot': 'pulse-dot 1.8s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
