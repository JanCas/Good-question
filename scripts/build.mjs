import {readFile,writeFile} from 'node:fs/promises';
import {questionCounts} from './question-counts.mjs';
const server=await readFile('worker/server.js','utf8');
const bank=JSON.parse(await readFile('worker/questions.json','utf8'));
const html=(await readFile('worker/game.html','utf8')).replace('__QUESTION_COUNTS__',JSON.stringify(questionCounts(bank)));
await writeFile('index.js',server.replace('__BANK__',JSON.stringify(bank)).replace('__HTML__',JSON.stringify(html)));
console.log('Built index.js');
