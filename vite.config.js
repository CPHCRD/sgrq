import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import Handlebars from 'handlebars';
import { defineConfig } from 'vite';

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));

const partialsDir = 'src/partials';
const dataFile = 'src/index.json';

// Registers every .hbs file under src/partials as "partials/<path>" and "<path>"
// (e.g. "partials/head" and "views/home"), matching the old webpack plugin.
function registerPartials(hbs, dir) {
  for (const entry of readdirSync(dir)) {
    const file = join(dir, entry);
    if (statSync(file).isDirectory()) {
      registerPartials(hbs, file);
    } else if (entry.endsWith('.hbs')) {
      const name = relative(partialsDir, file).split(sep).join('/').replace(/\.hbs$/, '');
      const source = readFileSync(file, 'utf8');
      hbs.registerPartial(name, source);
      hbs.registerPartial(`partials/${name}`, source);
    }
  }
}

function handlebarsHtml() {
  return {
    name: 'sgrq-handlebars',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        const hbs = Handlebars.create();
        registerPartials(hbs, partialsDir);
        const data = JSON.parse(readFileSync(dataFile, 'utf8'));
        return hbs.compile(html)(data);
      },
    },
    handleHotUpdate({ file, server }) {
      if (file.endsWith('.hbs') || file.endsWith('index.json')) {
        server.ws.send({ type: 'full-reload' });
      }
    },
  };
}

export default defineConfig({
  base: '/',
  plugins: [handlebarsHtml()],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    assetsDir: 'assets',
  },
  css: {
    preprocessorOptions: {
      scss: {
        // The bundled Material Design Lite stylesheet predates modern Sass.
        silenceDeprecations: ['import', 'global-builtin', 'slash-div', 'color-functions'],
        quietDeps: true,
      },
    },
  },
  test: {
    environment: 'node',
    include: ['test/**/*.test.js'],
  },
});
