#!/usr/bin/env node
/*
 * Verifica que el sitio desplegado en la raiz del repo este completo.
 *
 * Comprueba que cada fichero local referenciado por index.html, por los
 * bundles JS y por el CSS exista realmente en el repo. Es la causa del
 * sitio en blanco: index.htmlodia un bundle que nunca se copio.
 *
 * Uso:  node verify-deploy.js [directorio-del-repo]
 * Salida: 0 si todo esta bien, 1 si falta algo.
 */

const fs = require("fs");
const path = require("path");

function resolveDefaultRoot() {
  const candidates = [
    __dirname,
    path.join(__dirname, "angell-tienda", "dist", "angell-tienda", "browser"),
    path.join(process.cwd(), "dist", "angell-tienda", "browser"),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, "index.html"))) return dir;
  }
  return candidates[1];
}

const root = path.resolve(process.argv[2] || resolveDefaultRoot());
const SITE = /\.(?:html|js|css)$/;
const ASSET = /^[A-Za-z0-9_-][A-Za-z0-9_.-]*\.(?:png|jpe?g|gif|svg|webp|avif|css|js|mjs|ico|woff2?|ttf|otf|eot|json|webmanifest)$/;

const problems = [];

function fail(msg) {
  problems.push(msg);
}

// 1. index.html tiene que existir y traer el bundle principal.
const indexPath = path.join(root, "index.html");
if (!fs.existsSync(indexPath)) {
  fail("falta index.html en la raiz del repo");
} else {
  const html = fs.readFileSync(indexPath, "utf8");

  if (!/<app-root>/.test(html)) {
    fail("index.html no declara <app-root>: la app Angular no montaria");
  }

  const base = html.match(/<base\s+href="([^"]*)"/);
  if (!base) {
    fail('index.html no declara <base href="...">');
  } else if (!/\/AngellBoutique\/$/.test(base[1])) {
    fail(`<base href> es "${base[1]}", se esperaba "/AngellBoutique/" para GitHub Pages`);
  }

  // Cada etiqueta se analiza aparte porque el orden de los atributos varia
  // entre builds: <script src="..." type="module"> y <script type="module" src="...">
  // son ambos validos.
  let hasModule = false;

  for (const tag of html.match(/<script\b[^>]*>/g) || []) {
    const src = tag.match(/\bsrc="([^"]+)"/);
    if (!src) continue;
    if (/\btype="module"/.test(tag)) hasModule = true;
    if (/^(https?:)?\/\//.test(src[1])) continue;
    if (!fs.existsSync(path.join(root, src[1]))) {
      fail(`index.html carga "${src[1]}" pero ese fichero no esta en el repo`);
    }
  }

  for (const tag of html.match(/<link\b[^>]*>/g) || []) {
    const href = tag.match(/\bhref="([^"]+\.css)"/);
    if (!href || /^(https?:)?\/\//.test(href[1])) continue;
    if (!fs.existsSync(path.join(root, href[1]))) {
      fail(`index.html enlaza el estilo "${href[1]}" pero ese fichero no esta en el repo`);
    }
  }

  // El bundle principal es el que carga el modulo: sin el, la pagina queda vacia.
  if (!hasModule) {
    fail("index.html no carga ningun bundle de modulo: la app no arrancara");
  }
}

// 2. Referencias a assets dentro de los bundles y del CSS.
//    Solo se aceptan tokens que sean exactamente un nombre de fichero, para no
//    confundir "Zone.js ha detectado..." con un archivo llamado Zone.js.
const sources = fs
  .readdirSync(root)
  .filter((f) => SITE.test(f) && f !== "verify-deploy.js");

const refs = new Set();
const QUOTED = /["'`]([^"'`\n]{1,120})["'`]/g;

for (const file of sources) {
  const txt = fs.readFileSync(path.join(root, file), "utf8");
  let m;
  while ((m = QUOTED.exec(txt))) {
    const token = m[1].trim();
    if (ASSET.test(token)) refs.add(token);
  }
}

for (const ref of [...refs].sort()) {
  if (!fs.existsSync(path.join(root, ref))) {
    fail(`"${ref}" se referencia desde un bundle o estilo pero no esta en el repo`);
  }
}

// 3. Ningun HTML/CSS deberia apuntar a rutas absolutas: romperian en Pages.
for (const file of sources.filter((f) => f.endsWith(".html") || f.endsWith(".css"))) {
  const txt = fs.readFileSync(path.join(root, file), "utf8");
  for (const m of txt.matchAll(/(?:src|href)="(\/(?!\/)[^"]*)"/g)) {
    if (m[1] !== "/AngellBoutique/") {
      fail(`${file} apunta a la ruta absoluta "${m[1]}", usalo relativa al repo`);
    }
  }
}

// --- Informe ---
// Todo el informe va a stdout para que las lineas salgan en orden; el codigo
// de salida (1) es lo que el hook usa para bloquear el commit.
const ok = problems.length === 0;
if (ok) {
  console.log("OK: sitio completo.");
  console.log(`  ${sources.length} ficheros de codigo revisados`);
  console.log(`  ${refs.size} assets referenciados, todos presentes`);
} else {
  console.log("FALLO: el sitio se publicaria roto\n");
  for (const p of problems) console.log("  - " + p);
  console.log("");
}
process.exit(ok ? 0 : 1);