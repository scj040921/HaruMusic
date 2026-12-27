/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/renderer/index.html', './src/renderer/**/*.{vue,js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      borderRadius: {
        md: 'var(--radius-detail)',
        lg: 'var(--radius-small)',
        xl: 'var(--radius-thumb)',
        '2xl': 'var(--radius-row)',
        '3xl': 'var(--radius-cover)'
      },
      colors: {
        primary: {
          DEFAULT: '#376d5e',
          light: '#5a8f7d',
          dark: '#28554a'
        },
        secondary: {
          DEFAULT: '#6c757d',
          light: '#8c959e',
          dark: '#495057'
        },
        dark: {
          DEFAULT: '#000',
          100: '#161616',
          200: '#2d2d2d',
          300: '#3d3d3d'
        },
        light: {
          DEFAULT: '#fff',
          100: '#f8f9fa',
          200: '#e9ecef',
          300: '#dee2e6'
        }
      }
    }
  },
  plugins: []
};
