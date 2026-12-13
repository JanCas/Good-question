const BANK = __BANK__;
const HTML = __HTML__;
const CATEGORIES = ['Everything','Science','World','Culture','Food','Sports','Wildcards'];
const json = (data,status=200) => Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const fail = (message,status=400) => {throw Object.assign(new Error(message),{status});};
function mix(items){const a=[...items];for(let i=a.length-1;i>0;i--){const j=crypto.getRandomValues(new Uint32Array(1))[0]%(i+1);[a[i],a[j]]=[a[j],a[i]];}return a;}
const cleanName = value => typeof value==='string' ? value.trim().slice(0,20) : '';
export default {async fetch(request,env){
 const u=new URL(request.url);
 if(!u.pathname.startsWith('/api/')) return new Response(HTML,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin'}});
 try{
  if(!env.DB) fail('The game database is unavailable. Please try again shortly.',503);
  if(request.method==='POST' && request.headers.get('Origin') && request.headers.get('Origin')!==u.origin) fail('Request origin is not allowed.',403);
  let body={}; if(request.method==='POST'){try{body=await request.json();}catch{fail('Please send a valid request.');}}
  const token=request.headers.get('Authorization')?.replace(/^Bearer /,'')||'';
  const db=env.DB;
  if(u.pathname==='/api/rooms' && request.method==='POST'){
   const name=cleanName(body.name); if(!name) fail('Enter a nickname first.');
   const category=CATEGORIES.includes(body.category)?body.category:'Everything';
   const difficulty=['Classic','Mixed','Hard'].includes(body.difficulty)?body.difficulty:'Mixed';
   const rounds=[5,10,15,20].includes(body.rounds)?body.rounds:10; const duration=[15,20,30].includes(body.duration)?body.duration:20;
   const pool=BANK.map((q,i)=>({q,i})).filter(x=>(category==='Everything'||x.q[0]===category)&&(difficulty==='Mixed'||(x.q[7]||'Classic')===difficulty));
   if(pool.length<rounds)fail('Only '+pool.length+' unique questions match. Choose fewer questions, Everything, or Mixed difficulty.');
   const questions=mix(pool).slice(0,rounds).map(({q,i})=>({id:i,order:mix([0,1,2,3])}));
   const id=crypto.randomUUID(),secret=crypto.randomUUID();let code;let created=false;
   for(let attempt=0;attempt<5&&!created;attempt++){
    code=Array.from(crypto.getRandomValues(new Uint8Array(6)),v=>'ABCDEFGHJKLMNPQRSTUVWXYZ'[v%24]).join('');
    const result=await db.prepare('INSERT OR IGNORE INTO rooms (code,host,category,difficulty,rounds,duration,questions,created) VALUES (?,?,?,?,?,?,?,?)').bind(code,id,category,difficulty,rounds,duration,JSON.stringify(questions),Date.now()).run();created=result.meta.changes>0;
   }
   if(!created) fail('Could not create a room. Please try again.',503);
   await db.prepare('INSERT INTO players (id,token,room,name,joined) VALUES (?,?,?,?,?)').bind(id,secret,code,name,Date.now()).run();
   return json({code,token:secret});
  }
  const match=u.pathname.match(/^\/api\/rooms\/([A-Z]{6})(?:\/(join|answer|start|next))?$/);if(!match) fail('Room not found.',404);
  const code=match[1],action=match[2];
  const room=await db.prepare('SELECT * FROM rooms WHERE code=?').bind(code).first();if(!room) fail('That room code was not found.',404);
  if(Date.now()-room.created>86400000) fail('This room has expired. Create a new one.',410);
  if(action==='join' && request.method==='POST'){
   if(room.status!=='lobby') fail('This game has already started. Ask your host to create a new room.');
   const name=cleanName(body.name);if(!name) fail('Enter a nickname first.'); const id=crypto.randomUUID(),secret=crypto.randomUUID();
   const result=await db.prepare("INSERT INTO players (id,token,room,name,joined) SELECT ?,?,?,?,? WHERE (SELECT count(*) FROM players WHERE room=?)<12 AND EXISTS (SELECT 1 FROM rooms WHERE code=? AND status='lobby')").bind(id,secret,code,name,Date.now(),code,code).run();
   if(!result.meta.changes) fail('This room is full or has already started.');return json({code,token:secret});
  }
  const player=await db.prepare('SELECT * FROM players WHERE token=? AND room=?').bind(token,code).first();if(!player) fail('Join this room to play.',401);
  const players=(await db.prepare('SELECT p.id,p.name,p.joined,COALESCE(SUM(a.points),0) AS score FROM players p LEFT JOIN answers a ON a.player=p.id AND a.room=p.room WHERE p.room=? GROUP BY p.id ORDER BY score DESC,p.joined ASC').bind(code).all()).results;
  const answers=(await db.prepare('SELECT player,choice,points FROM answers WHERE room=? AND round=?').bind(code,room.current).all()).results;
  const now=Date.now(),deadline=room.started+room.duration*1000;
  const revealed=room.status==='playing'&&(now>=deadline||answers.length>=players.length);
  if((action==='start'||action==='next')&&request.method==='POST'){
   if(room.host!==player.id) fail('Only the host can control the game.',403);
   if(action==='start'){
    if(room.status!=='lobby') fail('This game has already started.');
    await db.prepare("UPDATE rooms SET status='playing',started=? WHERE code=? AND status='lobby'").bind(now,code).run();
   }else{
    if(!revealed) fail('Wait until this question ends.');
    if(body.round!==room.current) fail('The game has already moved on.');
    if(room.current+1>=room.rounds) await db.prepare("UPDATE rooms SET status='done' WHERE code=? AND current=? AND status='playing'").bind(code,room.current).run();
    else await db.prepare("UPDATE rooms SET current=current+1,started=? WHERE code=? AND current=? AND status='playing'").bind(now,code,room.current).run();
   }
   return json({ok:true});
  }
  const selected=JSON.parse(room.questions)[room.current],q=BANK[selected.id];
  if(action==='answer'&&request.method==='POST'){
   if(room.status!=='playing'||revealed||body.round!==room.current) fail('This question has ended.');
   if(!Number.isInteger(body.choice)||body.choice<0||body.choice>3) fail('Choose one of the four answers.');
   const correct=selected.order[body.choice]===0;
   const points=correct?Math.max(500,Math.round(1000-500*(now-room.started)/(room.duration*1000))):0;
   const r=await db.prepare("INSERT OR IGNORE INTO answers (room,player,round,choice,points) SELECT ?,?,?,?,? WHERE EXISTS (SELECT 1 FROM rooms WHERE code=? AND current=? AND status='playing' AND started+duration*1000>?)").bind(code,player.id,room.current,body.choice,points,code,room.current,now).run();
   if(!r.meta.changes) fail('Your answer was already locked, or the question has ended.');return json({ok:true});
  }
  if(!action&&request.method==='GET'){
   const mine=answers.find(a=>a.player===player.id);
   return json({code,status:room.status,category:room.category,difficulty:room.difficulty||'Mixed',rounds:room.rounds,duration:room.duration,round:room.current,deadline,serverTime:now,host:room.host===player.id,me:player.id,players:players.map(p=>({...p,answered:answers.some(a=>a.player===p.id)})),answered:answers.length,revealed,choice:mine?.choice??null,points:revealed?mine?.points??0:null,question:room.status==='playing'?{category:q[0],text:q[1],options:selected.order.map(i=>q[2+i]),...(revealed?{correct:selected.order.indexOf(0),explanation:q[6]}:{})}:null});
  }
  fail('Unknown action.',405);
 }catch(e){if(!e.status) console.error('Game API error',e.message);return json({error:e.status?e.message:'Something went wrong. Please try again.'},e.status||500);}
}};
