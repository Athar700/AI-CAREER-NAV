import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './lib/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        // Sensei.AI design system — GSAP-inspired light + amber
        cream: {
          DEFAULT: '#FAF7F2',
          50: '#FDFCF9',
          100: '#FAF7F2',
          200: '#F2ECE0',
          300: '#E5E0D8',
        },
        ink: {
          DEFAULT: '#0A0A0A',
          50: '#8A8A8A',
          100: '#6B6B6B',
          200: '#3A3A3A',
          900: '#0A0A0A',
        },
        amber: {
          DEFAULT: '#FF6B1A',
          50: '#FFF1E6',
          100: '#FFD9BF',
          400: '#FF8A45',
          500: '#FF6B1A',
          600: '#E85D0E',
          700: '#C24D0A',
        },
        // Functional colors (subtle, derived from palette)
        success: '#2D8A3E',
        warning: '#CC8800',
        danger: '#C53030',
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'Menlo', 'monospace'],
      },
      fontSize: {
        // Display scale for GSAP-style hero moments
        'display-xl': ['clamp(3.5rem, 10vw, 8rem)', { lineHeight: '0.95', letterSpacing: '-0.03em' }],
        'display-lg': ['clamp(2.5rem, 7vw, 5.5rem)', { lineHeight: '1', letterSpacing: '-0.02em' }],
        'display-md': ['clamp(2rem, 5vw, 3.5rem)', { lineHeight: '1.05', letterSpacing: '-0.02em' }],
      },
      borderRadius: {
        card: '16px',
        btn: '10px',
      },
      animation: {
        'marquee': 'marquee 30s linear infinite',
        'fade-up': 'fade-up 0.6s cubic-bezier(0.16, 1, 0.3, 1) forwards',
      },
      keyframes: {
        marquee: {
          '0%': { transform: 'translateX(0%)' },
          '100%': { transform: 'translateX(-50%)' },
        },
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(20px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
    },
  },
  plugins: [],
};

export default config;
