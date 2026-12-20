/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: { extend: {
    fontFamily: { sans: ['Inter','system-ui','sans-serif'], display: ['Sora','Inter','system-ui','sans-serif'] },
    colors: { ink:'#0b1020', violet2:'#7c3aed', cyan2:'#06b6d4' },
    boxShadow: { glow:'0 20px 60px -20px rgba(124,58,237,.55)', card:'0 10px 40px -18px rgba(15,23,42,.35)' }
  }},
  plugins: []
};
