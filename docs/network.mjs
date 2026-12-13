import {createRoom,dispatch} from './core.mjs?v=f9ba313406c4';
import bank from './questions.mjs?v=f9ba313406c4';
const prefix='good-question-pages-v1-';
const error=(message,status)=>Object.assign(new Error(message),status?{status}:{});
const friendly=e=>e?.type==='unavailable-id'?'This room is open in another tab. Close that tab and refresh here.':e?.type==='peer-unavailable'?'The host is offline, or the room code is incorrect. Ask the host to keep the game open.':'Could not connect to the room. Keep the host’s tab open and try another network if needed.';
export function createApi({PeerClass=()=>globalThis.Peer,storage=globalThis.localStorage}={}){
 let peer=null,peerReady=null,connection=null,connecting=null,hostRoom=null,requestId=0;
 const pending=new Map();
 const read=()=>{try{return JSON.parse(storage.getItem('gq-pages-host')||'null')}catch{return null}};
 const save=()=>{if(hostRoom)try{storage.setItem('gq-pages-host',JSON.stringify(hostRoom))}catch{}};
 function receive(conn){conn.on('data',m=>{
  if(!m||m.type!=='request'||!Number.isSafeInteger(m.id)||typeof m.action!=='string')return;
  try{if(m.action==='start'||m.action==='next')throw error('Only the host can control the game.',403);
   const result=dispatch(hostRoom,m.action,m.data,m.token,bank);save();conn.send({type:'response',id:m.id,result});
  }catch(e){conn.send({type:'response',id:m.id,error:e.message,status:e.status||400})}
 });conn.on('error',()=>{});}
 function reset(){if(peer)peer.destroy();peer=null;peerReady=null;connection=null;connecting=null;for(const {reject,timer}of pending.values()){clearTimeout(timer);reject(error('The room connection closed.'))}pending.clear();}
 async function openPeer(id){
  if(peerReady)return peerReady;
  const Peer=PeerClass();if(!Peer)throw error('The multiplayer connection library did not load. Refresh with an internet connection.');
  peerReady=new Promise((resolve,reject)=>{
   const p=id?new Peer(id,{secure:true,debug:0}):new Peer({secure:true,debug:0});peer=p;
   const timeout=setTimeout(()=>{reject(error('The room service did not respond. Check your connection and refresh.'));reset()},15000);
   p.on('open',()=>{clearTimeout(timeout);resolve(p)});
   p.on('connection',conn=>{if(hostRoom)receive(conn);else conn.close()});
   p.on('error',e=>{clearTimeout(timeout);reject(error(friendly(e)));for(const req of pending.values()){clearTimeout(req.timer);req.reject(error(friendly(e)))}pending.clear()});
   p.on('disconnected',()=>{if(!p.destroyed)try{p.reconnect()}catch{}});
  });
  try{return await peerReady}catch(e){reset();throw e}
 }
 async function connect(code){
  if(connection?.open&&connection.peer===prefix+code)return connection;
  if(connecting)return connecting;
  connecting=(async()=>{
   const p=await openPeer();
   return new Promise((resolve,reject)=>{
    const conn=p.connect(prefix+code,{reliable:true,serialization:'json'});
    const timeout=setTimeout(()=>{conn.close();reject(error('Could not reach the host. Keep their tab open; try another network if needed.'))},15000);
    conn.on('open',()=>{clearTimeout(timeout);connection=conn;resolve(conn)});
    conn.on('error',e=>{clearTimeout(timeout);reject(error(friendly(e)))});
    conn.on('close',()=>{clearTimeout(timeout);if(connection===conn)connection=null;reject(error('The host disconnected. Waiting for them to return.'));for(const req of pending.values()){clearTimeout(req.timer);req.reject(error('The host disconnected. Waiting for them to return.'))}pending.clear()});
    conn.on('data',m=>{if(m?.type!=='response')return;const req=pending.get(m.id);if(!req)return;clearTimeout(req.timer);pending.delete(m.id);if(m.error)req.reject(error(m.error,m.status));else req.resolve(m.result)});
   });
  })();
  try{return await connecting}finally{connecting=null}
 }
 async function request(code,action,data,token){
  const conn=await connect(code);const id=++requestId;
  return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{pending.delete(id);reject(error('The host is not responding. They may need to reopen the game tab.'))},12000);pending.set(id,{resolve,reject,timer});conn.send({type:'request',id,action,data,token})});
 }
 return async function api(path,data,session){
  if(path==='rooms'&&data){reset();hostRoom=createRoom(data,bank);try{await openPeer(prefix+hostRoom.code)}catch(e){hostRoom=null;throw e}save();return {code:hostRoom.code,token:hostRoom.players[0].token};}
  const match=path.match(/^rooms\/([A-Z]{6})(?:\/(join|answer|start|next))?$/);if(!match)throw error('Invalid room code.',404);
  const code=match[1],action=match[2]||'state';
  if(!hostRoom){const saved=read();if(saved?.code===code&&saved.players?.some(p=>p.id===saved.host&&p.token===session?.token)){reset();hostRoom=saved;try{await openPeer(prefix+code)}catch(e){hostRoom=null;throw e}}}
  if(hostRoom?.code===code){if(!peer||peer.destroyed){reset();await openPeer(prefix+code)}const r=dispatch(hostRoom,action,data,session?.token,bank);save();return r}
  if(hostRoom){reset();hostRoom=null}
  return request(code,action,data,session?.token);
 };
}
