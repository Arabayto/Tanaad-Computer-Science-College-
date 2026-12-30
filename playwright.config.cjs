module.exports = {
  testDir: './ui-tests',
  use: { baseURL: 'http://127.0.0.1:5198', launchOptions: { executablePath: process.env.CHROMIUM_PATH } },
  webServer: {
    command: 'python3 -m http.server 5198 --bind 127.0.0.1 --directory backend/TanaadCollege.Api/wwwroot',
    port: 5198,
  },
}
