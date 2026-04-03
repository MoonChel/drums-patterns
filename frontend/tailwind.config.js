/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{vue,js}'],
  theme: {
    extend: {
      colors: {
        canvas: '#f4efe6',
        ink: '#1b1a17',
        brass: '#b7791f',
        rust: '#b45309',
        fern: '#4d7c0f',
      },
      fontFamily: {
        display: ['Iowan Old Style', 'Palatino Linotype', 'Book Antiqua', 'Georgia', 'serif'],
        body: ['Avenir Next', 'Segoe UI', 'Helvetica Neue', 'Arial', 'sans-serif'],
      },
      boxShadow: {
        panel: '0 18px 45px rgba(27, 26, 23, 0.12)',
      },
    },
  },
  plugins: [],
}
