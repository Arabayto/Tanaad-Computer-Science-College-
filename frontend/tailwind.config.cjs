module.exports = {
  content: ['./frontend/**/*.{ts,tsx}', './backend/TanaadCollege.Api/wwwroot/index.html'],
  theme: {
    extend: {
      colors: {
        brand: {
          navy: '#0b192c',
          blue: '#1e3e62',
          accent: '#00cc00',
          accentHover: '#00aa00',
          tech: '#16a34a',
          light: '#f0fdf4',
        },
      },
    },
  },
  plugins: [],
}
