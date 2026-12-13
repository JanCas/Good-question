import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFile,readdir } from 'node:fs/promises';
import vm from 'node:vm';
const db=new DatabaseSync(':memory:');
for(const file of (await readdir('drizzle')).sort())db.exec(await readFile('drizzle/'+file,'utf8'));
const env={DB:{prepare(sql){let args=[];return {bind(...a){args=a;return this},async first(){return db.prepare(sql).get(...args)||null},async all(){return {results:db.prepare(sql).all(...args)}},async run(){const r=db.prepare(sql).run(...args);return {meta:{changes:r.changes}}}}}}};
const source=await readFile('index.js','utf8');
const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const builtHTML=await (await worker.fetch(new Request('https://trivia.test/'),env)).text();
assert.ok(!builtHTML.includes('__QUESTION_COUNTS__'));assert.ok(builtHTML.includes('<option value="20">20 questions</option>'));
const html=await readFile('worker/game.html','utf8');
new vm.Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
const bank=JSON.parse(await readFile('worker/questions.json','utf8'));
assert.equal(bank.length,120);
assert.equal(new Set(bank.map(q=>q[1])).size,120);
for(const q of bank){assert.ok([7,8].includes(q.length));assert.equal(new Set(q.slice(2,6)).size,4)}
for(const category of ['Science','World','Culture','Food','Sports','Wildcards']){
 assert.equal(bank.filter(q=>q[0]===category&&q[7]==='Hard').length,10);
 assert.equal(bank.filter(q=>q[0]===category&&!q[7]).length,10);
}
async function call(path,data,token){const r=await worker.fetch(new Request('https://trivia.test/api/'+path,{method:data?'POST':'GET',headers:{...(token?{Authorization:'Bearer '+token}:{}),...(data?{'Content-Type':'application/json',Origin:'https://trivia.test'}:{})},body:data?JSON.stringify(data):undefined}),env);return {status:r.status,body:await r.json()}}
for(const rounds of [15,20])for(const options of [{category:'Everything',difficulty:'Hard'},{category:'Science',difficulty:'Mixed'}]){
 const response=await call('rooms',{name:'Long game',rounds,...options});assert.equal(response.status,200);
 const room=db.prepare('SELECT * FROM rooms WHERE code=?').get(response.body.code),questions=JSON.parse(room.questions);
 assert.equal(room.rounds,rounds);assert.equal(questions.length,rounds);assert.equal(new Set(questions.map(q=>q.id)).size,rounds);
}
const previousCount=db.prepare('SELECT COUNT(*) AS n FROM rooms').get().n;
assert.equal((await call('rooms',{name:'Too few',category:'Science',difficulty:'Hard',rounds:20})).status,400);
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM rooms').get().n,previousCount);
for(const difficulty of ['Classic','Mixed','Hard']){
 const made=(await call('rooms',{name:'Difficulty test',category:'Culture',difficulty,rounds:10})).body;
 const saved=db.prepare('SELECT * FROM rooms WHERE code=?').get(made.code);
 assert.equal(saved.difficulty,difficulty);
 const selected=JSON.parse(saved.questions);assert.equal(selected.length,10);assert.equal(new Set(selected.map(q=>q.id)).size,10);
 assert.ok(selected.every(q=>bank[q.id][0]==='Culture'));
 if(difficulty!=='Mixed')assert.ok(selected.every(q=>(bank[q.id][7]||'Classic')===difficulty));
 assert.equal((await call('rooms/'+made.code,null,made.token)).body.difficulty,difficulty);
}
const make=await call('rooms',{name:'Host',rounds:5,category:'Science',duration:20});assert.equal(make.status,200);
const {code,token:host}=make.body;
const join=await call('rooms/'+code+'/join',{name:'Friend'});assert.equal(join.status,200);const friend=join.body.token;
assert.equal((await call('rooms/'+code)).status,401);
assert.equal((await call('rooms/'+code+'/start',{},friend)).status,403);
assert.equal((await call('rooms/'+code+'/start',{},host)).status,200);
assert.equal((await call('rooms/'+code+'/join',{name:'Late'})).status,400);
let g=(await call('rooms/'+code,null,host)).body;
assert.equal(g.players.length,2);assert.equal(g.question.correct,undefined);assert.equal(g.question.explanation,undefined);assert.equal(g.revealed,false);
assert.ok(!JSON.stringify(g).includes(host));assert.ok(!JSON.stringify(g).includes(friend));
assert.equal((await call('rooms/'+code,null,g.players[0].id)).status,401);
const room=db.prepare('SELECT * FROM rooms WHERE code=?').get(code);const qs=JSON.parse(room.questions);
for(let round=0;round<5;round++){
 const correct=qs[round].order.indexOf(0);
 assert.equal((await call('rooms/'+code+'/next',{round},host)).status,400);
 assert.equal((await call('rooms/'+code+'/answer',{choice:correct,round},host)).status,200);
 assert.equal((await call('rooms/'+code+'/answer',{choice:correct,round},host)).status,400);
 assert.equal((await call('rooms/'+code+'/answer',{choice:(correct+1)%4,round},friend)).status,200);
 g=(await call('rooms/'+code,null,host)).body;assert.equal(g.revealed,true);assert.equal(g.question.correct,correct);assert.ok(g.points>=500&&g.points<=1000);
 assert.equal((await call('rooms/'+code+'/next',{round},friend)).status,403);
 assert.equal((await call('rooms/'+code+'/next',{round},host)).status,200);
 if(round<4)assert.equal((await call('rooms/'+code+'/next',{round},host)).status,400);
}
g=(await call('rooms/'+code,null,host)).body;assert.equal(g.status,'done');assert.ok(g.players[0].score>=2500);assert.equal(g.players[1].score,0);
const timeoutRoom=(await call('rooms',{name:'Timer',rounds:5})).body;
await call('rooms/'+timeoutRoom.code+'/start',{},timeoutRoom.token);
db.prepare('UPDATE rooms SET started=? WHERE code=?').run(Date.now()-30000,timeoutRoom.code);
assert.equal((await call('rooms/'+timeoutRoom.code+'/answer',{round:0,choice:0},timeoutRoom.token)).status,400);
assert.equal((await call('rooms/'+timeoutRoom.code,null,timeoutRoom.token)).body.revealed,true);
const full=(await call('rooms',{name:'Host',rounds:5})).body;
for(let i=0;i<11;i++)assert.equal((await call('rooms/'+full.code+'/join',{name:'P'+i})).status,200);
assert.equal((await call('rooms/'+full.code+'/join',{name:'Overflow'})).status,400);
db.prepare('UPDATE rooms SET created=? WHERE code=?').run(Date.now()-86400001,full.code);
assert.equal((await call('rooms/'+full.code,null,full.token)).status,410);
const cross=await worker.fetch(new Request('https://trivia.test/api/rooms',{method:'POST',headers:{Origin:'https://other.test','Content-Type':'application/json'},body:JSON.stringify({name:'No'})}),env);assert.equal(cross.status,403);
console.log('PASS: 120-question bank, browser script syntax, two-player full game, hidden answers, host authorization, duplicate answers, stale rounds, scoring, timeouts, capacity, expiration, origin checks.');
