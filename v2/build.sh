set -e
node_modules/.bin/esbuild ui.jsx --bundle --minify --outfile=public/bundle.js
node_modules/.bin/esbuild scanner.jsx --bundle --minify --outfile=public/scanner.js
node_modules/.bin/tailwindcss -i style.css -o public/style.css --content ui.jsx,scanner.jsx --minify
