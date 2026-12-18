/** Tailwind is compiled ahead of time (no CDN runtime in production).
 *  Regenerate after adding new utility classes to index.html / app.js:
 *    cd frontend && npx tailwindcss@3.4.17 -c tailwind.config.js \
 *      -i tailwind.input.css -o ../backend/TanaadCollege.Api/wwwroot/css/tailwind.css --minify
 *  Then bump the ?v= hash on the stylesheet link in index.html. */
module.exports = {
  content: [
    '../backend/TanaadCollege.Api/wwwroot/index.html',
    '../backend/TanaadCollege.Api/wwwroot/js/app.js'
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          navy: '#0b192c',
          blue: '#1e3e62',
          accent: '#00cc00',
          accentHover: '#00aa00',
          tech: '#16a34a',
          light: '#f0fdf4'
        }
      }
    }
  },
  plugins: []
};
