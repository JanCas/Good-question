import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {EventEmitter} from 'node:events';
import vm from 'node:vm';
import {createRoom,dispatch} from '../pages/core.mjs';
import {createApi} from '../docs/network.mjs';
const bank=JSON.parse(await readFile('worker/questions.json','utf8'));
for(const category of ['Science','World','Culture','Food','Sports','Wildcards']){
 for(const difficulty of ['Classic','Mixed','Hard']){
  const room=createRoom({name:'Difficulty test',category,difficulty,rounds:10},bank);
  assert.equal(room.questions.length,10);assert.equal(new Set(room.questions.map(q=>q.id)).size,10);
  assert.ok(room.questions.every(q=>bank[q.id][0]===category));
  if(difficulty!=='Mixed')assert.ok(room.questions.every(q=>(bank[q.id][7]||'Classic')===difficulty));
  assert.equal(dispatch(room,'state',null,room.players[0].token,bank).difficulty,difficulty);
 }
}
const html=await readFile('docs/index.html','utf8');
assert.ok(!html.includes('__QUESTION_COUNTS__'));
assert.ok(html.includes('<option value="15">15 questions</option>'));
assert.ok(html.includes('<option value="20">20 questions</option>'));
const script=html.match(/<script type="module">([\s\S]*?)<\/script>/)[1].replace(/^import .*;$/m,'');
new vm.Script(script);
const ui={category:{value:'Science'},difficulty:{value:'Hard'},rounds:{value:'20',options:[5,10,15,20].map(n=>({value:String(n),disabled:false}))},roundHint:{}};
const counts=JSON.parse(script.match(/const questionCounts=(\{[^\n]+\});/)[1]);
const sync=script.match(/function syncQuestionOptions\(\)\{[^\n]+\}/)[0];
const context=vm.createContext({$:s=>ui[s.slice(1)],questionCounts:counts});
vm.runInContext(sync+';syncQuestionOptions();',context);
assert.equal(ui.rounds.value,'10');assert.equal(ui.rounds.options[2].disabled,true);assert.equal(ui.roundHint.hidden,false);
ui.category.value='Everything';ui.rounds.value='15';vm.runInContext('syncQuestionOptions()',context);assert.equal(ui.rounds.value,'15');assert.ok(ui.rounds.options.every(o=>!o.disabled));assert.equal(ui.roundHint.hidden,true);
ui.category.value='Science';ui.difficulty.value='Mixed';ui.rounds.value='20';vm.runInContext('syncQuestionOptions()',context);assert.equal(ui.rounds.value,'20');assert.ok(ui.rounds.options.every(o=>!o.disabled));
for(const category of ['Everything','Science'])for(const difficulty of ['Classic','Mixed','Hard'])for(const rounds of [5,10,15,20]){
 const options={name:'Length test',category,difficulty,rounds};
 if(category==='Science'&&difficulty!=='Mixed'&&rounds>10){assert.throws(()=>createRoom(options,bank),/unique questions/);continue}
 const room=createRoom(options,bank);assert.equal(room.rounds,rounds);assert.equal(room.questions.length,rounds);assert.equal(new Set(room.questions.map(q=>q.id)).size,rounds);
}
assert.ok(!html.includes("fetch('/api/"));assert.ok(html.includes('Keep your host tab open'));
let now=100000;const r=createRoom({name:'Host',rounds:5,category:'Science'},bank,now),host=r.players[0].token;
const friend=dispatch(r,'join',{name:'Friend'},null,bank,now).token;
assert.throws(()=>dispatch(r,'start',{},friend,bank,now),/Only the host/);
dispatch(r,'start',{},host,bank,now);
for(let round=0;round<5;round++){
 const correct=r.questions[round].order.indexOf(0);
 const state=dispatch(r,'state',null,host,bank,now);
 assert.equal(state.question.correct,undefined);assert.ok(!JSON.stringify(state).includes(friend));assert.ok(!JSON.stringify(state).includes(host));
 assert.throws(()=>dispatch(r,'next',{round},host,bank,now),/Wait/);
 dispatch(r,'answer',{round,choice:correct},host,bank,now+1000);
 assert.throws(()=>dispatch(r,'answer',{round,choice:correct},host,bank,now+1100),/already/);
 dispatch(r,'answer',{round,choice:(correct+1)%4},friend,bank,now+2000);
 const reveal=dispatch(r,'state',null,host,bank,now+2100);assert.equal(reveal.revealed,true);assert.equal(reveal.points,975);
 dispatch(r,'next',{round},host,bank,now+2200);now+=2200;
}
assert.equal(r.status,'done');assert.equal(dispatch(r,'state',null,host,bank,now).players[0].score,4875);
const timed=createRoom({name:'Host',rounds:5},bank,now),ht=timed.players[0].token;
dispatch(timed,'start',{},ht,bank,now);assert.throws(()=>dispatch(timed,'answer',{round:0,choice:0},ht,bank,now+20000),/ended/);assert.equal(dispatch(timed,'state',null,ht,bank,now+20000).revealed,true);
const full=createRoom({name:'H'},bank,now);for(let i=0;i<11;i++)dispatch(full,'join',{name:'P'},null,bank,now);assert.throws(()=>dispatch(full,'join',{name:'Full'},null,bank,now),/12 players/);assert.throws(()=>dispatch(full,'state',null,full.players[0].token,bank,now+86400001),/expired/);
class FakeConnection extends EventEmitter{constructor(id){super();this.peer=id;this.open=false}send(m){if(!this.open)throw Error('closed');queueMicrotask(()=>{if(this.other.open)this.other.emit('data',structuredClone(m))})}close(){if(!this.open)return;this.open=false;this.other.open=false;this.emit('close');this.other.emit('close')}}
class FakePeer extends EventEmitter{
 static peers=new Map();
 constructor(id){super();this.id=typeof id==='string'?id:crypto.randomUUID();this.destroyed=false;this.connections=[];if(FakePeer.peers.has(this.id))queueMicrotask(()=>this.emit('error',{type:'unavailable-id'}));else{FakePeer.peers.set(this.id,this);queueMicrotask(()=>this.emit('open',this.id))}}
 connect(id){const c=new FakeConnection(id),other=new FakeConnection(this.id);c.other=other;other.other=c;this.connections.push(c);queueMicrotask(()=>{const remote=FakePeer.peers.get(id);if(!remote){c.emit('error',{type:'peer-unavailable'});return}remote.connections.push(other);remote.emit('connection',other);c.open=other.open=true;c.emit('open');other.emit('open')});return c}
 destroy(){if(this.destroyed)return;this.destroyed=true;if(FakePeer.peers.get(this.id)===this)FakePeer.peers.delete(this.id);this.connections.forEach(c=>c.close());this.emit('close')}
 reconnect(){}
}
const storage=()=>{const m=new Map();return {getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v)}};
const hostStorage=storage(),netHost=createApi({PeerClass:()=>FakePeer,storage:hostStorage}),netGuest=createApi({PeerClass:()=>FakePeer,storage:storage()});
const hs=await netHost('rooms',{name:'Network host',rounds:20,category:'World',difficulty:'Mixed'}),roomPath='rooms/'+hs.code;
const gs=await netGuest(roomPath+'/join',{name:'Network guest'});
assert.equal((await netGuest(roomPath,null,gs)).players.length,2);
await assert.rejects(netGuest(roomPath+'/start',{},gs),/Only the host/);
await netHost(roomPath+'/start',{},hs);
const saved=JSON.parse(hostStorage.getItem('gq-pages-host')),correct=saved.questions[0].order.indexOf(0);
await netHost(roomPath+'/answer',{round:0,choice:correct},hs);
await netGuest(roomPath+'/answer',{round:0,choice:correct},gs);
assert.equal((await netGuest(roomPath,null,gs)).revealed,true);
await netHost(roomPath+'/next',{round:0},hs);
FakePeer.peers.get('good-question-pages-v1-'+hs.code).destroy();
const restored=createApi({PeerClass:()=>FakePeer,storage:hostStorage});
assert.equal((await restored(roomPath,null,hs)).round,1);
assert.equal((await netGuest(roomPath,null,gs)).round,1);
for(let round=1;round<20;round++){
 const room=JSON.parse(hostStorage.getItem('gq-pages-host')),choice=room.questions[round].order.indexOf(0);
 await restored(roomPath+'/answer',{round,choice},hs);
 await netGuest(roomPath+'/answer',{round,choice},gs);
 assert.equal((await netGuest(roomPath,null,gs)).revealed,true);
 await restored(roomPath+'/next',{round},hs);
}
assert.equal((await netGuest(roomPath,null,gs)).status,'done');
const broken=createApi({PeerClass:()=>FakePeer,storage:storage()});await assert.rejects(broken('rooms/ZZZZZZ/join',{name:'Nobody'}),/connect|offline|code/);
for(const p of FakePeer.peers.values())p.destroy();
console.log('PASS: Pages script syntax; 5/10/15/20 lengths; available-length UI; unique question limits; complete 20-question multiplayer game; scoring, timeouts, host controls and reconnect. Live WebRTC and browser appearance remain unverified.');
