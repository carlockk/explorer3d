/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/**/*.{js,jsx,ts,tsx}",
    "./public/index.html",
  ],
  theme: {
    extend: {
      colors: {
        'cyber-cyan': '#00ffcc',
        'cyber-pink': '#ff0055',
        'cyber-dark': '#0d0e15',
      }
    },
  },
  plugins: [],
}
