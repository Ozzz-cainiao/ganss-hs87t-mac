#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p build
xcrun clang -Wall -Wextra -Werror -fobjc-arc -framework Foundation -framework IOKit tests/check_plan.m studio/Hardware.m studio/Studio.c Protocol.c Device.m -o build/check-plan
folder="${1:?Pass a verified snapshot directory}"
node - "$folder" "${2:-spaces}" <<'JS' | build/check-plan "$folder" ${2:+"$2"}
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const dir=process.argv[2];
const input=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'))).regions.map(x=>{
  if(x.file!==path.basename(x.file))throw Error('Unexpected region');
  return Array.from(fs.readFileSync(path.join(dir,x.file)));
});
vm.runInNewContext(['keys','model'].map(f=>fs.readFileSync('studio/ui/'+f+'.js','utf8')).join('\n')+
  '\napplyPreset(bank,task==="spaces"?"spaces":"mac");if(task==="menu")editSlot(bank,1,97,keyEntry(230));',{bank:input,task:process.argv[3]});
process.stdout.write(JSON.stringify(input));
JS
