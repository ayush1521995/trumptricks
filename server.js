const http=require('http'),fs=require('fs'),path=require('path'),{WebSocketServer}=require('ws');
const html=fs.readFileSync(path.join(__dirname,'public','index.html'));
const srv=http.createServer((q,r)=>{r.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});r.end(html)});
const wss=new WebSocketServer({server:srv});
const rk=c=>+c.slice(1),su=c=>c[0],parse=h=>h?h.split(',').filter(Boolean):[];
const sortHand=a=>a.sort((x,y)=>'SHDC'.indexOf(su(x))-'SHDC'.indexOf(su(y))||rk(y)-rk(x));
function deal(){
  const d=[];for(const s of 'SHDC')for(let r=2;r<=14;r++)d.push(s+r);
  for(let i=d.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[d[i],d[j]]=[d[j],d[i]]}
  return{gid:Date.now(),hands:[0,1,2,3].map(i=>sortHand(d.slice(i*13,i*13+13)).join(',')),trump:'SHDC'[Math.floor(Math.random()*4)],
    turn:Math.floor(Math.random()*4),trick:[],tricks:[0,0,0,0],tw:[0,0,0,0],over:false,winner:-1}
}
function winner(trick,trump){
  let best=trick[0];
  for(const t of trick.slice(1)){const a=su(t.c),b=su(best.c);if(a===b?rk(t.c)>rk(best.c):(a===trump&&b!==trump))best=t}
  return best;
}
const rooms={};
const room=c=>rooms[c]||(rooms[c]={t:Date.now(),seats:[null,null,null,null],G:null,S:{matches:0,A:0,B:0,tA:0,tB:0,t:[0,0,0,0],w:[0,0,0,0],tw:[0,0,0,0],b:[0,0,0,0]}});
const isOn=(c,id)=>{for(const w of wss.clients)if(w.room===c&&w.pid===id&&w.readyState===1)return true;return false};
function push(c){
  const R=rooms[c];if(!R)return;
  const online=R.seats.map(s=>s?isOn(c,s.id):null);
  for(const ws of wss.clients){
    if(ws.room!==c||ws.readyState!==1)continue;
    const me=R.seats.findIndex(s=>s&&s.id===ws.pid);
    const G=R.G&&{...R.G,hands:R.G.hands.map((h,i)=>i===me?h:parse(h).map(()=>'X').join(','))};
    ws.send(JSON.stringify({seats:R.seats.map(s=>s&&{name:s.name}),online,me,G,S:R.S}));
  }
}
function play(R,me,c){
  const G=R.G;if(!G||G.over||G.turn!==me)return;
  const hands=G.hands.map(parse);let trick=(G.trick||[]).map(s=>{const[p,x]=s.split('-');return{p:+p,c:x}});
  if(trick.length===4)trick=[];
  const hand=hands[me];if(!hand.includes(c))return;
  if(trick.length&&su(c)!==su(trick[0].c)&&hand.some(x=>su(x)===su(trick[0].c)))return;
  hands[me]=hand.filter(x=>x!==c);trick.push({p:me,c});
  const n={...G,hands:hands.map(h=>h.join(',')),trick:trick.map(t=>t.p+'-'+t.c)};
  if(trick.length===4){
    const wt=winner(trick,G.trump),w=wt.p;n.turn=w;n.winner=w;
    n.tricks=[...G.tricks];n.tw=[...G.tw];
    n.tricks[w]++;
    if(su(wt.c)===G.trump&&su(trick[0].c)!==G.trump)n.tw[w]++;
    if(hands.every(h=>!h.length)){
      n.over=true;const s=R.S,a=n.tricks[0]+n.tricks[2],b=n.tricks[1]+n.tricks[3];
      s.matches++;a>b?s.A++:s.B++;s.tA+=a;s.tB+=b;
      for(let i=0;i<4;i++){s.t[i]+=n.tricks[i];s.tw[i]+=n.tw[i];s.b[i]=Math.max(s.b[i],n.tricks[i]);if((i%2===0)===(a>b))s.w[i]++}
    }
  }else{n.turn=(me+1)%4;n.winner=-1}
  R.G=n;
}
wss.on('connection',ws=>{
  ws.isAlive=true;ws.on('pong',()=>{ws.isAlive=true});
  ws.on('message',raw=>{
    let m;try{m=JSON.parse(raw)}catch(e){return}
    if(m.t==='join'){
      ws.room=String(m.room||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,8);ws.pid=String(m.pid||'').slice(0,40);
      if(!ws.room)return;room(ws.room);return push(ws.room);
    }
    if(!ws.room)return;const c=ws.room,R=room(c),me=R.seats.findIndex(s=>s&&s.id===ws.pid);R.t=Date.now();
    const nm=String(m.name||'Player').slice(0,14),i=+m.seat;
    if(m.t==='sit'){if(me<0&&i>=0&&i<4&&!R.seats[i])R.seats[i]={id:ws.pid,name:nm}}
    else if(m.t==='take'){if(me<0&&i>=0&&i<4&&R.seats[i]&&!isOn(c,R.seats[i].id))R.seats[i]={id:ws.pid,name:nm==='Player'?R.seats[i].name:nm}}
    else if(m.t==='leave'){if(me>=0&&(!R.G||R.G.over)){R.seats[me]=null;if(R.G)R.G=null}}
    else if(m.t==='end'){if(me>=0){R.G=null;R.seats=R.seats.map(s=>s&&isOn(c,s.id)?s:null)}}
    else if(m.t==='start'){if(me>=0&&R.seats.every(Boolean)&&(!R.G||R.G.over))R.G=deal()}
    else if(m.t==='play'&&me>=0)play(R,me,String(m.c));
    push(c);
  });
  ws.on('close',()=>{if(ws.room)push(ws.room)});
});
setInterval(()=>{for(const w of wss.clients){if(!w.isAlive){w.terminate();continue}w.isAlive=false;w.ping()}},25000);
setInterval(()=>{for(const c in rooms){const live=[...wss.clients].some(w=>w.room===c);if(!live&&Date.now()-rooms[c].t>6*3600e3)delete rooms[c]}},600000);
srv.listen(process.env.PORT||3000,()=>console.log('Trump Tricks running'));
