const categories=['Everything','Science','World','Culture','Food','Sports','Wildcards'];
const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status})};
const nameOf=v=>typeof v==='string'?v.trim().slice(0,20):'';
const shuffle=items=>{const a=[...items];for(let i=a.length-1;i>0;i--){const j=crypto.getRandomValues(new Uint32Array(1))[0]%(i+1);[a[i],a[j]]=[a[j],a[i]]}return a};
export function createRoom(options,bank,now=Date.now()){
 const name=nameOf(options.name);if(!name)fail('Enter a nickname first.');
 const category=categories.includes(options.category)?options.category:'Everything';
 const rounds=[5,10,15,20].includes(options.rounds)?options.rounds:10;
 const difficulty=['Classic','Mixed','Hard'].includes(options.difficulty)?options.difficulty:'Mixed';
 const pool=bank.map((q,i)=>({q,i})).filter(x=>(category==='Everything'||x.q[0]===category)&&(difficulty==='Mixed'||(x.q[7]||'Classic')===difficulty));
 if(pool.length<rounds)fail('Only '+pool.length+' unique questions match. Choose fewer questions, Everything, or Mixed difficulty.');
 const id=crypto.randomUUID(),token=crypto.randomUUID();
 return {code:Array.from(crypto.getRandomValues(new Uint8Array(6)),v=>'ABCDEFGHJKLMNPQRSTUVWXYZ'[v%24]).join(''),host:id,category,difficulty,rounds,duration:20,status:'lobby',current:0,started:0,created:now,questions:shuffle(pool).slice(0,rounds).map(x=>({id:x.i,order:shuffle([0,1,2,3])})),players:[{id,token,name,joined:now}],answers:[]};
}
export function dispatch(room,action,data,token,bank,now=Date.now()){
 if(!room||now-room.created>86400000)fail('This room has expired. Create a new game.',410);
 if(action==='join'){
  if(room.status!=='lobby')fail('This game has started. Ask your host to create another room.');
  if(room.players.length>=12)fail('This room already has 12 players.');
  const name=nameOf(data?.name);if(!name)fail('Enter a nickname first.');
  const p={id:crypto.randomUUID(),token:crypto.randomUUID(),name,joined:now};room.players.push(p);return {code:room.code,token:p.token};
 }
 const me=room.players.find(p=>p.token===token);if(!me)fail('Join this room to play.',401);
 const answers=room.answers.filter(a=>a.round===room.current);
 const deadline=room.started+room.duration*1000;
 const revealed=room.status==='playing'&&(now>=deadline||answers.length>=room.players.length);
 if(action==='start'){
  if(me.id!==room.host)fail('Only the host can start the game.',403);
  if(room.status!=='lobby')fail('This game has already started.');
  room.status='playing';room.started=now;return {ok:true};
 }
 if(action==='next'){
  if(me.id!==room.host)fail('Only the host can advance the game.',403);
  if(!revealed||data?.round!==room.current)fail('Wait until the current question ends.');
  if(room.current+1>=room.rounds)room.status='done';else{room.current++;room.started=now}return {ok:true};
 }
 const selected=room.questions[room.current],q=bank[selected.id];
 if(action==='answer'){
  if(room.status!=='playing'||revealed||data?.round!==room.current)fail('This question has ended.');
  if(!Number.isInteger(data.choice)||data.choice<0||data.choice>3)fail('Choose one answer.');
  if(answers.some(a=>a.player===me.id))fail('Your answer is already locked in.');
  const correct=selected.order[data.choice]===0;
  room.answers.push({player:me.id,round:room.current,choice:data.choice,points:correct?Math.max(500,Math.round(1000-500*(now-room.started)/(room.duration*1000))):0});return {ok:true};
 }
 if(action!=='state')fail('Unknown game action.');
 const mine=answers.find(a=>a.player===me.id);
 const players=room.players.map(p=>({id:p.id,name:p.name,joined:p.joined,score:room.answers.filter(a=>a.player===p.id).reduce((s,a)=>s+a.points,0),answered:answers.some(a=>a.player===p.id)})).sort((a,b)=>b.score-a.score||a.joined-b.joined);
 return {code:room.code,status:room.status,category:room.category,difficulty:room.difficulty||'Mixed',rounds:room.rounds,duration:room.duration,round:room.current,deadline,serverTime:now,host:me.id===room.host,me:me.id,players,answered:answers.length,revealed,choice:mine?.choice??null,points:revealed?mine?.points??0:null,question:room.status==='playing'?{category:q[0],text:q[1],options:selected.order.map(i=>q[2+i]),...(revealed?{correct:selected.order.indexOf(0),explanation:q[6]}:{})}:null};
}
