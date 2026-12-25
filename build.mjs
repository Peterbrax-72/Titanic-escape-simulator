import * as esbuild from 'esbuild';
import fs from 'fs';

const font = (family, pkg, weight) => {
  const file = `node_modules/@fontsource/${pkg}/files/${pkg}-latin-${weight}-normal.woff2`;
  return `@font-face{font-family:"${family}";font-weight:${weight};src:url(data:font/woff2;base64,${fs.readFileSync(file).toString('base64')}) format("woff2")}`;
};
const fonts = `<style>${font('Cinzel', 'cinzel', 700)}${font('Jost', 'jost', 400)}${font('Jost', 'jost', 600)}</style>`;
const out = await esbuild.build({ entryPoints: ['src/game.js'], bundle: true, minify: true, format: 'iife', write: false });
const js = out.outputFiles[0].text.replace(/<\/script/g, '<\\/script');
const page = fs.readFileSync('src/page.html', 'utf8').replace('<!--fonts-->', () => fonts);
fs.mkdirSync('ui', { recursive: true });
fs.writeFileSync('ui/index.html', '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>[hidden]{display:none!important}</style>\n' + page + '<script>' + js + '</script>\n');
