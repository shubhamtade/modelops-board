/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      keyframes: {
        slidein: { from: { transform: 'translateX(100%)' }, to: { transform: 'translateX(0)' } },
        fadein: { from: { opacity: 0, transform: 'translateY(4px)' }, to: { opacity: 1, transform: 'none' } },
        shimmer: { '0%': { transform: 'translateX(-100%)' }, '100%': { transform: 'translateX(100%)' } },
        aurora1: { '0%,100%': { transform: 'translate3d(0,0,0) scale(1)' }, '50%': { transform: 'translate3d(8vw,6vh,0) scale(1.15)' } },
        aurora2: { '0%,100%': { transform: 'translate3d(0,0,0) scale(1.1)' }, '50%': { transform: 'translate3d(-10vw,-5vh,0) scale(0.95)' } },
        aurora3: { '0%,100%': { transform: 'translate3d(0,0,0) scale(1)' }, '50%': { transform: 'translate3d(-6vw,8vh,0) scale(1.2)' } },
        flash: {
          '0%': { boxShadow: '0 0 0 0 var(--flash)', backgroundColor: 'var(--flash-bg)' },
          '100%': { boxShadow: '0 0 0 14px transparent', backgroundColor: 'transparent' },
        },
        float: { '0%,100%': { transform: 'translateY(0)' }, '50%': { transform: 'translateY(-6px)' } },
        ringpulse: { '0%': { transform: 'scale(.8)', opacity: 0.6 }, '100%': { transform: 'scale(1.9)', opacity: 0 } },
        spinslow: { to: { transform: 'rotate(360deg)' } },
        dotbounce: { '0%,80%,100%': { transform: 'translateY(0)' }, '40%': { transform: 'translateY(-7px)' } },
      },
      animation: {
        slidein: 'slidein .2s ease-out',
        fadein: '.2s ease-out fadein',
        shimmer: 'shimmer 1.6s ease-in-out infinite',
        aurora1: 'aurora1 26s ease-in-out infinite',
        aurora2: 'aurora2 32s ease-in-out infinite',
        aurora3: 'aurora3 38s ease-in-out infinite',
        flash: 'flash 1.6s ease-out 1',
        float: 'float 4s ease-in-out infinite',
        ringpulse: 'ringpulse 2.2s ease-out infinite',
        spinslow: 'spinslow 8s linear infinite',
        dotbounce: 'dotbounce 1.1s ease-in-out infinite',
      },
    },
  },
  plugins: [],
}
