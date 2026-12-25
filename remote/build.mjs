import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url));
const source=file=>fs.readFileSync(path.resolve(root,file),'utf8');
const app='../자리봄/app/';
const names=vm.runInNewContext(source(app+'timetable.js')+'\n[...new Set(timetable.flatMap(t=>Object.keys(t.stops)))].sort()');
const assets={'/':['text/html',source('index.html')],'/phone.css':['text/css',source('phone.css')],
  '/phone.js':['text/javascript',source('phone.js')],'/link.js':['text/javascript',source(app+'link.js')],
  '/stops.js':['text/javascript','const stops='+JSON.stringify(names)+';']};
const dest=path.resolve(process.argv[2] || path.join(root,'dist/server'));
fs.mkdirSync(dest,{recursive:true});
fs.writeFileSync(path.join(dest,'index.js'),'const assets='+JSON.stringify(assets)+';\n'+source('worker.mjs'));
