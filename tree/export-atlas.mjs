// Regenerate static vector outputs using exactly the browser's scene compiler.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import create from './construction-view.mjs';
import Atlas from './construction-atlas.js';
const here=path.dirname(fileURLToPath(import.meta.url));
const input=path.resolve(process.argv[2]||path.join(here,'40.nrec'));
const output=path.resolve(process.argv[3]||path.join(here,'../output/pdf'));
const kernel=await create();
const graph=JSON.parse(kernel.parseConstruction(fs.readFileSync(input,'utf8')));
if(!graph.ok)throw Error(graph.error);
const atlas=Atlas.compile(graph),scene=Atlas.layout(atlas,{title:'40 / 完整构造图谱',sourceName:path.basename(input)});
fs.mkdirSync(output,{recursive:true});
const stem=path.basename(input,path.extname(input));
fs.writeFileSync(path.join(output,`${stem}-atlas.svg`),Atlas.posterSVG(scene));
const scratch=path.resolve(here,'../tmp/pdfs');fs.mkdirSync(scratch,{recursive:true});
fs.writeFileSync(path.join(scratch,`${stem}-atlas-scene.json`),JSON.stringify(scene));
console.log(JSON.stringify({input,output,pages:scene.pages.length,...scene.stats}));
