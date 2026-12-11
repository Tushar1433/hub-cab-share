/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        headline: ['"Plus Jakarta Sans"', 'sans-serif'],
        body: ['Inter', 'sans-serif'],
      },
      colors: {
        canvas: '#F5F7F9',
        surface: '#FFFFFF',
        subtle: '#EEF1F3',
        tealBrand: {
          DEFAULT: '#0D9488',
          dark: '#00675E',
          light: '#CCFBF1',
        },
        indigoBrand: {
          DEFAULT: '#4F46E5',
          dark: '#3D30D4',
          light: '#E0E7FF',
        },
        amberBrand: {
          DEFAULT: '#F59E0B',
          dark: '#B45309',
          light: '#FEF3C7',
        },
      },
    },
  },
  plugins: [],
}
