/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['"Space Grotesk"', 'system-ui', 'sans-serif'],
        body: ['Inter', 'system-ui', 'sans-serif'],
      },
      colors: {
        ink:       '#050608',   // deep black (logo background)
        paper:     '#F5F5F2',   // warm white
        coral:     '#F4805A',   // legacy orange (kept for non-hero sections)
        mustard:   '#E8B84B',   // legacy mustard (kept for non-hero sections)
        mint:      '#8FD9C4',   // legacy mint (kept for analysis metrics)
        gold:      '#D4A84F',   // primary gold (logo accent)
        champagne: '#F2D38A',   // bright champagne gold (hover/highlights)
        silver:    '#A9ADB5',   // soft silver (body text)
        techblue:  '#4DB8FF',   // subtle technology accent
      },
    },
  },
  plugins: [],
};

