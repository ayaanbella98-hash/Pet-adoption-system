import {readFileSync as read,writeFileSync as write,readdirSync,mkdirSync,cpSync} from 'node:fs';
const mime={css:'text/css',js:'text/javascript',webp:'image/webp',woff2:'font/woff2',txt:'text/plain',json:'application/json',svg:'image/svg+xml'};
const assets={};
for(const file of readdirSync('static'))assets['/static/'+file]=[mime[file.split('.').pop()],read('static/'+file).toString('base64')];
mkdirSync('dist/server',{recursive:true});
for(const dir of ['drizzle','.openai'])cpSync(dir,'dist/'+dir,{recursive:true});
const data={assets,html:read('index.html','utf8'),pets:JSON.parse(read('pets.json'))};
write('dist/server/index.js','const {assets,html,pets}='+JSON.stringify(data)+';\n'+read('worker/index.js','utf8'));
