import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

async function walk(dir) {
  const entries=await readdir(dir,{withFileTypes:true});
  const files=[];
  for(const entry of entries){
    const path=join(dir,entry.name);
    if(entry.isDirectory()) files.push(...await walk(path));
    else if(/\.(mjs|cjs)$/.test(entry.name)) files.push(path);
  }
  return files;
}
const files=await walk('netlify/functions');
let failed=false;
for(const file of files){
  const result=spawnSync(process.execPath,['--check',file],{encoding:'utf8'});
  if(result.status!==0){failed=true;process.stderr.write(`${file}\n${result.stderr}`);}
  else process.stdout.write(`OK ${file}\n`);
}
if(failed) process.exit(1);
