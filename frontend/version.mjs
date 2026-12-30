// ASP.NET caches versioned asset URLs for one year.
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

const root = 'backend/TanaadCollege.Api/wwwroot/'
let html = readFileSync(root + 'index.html', 'utf8')
for (const file of ['ui/college.js', 'ui/college.css', 'css/tailwind.css']) {
  const hash = createHash('sha256')
    .update(readFileSync(root + file))
    .digest('hex')
    .slice(0, 12)
  html = html.replace(new RegExp('/' + file + '[?]v=[^"]+'), '/' + file + '?v=' + hash)
}
writeFileSync(root + 'index.html', html)
for (const [pkg, file] of Object.entries({
  '@fortawesome/fontawesome-free/LICENSE.txt': 'fontawesome',
  '@fontsource-variable/plus-jakarta-sans/LICENSE': 'jakarta',
  'lucide-react/LICENSE': 'lucide',
}))
  copyFileSync('node_modules/' + pkg, root + 'ui/' + file + '-license.txt')
