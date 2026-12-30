// Wavelength concept: mood rerouting for any artist or language.
// Three jobs, kept apart on purpose:
//   1. AI reads the words (api/ai.js, with a simple rule based reader as backup)
//   2. The browser listens to each preview and measures how soft or lively it is
//   3. Plain code draws the route and reroutes it
{
const $=(s,r=document)=>r.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const web=location.protocol.startsWith('http'),local=!web||/^(localhost|127\.)/.test(location.hostname);
// Deezer hides previews for requests from some countries, so local testing borrows the live server
const HOST=local?'https://wavelength-ten-mauve.vercel.app':'';

/* ---------- music catalog ---------- */
const store={get:(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}},set:(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}}};
const json=(u,o)=>fetch(u,o).then(r=>{if(!r.ok)throw new Error(r.status);return r.json()});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
// The catalog answers "quota exceeded" when it's busy. Wait and ask again, and never treat a failed lookup as "no such artist"
const patient=async ask=>{for(let k=0;;k++){let d;try{d=await ask()}catch(e){if(k>2)throw e}if(d&&!d.error)return d;if(k>2)throw new Error('catalog busy');await wait(1200*(k+1))}};
const find=(q,n=5)=>patient(()=>json(`${HOST}/api/deezer-search?limit=${n}&q=${encodeURIComponent(q)}`).then(d=>d)).then(d=>d.data||[]);
const jsonp=p=>new Promise((ok,no)=>{const n='dz'+Math.random().toString(36).slice(2),s=document.createElement('script'),end=()=>{delete window[n];s.remove()};window[n]=d=>{end();ok(d)};s.onerror=()=>{end();no(new Error('catalog'))};setTimeout(()=>{if(window[n]){window[n]=()=>{delete window[n]};s.remove();no(new Error('catalog slow'))}},9000);s.src=`https://api.deezer.com/${p}${p.includes('?')?'&':'?'}output=jsonp&callback=${n}`;document.head.append(s)});
const dz=p=>patient(()=>web?json('/api/deezer?path='+encodeURIComponent(p)).catch(()=>jsonp(p)):jsonp(p)).then(d=>d.data||[]);
const{norm,sim,pick,HEAVY,NOW,AFTER,LANGS}=WL;
// Artists found once are remembered on this device, so the same words always lead to the same artist
// v2: lists saved before the exact name rule could be missing the artist who was typed
const known=store.get('wl-artists-v2',{}),nobody=new Set();
const look=async q=>{const k=q.toLowerCase();if(known[k])return known[k];if(nobody.has(k))return[];const a=(await dz('search/artist?limit=15&q='+encodeURIComponent(q))).map(a=>({id:a.id,name:a.name,pic:a.picture_medium,fans:a.nb_fan,nb_fan:a.nb_fan}));if(a.length){a.sort((x,y)=>y.nb_fan-x.nb_fan);
 // the six best known, plus the exact name that was typed: Pradeep Kumar has far fewer followers here than A.R. Rahman
 const top=a.slice(0,6),same=a.find(x=>norm(x.name)==norm(q));if(same&&!top.includes(same))top.push(same);known[k]=top;const ks=Object.keys(known);if(ks.length>150)delete known[ks[0]];store.set('wl-artists-v2',known)}else nobody.add(k);return known[k]||a};
// Names the AI already recognised. A tiny namesake usually means a spelling slip, so try the first name too
const artist=async q=>{const best=f=>f.filter(a=>sim(q,a.name)>=.74).sort((a,b)=>b.nb_fan-a.nb_fan)[0];let c=best(await look(q));if((!c||c.nb_fan<1000)&&/\s/.test(q)){const d=best(await look(q.split(/\s+/)[0]));if(d&&d.nb_fan>(c?.nb_fan||0))c=d}return c};
const ALT=/karaoke|remix|lo-?fi|sped up|slowed|mashup|cover|instrumental|tribute|8d|ringtone|dj /i;
const clean=t=>t.replace(/\s*[\(\[].*$/,'').trim()||t;
const tidy=a=>{const seen=new Set(),out=[];for(const t of a){const k=norm(clean(t.title));if(seen.has(k))continue;seen.add(k);out.push(t)}const good=out.filter(t=>!ALT.test(t.title));return good.length>=10?good:out};
// The catalog files some singers who share a name under one profile. Titles can't separate them safely for every artist (tested on
// 18: it also dropped real Arijit Singh songs), so this runs only for profiles we know are mixed. Add others here when found.
// 4513306 is the Tamil singer Pradeep Kumar, mixed with a Bhojpuri singer and an old Hindi one
const SHARED={4513306:/\b(hindi|bhojpuri|nagpuri|pyaa?r|piyar|insaan|musafir|jawani|dulha|bhatar|tohar|milele|milto|kitna|lahariya|rahayichhi|panchhi|bahin|navdin|duar|jaem|nihare|inkar|sadi|penhiye|gulabi)\b|[\u0900-\u097F]/i};
const oneSinger=(d,a,langs=[])=>{const other=SHARED[a.id];if(!other||langs.includes('Hindi')&&!langs.some(l=>/Tamil|Telugu|Malayalam|Kannada/.test(l)))return d;return d.filter(t=>!other.test(`${t.title} ${t.album?.title||''}`))};
const byArtist=async(a,levels=[],langs)=>{const words=[...new Set([...levels.map(v=>v<34?'sad':v<62?'love':'party'),'sad','love'])];const[base,...more]=await Promise.all([find(a.name,100),...words.map(w=>find(a.name+' '+w,100).catch(()=>[]))]);const d=mix([base,...more]);const own=d.filter(t=>sim(a.name,t.artist.name)>=.85||norm(t.title).includes(norm(a.name)));return tidy(oneSinger(own.length>=8?own:d,a,langs)).map(t=>({...t,src:a.name}))};
const byMovie=async m=>tidy((await find(m,100)).filter(t=>norm(t.album.title+t.title).includes(norm(m))));
const WORD=v=>v<34?'sad songs':v<62?'love songs':'party';
const playlist=async(tries,must,keep=tidy)=>{for(const q of tries){const p=(await dz('search/playlist?limit=12&q='+encodeURIComponent(q))).find(x=>x.nb_tracks>=20&&must.every(m=>norm(x.title).includes(norm(m)))&&!COMMON.some(l=>LANGS.some(m=>must.includes(m))&&!must.includes(l)&&NAMED(l).test(x.title)));if(p)return keep(await dz(`playlist/${p.id}/tracks?limit=60`)).sort((a,b)=>(b.rank||0)-(a.rank||0))}return[]};
const byLang=async(l,levels,needs=[])=>{const era=needs.map(n=>n.match(/^Songs from the (.+)$/)?.[1]||(n=='Older songs only'?'old':'')).find(Boolean);
 if(needs.includes('No lyrics'))return playlist([`${l} instrumental`,'instrumental focus','instrumental study'],['instrumental'],a=>a);
 if(era)return playlist([`${l} ${era} songs`,`${l} ${era} hits`,`${l} ${era}`],[l,era.replace(/^(19|20)(?=\d0s)/,'')]);
 const word=v=>needs.includes('Leave out love songs')&&WORD(v)=='love songs'?'hits':WORD(v);
 return mix((await Promise.all([...new Set(levels.map(word))].map(w=>playlist([`${l} ${w}`,`${l} hits`],[l])))).filter(a=>a.length))};
/* ---------- is this song really in their language? ----------
   People name playlists loosely, so "Tamil hits" can hold Telugu songs. api/languages.js counts how many playlists of each
   language a song is in. A song that clearly belongs to a language they didn't choose is left out. When it isn't clear, or the
   counts didn't arrive, the song stays */
const COUNTS={};let counted=null;
const tidyKey=x=>norm(x).replace(/ /g,''),songKey=(t,a)=>`${tidyKey(String(t).replace(/\s*[([].*$/,'')||t).slice(0,24)}|${tidyKey(a).slice(0,6)}`;
const COMMON=LANGS.filter(l=>!/Korean|Spanish/.test(l)),NAMED=l=>new RegExp('\\b'+l+'\\b','i');
const loadCounts=()=>{const want=[...new Set([...S.langs,...COMMON])].filter(l=>!COUNTS[l]);if(!S.langs.length||!want.length)return counted=counted||Promise.resolve();
 return counted=(async()=>{for(let i=0;i<want.length;i+=3)await Promise.all(want.slice(i,i+3).map(async l=>{try{const c=await fetch(`${web?'':HOST}/api/languages?l=${l}`);if(c.ok)COUNTS[l]=(await c.json()).songs}catch{}}))})()};
const wrongLang=(t,langs)=>{const said=`${t.title} ${t.album?.title||''}`,named=COMMON.filter(l=>l!='English'&&NAMED(l).test(said)),ok=l=>langs.includes(l)||l=='Punjabi'&&langs.includes('Hindi')||l=='Hindi'&&langs.includes('Punjabi');
 if(named.length)return!named.some(ok);if(!langs.every(l=>COUNTS[l]))return false;
 const k=songKey(t.title,t.artist.name||t.artist),n=l=>COUNTS[l]?.[k]||0,mine=Math.max(...langs.map(n)),other=Math.max(0,...Object.keys(COUNTS).filter(l=>!ok(l)).map(n));return other>=2&&other>=2*mine||other>=3&&other>=1.5*mine};
// never empties a route: if too little is left, the songs stay as they were
const inTheirs=async(raw,langs,keep=14,wait=5500)=>{if(!langs?.length||!raw.length)return raw;await Promise.race([counted||loadCounts(),new Promise(r=>setTimeout(r,wait))]);const left=raw.filter(t=>!wrongLang(t,langs));return left.length>=Math.min(keep,raw.length)||left.length>=raw.length*.6?left:raw};
const shuffle=a=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
const mix=a=>{const o=[];for(let i=0;a.some(x=>i<x.length);i++)a.forEach(x=>x[i]&&o.push(x[i]));return o};

/* ---------- listening: how soft or lively is each preview? ---------- */
const heard=store.get('wl-lift',{});
const measure=async url=>{const r=(await fetch(url)).body.getReader(),parts=[];let n=0;while(n<200000){const{done,value}=await r.read();if(done)break;parts.push(value);n+=value.length}r.cancel().catch(()=>{});
 const b=await new OfflineAudioContext(1,1,22050).decodeAudioData(await new Blob(parts).arrayBuffer()),x=b.getChannelData(0),H=512;let prev=0,last=0,sum=0;const N=Math.floor(x.length/H);
 // average jump in high frequency energy: beats, claps and plucks push it up, held notes keep it low
 for(let i=0;i<N;i++){let e=0;for(let k=i*H;k<i*H+H;k++){const d=x[k]-prev;e+=d*d;prev=x[k]}const v=Math.sqrt(e/H);if(i)sum+=Math.max(0,v-last);last=v}
 return Math.max(0,Math.min(100,100*Math.log(Math.max(1e-6,sum/N)*500)/Math.log(10)))};
const refresh=async t=>{const d=await find(`${clean(t.title)} ${t.artist}`,8);const m=d.find(x=>x.id==t.id&&x.preview)||d.find(x=>x.preview&&sim(clean(t.title),clean(x.title))>=.8);if(m){t.preview=m.preview;t.at=Date.now()}return m};
const slim=t=>({id:t.id,title:clean(t.title),artist:t.artist.name,cover:t.album?.cover_medium||'',preview:t.preview||'',link:t.link,at:Date.now(),...(t.src?{src:t.src}:{}),...(t.lang?{lang:t.lang}:{}),...(t.rel?{rel:1}:{})});
const listen=async(raw,want,tick)=>{const list=raw.slice(0,want).map(slim),ok=[];let i=0,n=0;await Promise.all(Array.from({length:6},async()=>{while(i<list.length){const t=list[i++];try{if(!t.preview&&!await refresh(t))throw 0;t.raw=heard[t.id]??=Math.round(await measure(t.preview));ok.push(t)}catch{}tick(++n,list.length,ok)}}));
 store.set('wl-lift',heard);return rank(ok)};
// "light" for a loud artist still has to mean their lighter songs, so blend the measured level with its place in this pool
const rank=a=>{const s=[...a].sort((x,y)=>x.raw-y.raw);s.forEach((t,i)=>t.lift=Math.round(.5*t.raw+50*i/Math.max(1,s.length-1)));return a};

/* ---------- reading the mood: the AI first, the simple reader in reader.js as backup ---------- */
// When they're staying with a feeling, Recover still offers a slow way out
const paths=(s,g)=>[s+(g-s)*.12,Math.abs(s-g)>=8?g:s<50?62:24,Math.min(70,Math.max(34,(s+g)/2+8)),94];
const ai_read=async(text,taste)=>{const c=new AbortController(),k=setTimeout(()=>c.abort(),9000);try{const d=await json('/api/ai',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text,languages:taste}),signal:c.signal});const gone=[],who=async a=>(await Promise.all((a||[]).slice(0,4).map(async x=>{const f=await artist(x);if(!f)gone.push(x);return f}))).filter(Boolean);
 return{...await WL.combine(text,WL.fromAI(d,taste),taste),artists:await who(d.artists),avoid:await who(d.avoid_artists),missed:gone}}finally{clearTimeout(k)}};
const read=async(text,taste)=>{const x=(web?await ai_read(text,taste).catch(e=>{if(/catalog/.test(e.message))throw e}):0)||await WL.read(text,taste,{look,film:async q=>(await byMovie(q)).length});const r=WL.settle({...x,text},taste);r.note=[r.missed.length?`I couldn’t find “${r.missed.join('” or “')}”. If that’s an artist, tap + Artist.`:'',r.note,...limits(r)].filter(Boolean).join(' ');return r};
// Say plainly what can't be done yet, instead of ignoring the request
const limits=r=>r.needs.map(n=>/minutes long/.test(n)?'I can’t match an exact length yet.':n=='Mix for a group'?'I’m mixing your languages so there’s something for everyone.':/^(Older songs only|Songs from|No lyrics)/.test(n)&&(r.artists.length||r.movie)?`I can’t filter one artist by “${n.toLowerCase()}” yet.`:/^Leave out|^Clean|^No lyrics/.test(n)?n+'.':'');
const allowed=r=>t=>!(r.needs.includes('Clean songs only')&&(t.explicit_lyrics||[1,4].includes(t.explicit_content_lyrics)))&&!r.avoid.some(a=>sim(a.name,t.artist.name)>=.85||norm(t.title).includes(norm(a.name)));
// Artists chosen on the first screen are a gentle push. If the request itself names an artist or a film, or a name we
// couldn't find, they stay out completely. Artists added afterwards with "+ Artist" join them instead of replacing them
const faves=r=>r.artists.length&&(r.named||r.asked)||r.movie||r.pick||r.tour||r.missed?.length||r.needs.some(n=>/^(No lyrics|Older|Songs from|Leave out love)/.test(n))?[]:S.likes.filter(a=>![...(r.removed||[]),...r.avoid,...r.artists].some(b=>sim(b.name,a.name)>=.85));
const similar=async a=>{const near=(await dz(`artist/${a.id}/related?limit=6`)).slice(0,3);return mix(await Promise.all(near.map(b=>find(b.name,50).then(d=>tidy(d.filter(t=>sim(b.name,t.artist.name)>=.85))).catch(()=>[]))))};
const gather=async(r,tick,first)=>{let raw=[],mine=[];const like=shuffle(faves(r)).slice(0,3),alone=like.length>0&&!r.langs.length&&!r.artists.length;
 // in a language they asked for, a favourite only counts if they are already among that language's songs
 if(like.length&&!r.asked)mine=mix(await Promise.all(like.map(a=>byArtist(a,[r.g,r.s],r.langs).catch(()=>[])))).filter(allowed(r));
 if(alone)raw=mix(await Promise.all(like.map(a=>similar(a).catch(()=>[]))));
 if(r.movie)raw=await byMovie(r.movie);if(r.artists.length)raw=mix([raw,...await Promise.all(r.artists.map(a=>byArtist(a,[r.g,r.s],r.langs)))]);
 if(!raw.length&&!(alone&&mine.length))raw=mix(await Promise.all((r.langs.length?r.langs:['English']).slice(0,4).map(l=>byLang(l,[r.s,r.g],r.needs).catch(()=>[]))));
 raw=raw.filter(allowed(r));if(!r.movie&&!r.needs.includes('No lyrics')){raw=await inTheirs(raw,r.langs);mine=await inTheirs(mine,r.langs)}if(!raw.length&&!mine.length)throw new Error('none');
 // songs not heard lately go first, so there is always something new to offer
 const old=new Set(S.history.flatMap(h=>h.all)),fresh=raw.filter(t=>!old.has(t.id)),want=mine.length||r.artists.length>1?36:r.artists.length?40:32,top=Math.round(want*.6);
 // mostly the best known new songs, plus a random handful from further down
 raw=[...fresh.slice(0,top),...shuffle(fresh.slice(top)),...shuffle(raw.filter(t=>old.has(t.id)))];
 if(mine.length){const m=mine.filter(t=>!old.has(t.id));raw=[...shuffle((m.length>=8?m:mine).slice(0,30)).slice(0,raw.length?12:36),...raw]}
 if(first)raw=[first,...raw];
 // the same song can sit in several playlists, or be released twice, so keep one of each
 const seen=new Set();raw=raw.filter(t=>{const k=norm(clean(t.title))+'|'+norm(t.artist.name);return!seen.has(t.id)&&!seen.has(k)&&seen.add(t.id)&&seen.add(k)});
 const pool=await listen(raw,want,tick);pool.forEach(t=>{const a=like.find(a=>a.name==t.src||sim(a.name,t.artist)>=.85);if(a&&!r.artists.some(b=>b.name==t.src))t.fav=a.name});r.push=!like.length?0:alone?4:r.artists.length?2:3;return pool};

/* ---------- the route ---------- */
// Tour songs: real tracks, with levels measured earlier by the same listening code
const SAVED=[[3191972361,'Tum Hi Ho','Arijit Singh',19,'ad8ebbaa26ac316a96849f12eeb5f63d'],[3183576881,'Kabira','Tochi Raina',24,'a839b730dec3b9c369e0331b1b563fb2'],[1828361287,'Kesariya','Pritam',41,'798bbbf25e2eba0c25ac7be1a8f8e89c'],[133088188,'Channa Mereya','Pritam',54,'4576636ed52906c428f2ba6a3be748ff'],[138812037,'Enna Sona','A.R. Rahman',28,'23503f3555c5810eeb921643d114ecdb'],[3183576851,'Badtameez Dil','Benny Dayal',100,'a839b730dec3b9c369e0331b1b563fb2'],[3183576861,'Balam Pichkari','Vishal Dadlani',68,'a839b730dec3b9c369e0331b1b563fb2'],[3183576871,'Ilahi','Arijit Singh',60,'a839b730dec3b9c369e0331b1b563fb2'],[3885088391,'Ranjha','Diljit Dosanjh',53,'0271a19f7f0e28d5a7f21374760b8870'],[1461745672,'Lover','Diljit Dosanjh',83,'a8cf2b35efa2c9a9bc1c9b0bcbee93ca'],[1022106712,'G.O.A.T.','Diljit Dosanjh',99,'87516b74e8e95b373c57a5b74ff2a769'],[2670581152,'En Kadhale','A.R. Rahman',0,'b5b5353c46c958fe335815ddf88825c5'],[15565939,'Po Nee Po','Anirudh Ravichander',51,'10f8fb806cb7b32b0fb3d754a2fc6f43'],[545072332,'Othaiyadi Pathayila','Dhibu Ninan Thomas',15,'28e0afddaa81edb5452465ab094a9056'],[3572203821,'Selfie Pulla','Anirudh Ravichander',90,'22e70554ce65382d679e584bf901d0ad'],[725042602,'Udhungada Sangu','Anirudh Ravichander',76,'f74f8ea5507f7f99495b5ae418a22dea'],[3128095,'Sparks','Coldplay',20,'970dce98eeea6729244c0ae71707a83d'],[3106505,'Fix You','Coldplay',8,'8a1a3e7c5e46b5f763328d95431ac19a'],[3128096,'Yellow','Coldplay',33,'970dce98eeea6729244c0ae71707a83d'],[3157972,'Viva La Vida','Coldplay',28,'eede3cd0dc3a5a87c7a5b1085b022e2d'],[1031382712,'cardigan','Taylor Swift',31,'290abe93bdda84bb8b170f30a4998c4c'],[737967292,'Cruel Summer','Taylor Swift',48,'6111c5ab9729c8eac47883e4e50e9cf8'],[142706538,'Something Just Like This','Coldplay',39,'2ae6c01a51296a7ec6d89c96a4fac32c']];
const samples=()=>rank(SAVED.map(([id,title,artist,raw,c])=>({id,title,artist,raw,cover:`https://cdn-images.dzcdn.net/images/cover/${c}/250x250-000000-80-0-0.jpg`,preview:'',at:0})));
const TOUR=()=>({text:'',now:'Drained',s:16,goal:'Fresh',g:74,best:1,hear:'You’re running low after work, and you want to feel fresh again.',note:'',artists:[],avoid:[],needs:[],movie:'',langs:['Hindi','Tamil','English'],tour:true});
let T=samples();
// Four ways to travel, in the listener's own voice. When they already are where they want to be, the second one offers a gentle change
const P=[['Stay with it','No change, just company'],['Ease me there','Slowly, song by song'],['Meet me halfway','A small shift, nothing big'],['Take me away','Something lively, fast']];
const way=(r,i)=>i==1&&r.best==0?(r.s<50?['Lift me slowly','A little brighter each song']:['Slow me down','A little softer each song']):P[i];
// Where each way ends, in one word
const goalOf=(r,p)=>p==r.best?r.goal:p==0?(/start/i.test(r.now)?'Same mood':r.now):p==1?(r.s<50?'Lifted':'Settled'):p==2?'In between':'Energised';
const ease=x=>x*x*(3-2*x);
const curve=(p,s,e,n=8,hold=.12)=>Array.from({length:n},(_,i)=>{const x=i/Math.max(1,n-1);return s+(e-s)*(p==1?ease(Math.max(0,(x-hold)/(1-hold))):p==2?ease(x)+Math.sin(x*9)*.12*(1-x):p==3?1-Math.pow(1-x,4):x)});
const fill=(g,used,ban,near)=>g.map(v=>{let b=-1,d=1e9;T.forEach((t,i)=>{if(used.includes(i)||ban.includes(t.artist))return;const c=Math.abs(t.lift-v)-(near.includes(i)?3:0);if(c<d){d=c;b=i}});if(b>=0)used.push(b);return b}).filter(i=>i>=0);
/* ---------- remembering: only what the person chose to keep, and only for a similar mood ---------- */
const both=o=>o.length<2?o.join(''):o.slice(0,-1).join(', ')+' and '+o.at(-1);
const zone=v=>v<34?'soft':v<62?'middle':'lively',moment=r=>r.tuned?'tuned '+zone(r.s):/start/i.test(r.now)?'to '+zone(r.g):'from '+zone(r.s);
const recall=r=>{const m=S.learned.filter(x=>x.moment==moment(r)),asked=n=>r.artists.some(a=>sim(a.name,n)>=.85);
 return{slow:m.some(x=>x.slow),early:false,ban:[...new Set(m.flatMap(x=>x.ban))].filter(n=>!asked(n)),songs:m.flatMap(x=>x.songs)}};
const recallText=r=>{const m=recall(r),o=[];if(m.slow&&Math.abs(r.s-r.g)>=8)o.push('starting slower');const gone=m.ban.filter(n=>T.some(t=>t.artist==n));if(gone.length)o.push('leaving out '+gone.join(' and '));const here=m.songs.filter(x=>T.some(t=>t.id==x.id));if(here.length)o.push(here.length==1?`skipping “${here[0].title}”`:`skipping ${here.length} songs that weren’t you`);return both(o)};
const taste=store.get('wl-taste',null);
// "check in sooner" was a lesson before 30 Dec. It made the question appear after one skip, so old ones are let go
const noSooner=l=>String(l||'').replace(/(,? and )?check in sooner, because your mood turned partway( and )?/,'');
let S={scr:taste?'home':'setup',r:TOUR(),p:1,g:[],q:[],i:0,on:false,snd:true,quick:0,asked:0,heard:[],any:false,back:false,skip:[],ban:[],why:{},old:null,msg:'',sheet:'',undo:null,log:'',ans:'',kept:'',fixd:'',fresh:false,step:0,hl:true,view:store.get('wl-view',''),saved:store.get('wl-routes',[]),learned:store.get('wl-learned',[]).map(x=>x.early?{...x,early:false,l:noSooner(x.l)}:x).filter(x=>x.slow||x.songs?.length||x.ban?.length),history:store.get('wl-history',[]),hid:0,slow:false,nope:[],turned:false,mem:{slow:false,early:false,ban:[],songs:[]},langs:taste?.langs||[],likes:taste?.likes||[],picks:[],load:null};
/* earlier routes: every request gets new songs, and the Library keeps the ones worth hearing again */
const keyOf=r=>zone(r.s)+'|'+(r.artists.map(a=>a.id).sort().join()||norm(r.movie)||r.langs.join());
const before=r=>r.tour?[]:S.history.filter(h=>h.key==keyOf(r));
const record=()=>{if(S.r.tour||!S.hid)return;const h=S.history.find(x=>x.id==S.hid);if(!h)return;h.all=[...new Set([...(h.all||[]),...S.q.map(i=>T[i].id)])];h.songs=S.q.filter((_,i)=>!S.skip.includes(i)).map(i=>{const{id,title,artist,cover,link,raw,lift}=T[i];return{id,title,artist,cover,link,raw,lift,preview:'',at:0}});h.g=S.g.filter((_,i)=>!S.skip.includes(i));h.goal=S.goal;h.ans=S.ans;store.set('wl-history',S.history)};
// One rule for a song: 20 seconds or more is heard, less is skipped. A song that was jumped over is neither, only not played
// between two songs the player still holds the old one's time, so a time only counts for the song that is loaded
let loaded=0;const playedFor=()=>loaded==T[S.q[S.i]]?.id&&cur==loaded?au.currentTime:0;
const PLAYED=20,heardAt=()=>Math.min(PLAYED,(au.duration||30)*.67);
const heardNow=()=>{if(S.heard.includes(S.i))return;S.heard.push(S.i);S.skip=S.skip.filter(x=>x!=S.i);S.quick=0;const e=$('.onemore');if(e)e.outerHTML=S.r.pick?'':`<span>${toGo()}</span>`;enjoyed()};
const missedOnes=()=>S.q.map((_,i)=>i).filter(i=>!S.heard.includes(i)&&!S.skip.includes(i));
const partly=()=>!S.r.pick&&!S.any&&S.heard.length<S.q.length/2;
// after "Play the ones I missed", only those play
const after=()=>S.back?missedOnes().find(i=>i>S.i)??missedOnes().find(i=>i!=S.i)??-1:S.i<S.q.length-1?S.i+1:-1;
const enjoyed=()=>{const h=S.history.find(x=>x.id==S.hid),id=T[S.q[S.i]]?.id;if(h&&id&&!h.played.includes(id))h.played.push(id)};
// Every request gets new songs, whatever the mood was last time. At most two can come back: ones they played through
// for this same mood, never first or last. Among songs that suit a spot equally well, the choice is random
const freshPick=(g,past)=>{const bar=barred(),at=id=>T.findIndex(t=>t.id==id),liked=[...new Set(past.filter(h=>h.ans!='no').flatMap(h=>h.played))].map(at).filter(i=>i>=0&&!bar.includes(i));let use=S.r.tour?[]:S.history;const all=use.length;
 const heard=()=>[...new Set(use.flatMap(h=>h.all.map(at)).filter(i=>i>=0))];while(use.length&&T.length-new Set([...bar,...heard()]).size<g.length)use=use.slice(0,-1);
 S.r.short=use.length<all;const used=[...bar,...heard()],q=[],spots=zone(S.r.s)=='soft'?[3,5]:[4],push=S.r.push&&T.some(t=>t.fav);
 g.forEach((v,i)=>{const pool=liked.filter(x=>!q.includes(x));let x;if(spots.includes(i)&&i<g.length-1&&pool.length)x=pool.sort((a,b)=>Math.abs(T[a].lift-v)-Math.abs(T[b].lift-v))[0];else{let near=T.map((t,j)=>j).filter(j=>!used.includes(j)&&!S.mem.ban.includes(T[j].artist)).sort((a,b)=>Math.abs(T[a].lift-v)-Math.abs(T[b].lift-v));if(push){const have=q.filter(j=>T[j].fav),at=S.r.push>3?[0,2,4,6]:S.r.push<3?[2,6]:[0,2,6],due=at.filter(k=>k<=i).length,fits=near.filter(j=>T[j].fav&&Math.abs(T[j].lift-v)<=(!have.length&&i>=6?35:have.some(k=>T[k].fav==T[j].fav)?15:22)),
   // the mood comes first: a favourite only gets the spot if one of their songs suits it
   other=fits.filter(j=>!have.some(k=>T[k].fav==T[j].fav));const rest=near.filter(j=>!T[j].fav);near=have.length<due&&fits.length?(other.length?other:fits).slice(0,3):rest.length?rest:near}
  // several artists asked for: give the ones heard least so far the next turn, as long as the song suits the mood
  if(S.r.artists.length>1&&!T[near[0]]?.fav){const n=j=>q.filter(k=>T[k].src==T[j].src).length,ok=near.filter(j=>Math.abs(T[j].lift-v)<=15),least=Math.min(...ok.map(n));if(ok.length)near=ok.filter(j=>n(j)==least)}
  x=near[S.r.tour?0:Math.floor(Math.random()*Math.min(4,near.length))]}if(x!=null){q.push(x);used.push(x)}});return q};
const barred=()=>{const ids=S.mem.songs.map(x=>x.id),out=[];T.forEach((t,i)=>{if(ids.includes(t.id))out.push(i)});return out};
// All four routes are planned with real songs as soon as the songs are here, so people choose between journeys they can see
const plan=p=>{const r=S.r,n=Math.min(8,T.length);S.mem=r.tour?{slow:false,early:false,ban:[],songs:[]}:recall(r);const left=T.filter(t=>!S.mem.ban.includes(t.artist)&&!S.mem.songs.some(x=>x.id==t.id)).length;if(left<n)Object.assign(S.mem,{ban:[],songs:[]});
 const g=curve(p,r.s,paths(r.s,r.g)[p],n,S.mem.slow?.42:.12),q=freshPick(g,before(r));return{g:g.slice(0,q.length),q}};
let planned={};
const ways=()=>{const r=S.r,k=[r.s,r.g,S.history.length,JSON.stringify(S.learned)].join('|');if(planned.k!=k||planned.T!=T)planned={k,T,all:P.map((_,i)=>plan(i))};return planned.all};
const start=p=>{const r=S.r,{g,q}=ways()[p];Object.assign(S,{p,g,q:[...q],i:0,on:false,quick:0,asked:0,heard:[],any:false,back:false,skip:[],ban:[...S.mem.ban],slow:false,nope:[],turned:false,why:{},old:null,msg:'',sheet:'',undo:null,log:'',ans:'',kept:'',fixd:'',fresh:true,goal:goalOf(r,p),scr:'play'});
 logRoute()};
const logRoute=()=>{const r=S.r;if(!r.tour){S.hid=Date.now();const k=keyOf(r);let seen=0;S.history=[{id:S.hid,key:k,at:S.hid,all:[],songs:[],g:[],goal:S.goal,played:[],ans:''},...S.history].filter(h=>h.key!=k||++seen<5).slice(0,24);record()}else S.hid=0};
const only=()=>S.r.push?'':S.r.artists.length==1&&!S.r.movie?S.r.artists[0].name:S.r.movie?S.r.movie:'';
// Two quick skips in an ordinary mix: move away from what they skipped
const otherKind=()=>{const snap=JSON.stringify({...S,sheet:'',undo:null,picks:[],learned:[],history:[]}),i=S.i;if(!S.skip.includes(i))S.skip.push(i);const bad=S.skip.slice(-2).map(k=>T[S.q[k]]),lv=S.g[i],first=S.skip.slice(-2).includes(0),mean=bad.reduce((a,t)=>a+t.lift,0)/bad.length;
 // if the song they tapped was skipped too, try a different energy. If not, get closer to that song
 const to=first?(mean<50?Math.min(95,lv+35):Math.max(5,lv-35)):lv,ban=[...new Set([...S.ban,...bad.map(t=>t.artist).filter(n=>first||!sameArtist(n,T[S.q[0]].artist))])],m=queueUp(7,to,S.q.slice(0,i+1),ban);
 if(!m.length){S.sheet='';return finish()}
 Object.assign(S,{q:[...S.q.slice(0,i+1),...m],g:[...S.g.slice(0,i+1),...m.map(()=>to)],i:i+1,ban,quick:0,sheet:'',undo:snap,scr:'play',msg:first?`Changed. ${to>lv?'Livelier':'Softer'} songs, from other artists.`:`Changed. Closer to “${S.r.pick}”, from other artists.`})};
const staying=()=>{let k=S.i;while(k>0&&(k==S.i||S.skip.includes(k)))k--;return Math.abs(S.g.at(-1)-(k==S.i||S.skip.includes(k)?S.r.s:S.g[k]))<8};
const reroute=(kind,arg)=>{const snap=JSON.stringify({...S,sheet:'',undo:null,picks:[],learned:[],history:[]}),i=S.i,rest=S.q.slice(i+1),old=S.g.slice(),end=arg?arg[1]:S.g.at(-1);if(!S.skip.includes(i))S.skip.push(i);
 let k=i;while(k>0&&S.skip.includes(k))k--;const cur=S.skip.includes(k)?S.r.s:S.g[k];let r=S.g.length-i-1,ng,ban=S.ban;const bad=T[S.q[i]].artist;
 if(kind=='song'){if(!only()&&T.filter(t=>t.artist!=bad&&!ban.includes(t.artist)).length>r+S.q.length)ban=[...ban,bad];ng=[S.g[i],...S.g.slice(i+1)]}
 else if(kind=='soon')ng=Math.abs(end-cur)<8?[cur-8,cur-8,...Array(r).fill(cur)].map(v=>Math.max(0,v)):[cur,cur+(end-cur)*.05,...Array.from({length:r},(_,j)=>cur+(end-cur)*ease((j+1)/r))];
 else{r=Math.max(4,r);ng=Array.from({length:r},(_,j)=>cur+(end-cur)*ease((j+1)/r))}
 if(kind=='soon')S.slow=true;if(kind=='mood')S.turned=true;if(kind=='song'&&ban.length==S.ban.length){const both=[i,...(S.quick>1&&S.skip.includes(i-1)?[i-1]:[])].map(k=>T[S.q[k]]);S.nope=[...S.nope,...both.filter(t=>!S.nope.some(x=>x.id==t.id)).map(t=>({id:t.id,title:t.title}))]}
 const nq=fill(ng,[...S.q.slice(0,i+1),...barred()],ban,rest);if(!nq.length)return finish();ng=ng.slice(0,nq.length);const up=end>=cur,banned=ban.length>S.ban.length;
 const why=kind=='soon'?(Math.abs(end-cur)<8?'Gentler, because it was too much':up?'Gentler, because it moved too fast':'Slower to settle, because it moved too fast'):kind=='song'?(only()?'Same mood, still '+only():banned?'Same mood, different artist':'Same mood, different song'):'Heading to '+arg[0].toLowerCase();
 S.why={};nq.forEach(x=>{if(!rest.includes(x))S.why[x]=why});Object.assign(S,{g:[...S.g.slice(0,i+1),...ng],q:[...S.q.slice(0,i+1),...nq],i:i+1,ban,old,quick:0,sheet:'',log:kind,undo:snap,fresh:true,scr:'play'});if(arg)S.goal=arg[0];
 S.msg=kind=='soon'?(Math.abs(end-cur)<8?'Rerouted. Two gentler songs next.':up?'Rerouted. Two gentler songs before the lift.':'Rerouted. Two more songs before it slows.'):kind=='song'?(only()?`Rerouted. Same mood, still ${only()}.`:banned?`Rerouted. Same mood, without ${bad}.`:'Rerouted. Same mood, different song.'):`Rerouted. Now heading to ${arg[0].toLowerCase()}.`};
// What this route taught us, in a form the next route can actually use
const lesson=()=>{const f=S.fixd,skipped=S.skip.map(i=>T[S.q[i]]).map(t=>({id:t.id,title:t.title}));return{slow:S.slow||f=='It moved too fast',early:false,ban:S.ban.filter(b=>!S.mem.ban.includes(b)),songs:f=='The songs weren’t me'?skipped:S.nope}};
const lessonText=()=>{const L=lesson(),o=[];if(L.slow)o.push('start slower');if(L.ban.length)o.push('leave out '+L.ban.join(' and '));if(L.songs.length)o.push(L.songs.length==1?`skip “${L.songs[0].title}”`:`skip the ${L.songs.length} songs that weren’t you`);
 const w=S.r.tuned?`you tune in to something ${{soft:'soft',middle:'in between',lively:'lively'}[zone(S.r.s)]}`:S.r.pick?`you play “${S.r.pick}”`:/start/i.test(S.r.now)?`you want to feel ${S.r.goal.toLowerCase()}`:`you’re feeling ${S.r.now.toLowerCase()}`;return o.length?`Next time ${w}, I’ll ${both(o)}.`:S.fixd=='The songs weren’t me'?'You didn’t skip any songs, so I don’t know which ones missed. Try “+ Artist” next time.':`This route works when ${w}.`};
// Keeping a route keeps its songs, minus the ones they skipped, plus a few spares so it can still be rerouted
// A saved route is like a small playlist: it gets a name, which can be changed now or later
const FULL=50;
// No name, no saving: the button rests and a line says why. Nothing is deleted
const needName=i=>{const none=!i.value.trim(),b=$(i.id=='rname'?'[data-a=keep][data-v=yes]':'.sheet [data-a=close]'),p=$('#noname');if(b)b.disabled=none;if(p)p.hidden=!none;i.setAttribute('aria-invalid',none);return none};
const NONAME='<p class="hint" id="noname" role="status" hidden>Give your route a name to save it.</p>';
const nameOf=()=>S.r.pick?`More like “${S.r.pick}”`:(S.r.tuned&&S.r.now==S.goal?TUNED:S.r.now==S.goal?'Feeling '+S.goal.toLowerCase():S.r.now+' to '+S.goal.toLowerCase())+(only()?', '+only():'');
const keepSongs=()=>{let at=S.q.map((_,i)=>i).filter(i=>!S.skip.includes(i));if(at.length<4)at=S.q.map((_,i)=>i);const flat=i=>{const{id,title,artist,cover,link,raw,lift}=T[i];return{id,title,artist,cover,link,raw,lift,preview:'',at:0}},mine=at.map(i=>S.q[i]),{removed,...r}=S.r;r.tour=false;
 return{id:Date.now(),songs:mine.map(flat),spare:T.map((_,i)=>i).filter(i=>!S.q.includes(i)).slice(0,16).map(flat),g:at.map(i=>S.g[i]),r,goal:S.goal}};
const replay=v=>{const k=S.saved.find(x=>x.id==v);if(!k)return;run++;T=[...k.songs,...k.spare].map(t=>({...t}));cur='';
 Object.assign(S,{r:{...k.r},p:k.r.best,g:[...k.g],q:k.songs.map((_,i)=>i),i:0,on:true,quick:0,asked:0,heard:[],any:false,back:false,skip:[],ban:[],slow:false,nope:[],turned:false,why:{},old:null,msg:'',sheet:'',undo:null,log:'',ans:'',kept:'',fixd:'',fresh:true,goal:k.goal,mem:{slow:false,early:false,ban:[],songs:[]},scr:'play'});logRoute()};
// A refresh, or closing the page, should not lose the songs. The route waits in the small player, paused
const FLAT=t=>({id:t.id,title:t.title,artist:t.artist,cover:t.cover,link:t.link,raw:t.raw,lift:t.lift,preview:'',at:0,...(t.fav?{fav:t.fav}:{}),...(t.src?{src:t.src}:{}),...(t.lang?{lang:t.lang}:{}),...(t.rel?{rel:1}:{})});
const hold=()=>{if(S.r.tour||S.scr=='load')return;if(!S.q.length||S.kept){if(held)store.set('wl-now',null);held='';return}
 const rest=T.map((_,i)=>i).filter(i=>!S.q.includes(i)).slice(0,24),all=[...S.q,...rest],{removed,...r}=S.r,why={};S.q.forEach((x,i)=>{if(S.why[x])why[i]=S.why[x]});
 const now=JSON.stringify({songs:all.map(i=>FLAT(T[i])),n:S.q.length,done:S.scr=='done',s:{r,why,p:S.p,g:S.g,i:S.i,goal:S.goal,asked:S.asked,skip:S.skip,heard:S.heard,any:!!S.any,back:!!S.back,ban:S.ban,old:S.old,msg:'',slow:S.slow,nope:S.nope,turned:S.turned,mem:S.mem,hid:S.hid,ans:S.ans,fixd:S.fixd}});
 if(now!=held){held=now;store.set('wl-now',JSON.parse(now))}};
let held='';
const pickUp=()=>{const k=store.get('wl-now',null);if(!k?.songs?.length||!k.s?.r)return;held='-';T=k.songs;Object.assign(S,k.s,{q:Array.from({length:k.n},(_,i)=>i),on:false,sheet:'',undo:null,scr:k.done?'done':'home'});if(S.r.tuned&&S.q.length==1&&!k.done)S.half=true};
const finish=()=>{record();if(S.r.pick){S.on=false;S.sheet='';return toast('That’s the end of this mix.')}S.on=false;S.scr='done';S.sheet=''};
// One rule, every time: two quick skips in a row ask what's off. No limit, no exceptions, and the first one says so
const skip=()=>{if(building())return toast('Finding more songs like this one…');const early=!S.heard.includes(S.i)&&playedFor()<heardAt();if(!early&&!S.heard.includes(S.i))heardNow();S.quick=early?S.quick+1:0;topUp();const to=after(),drop=()=>{if(early&&!S.skip.includes(S.i))S.skip.push(S.i)};if(to<0){drop();return finish()}if(S.quick>=2){S.sheet='why';return}drop();S.i=to;S.fresh=false;S.msg=''};
// said in the line under the route, where it covers no buttons, and gone once the next song counts as heard
const ONEMORE='<span class="did onemore" role="status">Skip one more and I’ll ask what’s off</span>';

/* ---------- playing ---------- */
const au=new Audio();au.preload='auto';let cur='',busy=false;
const sync=async()=>{if(S.scr=='tune')return;const t=T[S.q[S.i]],want=S.on&&t&&S.scr!='done'&&S.scr!='load';au.volume=S.sheet?.25:1;au.muted=!S.snd;if(!want){au.pause();if(!t||S.scr=='done')cur='';return}
 if(cur!=t.id){cur=t.id;au.pause();if(!t.preview||Date.now()-t.at>6e5)await refresh(t).catch(()=>0);if(cur!=t.id)return;if(!t.preview)return miss();au.src=t.preview;loaded=t.id}
 try{await au.play();busy=false}catch(e){if(e.name=='NotAllowedError'){S.on=false;draw()}}};
const miss=()=>{if(busy){S.on=false;busy=false;toast('Songs aren’t loading right now. Check your connection.');return draw()}busy=true;cur='';const k=S.quick;next();S.quick=k};
const next=()=>{if(building()){au.currentTime=0;cur='';return sync()}S.quick=0;S.fresh=false;S.msg='';topUp();const to=after();if(to<0)finish();else S.i=to;draw()};
au.onended=()=>{if(tn.open){au.currentTime=0;if(tn.on)au.play().catch(()=>{});return}heardNow();next();record()};au.onerror=()=>{if(tn.open){if(cur){cur='';tn.on=false;tuneShow();toast('That song isn’t playing. Try the next one.')}}else if(S.on&&cur)miss()};
const tick=()=>{const b=$('#rb')||$('#pb'),n=$('#pt'),here=S.q.length&&cur==T[S.q[S.i]]?.id,t=here?au.currentTime:0;if(b)b.style.width=t/(au.duration||30)*100+'%';if(n)n.textContent=mmss(t);if(here&&S.on&&!building()&&playedFor()>=heardAt()&&!S.heard.includes(S.i)){heardNow();const p=$('.pcs i.cu');if(p)p.classList.remove('sk')}};
au.ontimeupdate=tick;
const mmss=t=>`${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,'0')}`;

/* ---------- drawing ---------- */
// One colour scale for energy, used everywhere, like a sunrise: blue is low, violet is soft, pink is warm, orange and gold are lively
const SCALE=[[0,[70,108,214]],[30,[134,104,222]],[50,[214,92,158]],[70,[245,122,84]],[100,[255,184,60]]];
// The same scale, deep enough for white text, for the whole screen
const ROOM=[[0,[34,62,134]],[30,[80,60,150]],[50,[142,48,108]],[70,[178,66,44]],[100,[160,78,10]]];
const tint=(v,k=1,sc=SCALE)=>{v=Math.max(0,Math.min(100,v));let i=1;while(sc[i][0]<v)i++;const[a,x]=sc[i-1],[b,y]=sc[i],t=(v-a)/(b-a);return`rgb(${x.map((c,j)=>Math.round((c+(y[j]-c)*t)*k)).join(' ')})`};
const swatch=v=>`<i class="sw" style="background:${tint(v)}"></i>`;
// The catalog sends the same grey picture for every song it has no artwork for. Those songs get one of our own scenes instead
const blank=new Set(store.get('wl-blank',[])),pic=u=>/dzcdn\.net\/images\/cover\/([^/]*)\//.exec(u||'')?.[1];
const own=t=>scene(sceneOf(t?.lift??40,t?.lift??40));
const art=t=>`<span class="art">${t?.cover&&!blank.has(pic(t.cover))&&pic(t.cover)!==''?`<img src="${esc(t.cover)}" ${pic(t.cover)?'crossorigin="anonymous"':''} data-lift="${t.lift??40}" alt="">`:t?.title?own(t):''}</span>`;
const isBlank=i=>{const n=12,c=document.createElement('canvas');c.width=c.height=n;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(i,0,0,n,n);const d=x.getImageData(0,0,n,n).data,near=(k,v)=>[0,1,2].every(j=>Math.abs(d[k*4+j]-v[j])<6);
 if(![0,n-1,n*(n-1),n*n-1].every(k=>near(k,[233,233,236])))return false;let least=255;for(let k=0;k<d.length;k+=4){if(Math.max(d[k],d[k+1],d[k+2])-Math.min(d[k],d[k+1],d[k+2])>9)return false;least=Math.min(least,d[k])}return least>165&&least<225};
document.addEventListener('load',e=>{const i=e.target;if(i.tagName!='IMG'||!i.crossOrigin||!i.closest('.art'))return;try{if(isBlank(i)){blank.add(pic(i.src));store.set('wl-blank',[...blank].slice(-200));i.outerHTML=own({lift:+i.dataset.lift})}}catch{}},true);
// if the picture can't be checked, show it as it is
document.addEventListener('error',e=>{const i=e.target;if(i.tagName=='IMG'&&i.crossOrigin&&i.closest('.art')){i.removeAttribute('crossorigin');i.src=i.src}},true);
const I={copy:'M9 9h11v11H9zM5 15H4V4h11v1',tune:'M4 8h9M17 8h3M15 6v4M4 16h3M11 16h9M9 14v4',mic:'M12 3a3 3 0 00-3 3v5a3 3 0 006 0V6a3 3 0 00-3-3zM6 11a6 6 0 0012 0M12 17v4',edit:'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',home:'M4 11l8-7 8 7v9h-5v-6H9v6H4z',exp:'M12 3a9 9 0 100 18 9 9 0 000-18zM15.5 8.5l-2 5-5 2 2-5z',lib:'M4 6h11M4 11h11M4 16h6M17 8v9m0 0a2 2 0 11-2-2h2M17 8l4 1',sam:'M5 4h14v16H5zM10 9l5 3-5 3z',down:'M6 9l6 6 6-6',up:'M6 15l6-6 6 6',back:'M15 5l-7 7 7 7',go:'M5 12h14M13 6l6 6-6 6',find:'M11 4a7 7 0 100 14 7 7 0 000-14zM16 16l5 5',sound:'M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 010 6M18.5 6a8 8 0 010 12',mute:'M4 9v6h4l5 4V5L8 9zM16 9.5l5 5m0-5l-5 5',clock:'M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v5l3.5 2',swap:'M4 8h13l-3-3M20 16H7l3 3',turn:'M5 20v-7a4 4 0 014-4h10M15 5l4 4-4 4',out:'M14 5h5v5M19 5l-9 9M17 14v5H5V7h5',x:'M6 6l12 12M18 6L6 18',plus:'M12 5v14M5 12h14'};
const ic=(n,f)=>`<svg width="24" height="24" viewBox="0 0 24 24" fill="${f||'none'}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${I[n]}"/></svg>`,solid=d=>`<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${d}"/></svg>`;
const PL=solid('M8 5v14l11-7z'),PA=solid('M7 5h4v14H7zM13 5h4v14h-4z'),NX=solid('M6 6l9 6-9 6zM16 6h2.5v12H16z'),PV=solid('M18 6l-9 6 9 6zM5.5 6H8v12H5.5z');
const wide=()=>S.view!='phone'&&matchMedia('(min-width:900px)').matches;
const live=()=>S.q.length&&!S.ans&&S.scr!='done';
const eq='<b class="eq" aria-hidden="true"><i></i><i></i><i></i></b>';
// The route is the progress bar: eight pieces, one for each song. Played songs are full, skipped ones are faint, and the
// piece that is filling is what you hear. The sea behind it carries the feeling. At the start and after a reroute,
// the songs ahead show their own colours for a moment, so you see where the route goes
const count=()=>building()&&S.r.tuned?8:S.q.length;
const toGo=()=>{if(building())return'Finding 7 more like this';if(S.back){const m=missedOnes().filter(i=>i!=S.i).length;return m?`${m} more you missed`:'Last one you missed'}const n=S.q.length-1-S.i,far=Math.abs(S.g[0]-S.g.at(-1))>=8&&S.goal!='In between';return!n?'Last song':far?`${n} song${n>1?'s':''} until ${esc(S.goal.toLowerCase())}`:`${n} more song${n>1?'s':''}`};
const pieces=end=>S.q.map((x,i)=>{const now=i==S.i&&!end,past=end||i<S.i,k=S.skip.includes(i)?'sk':now?'cu':past?(S.heard.includes(i)?'pl':'un'):'up';return`<i class="${k}" style="--m:${tint(S.g[i])};--n:${i};--d:${Math.max(0,i-S.i)*70}ms">${now?'<u id="rb"></u>':''}</i>`}).join('')+(building()&&!end?Array.from({length:8-S.q.length},(_,i)=>`<i class="up" style="--m:${tint(S.r.s)};--n:${i+1};--d:0ms"></i>`).join(''):'');
const route=end=>{const bar=`<span class="pcs ${S.fresh?'fresh':''}">${pieces(end)}</span>`;
 if(end)return`<section class="route fini"><span class="pcs col">${pieces(1)}</span><div class="ends"><span>${esc(S.r.now)}</span>${S.r.now==S.goal?'':`<span>${esc(S.goal)}</span>`}</div></section>`;
 return`<section class="route" data-new>${wide()?`<div class="hit" role="img" aria-label="Song ${S.i+1} of ${count()}">${bar}</div>`:`<button class="hit" data-a="queue" aria-label="Song ${S.i+1} of ${count()}. Open Up next">${bar}</button>`}<div class="say">${S.msg?`<span class="did" role="status">${esc(S.msg)}</span><button data-a="undo">Undo</button>`:S.quick==1?ONEMORE:`<span>${toGo()}</span>`}</div></section>`};
// The sea: three soft layers of water behind the player. Still for calm songs, rolling for lively ones. The bar says how far,
// the sea says how it feels. It keeps its place between redraws, so a new song or a reroute changes the water slowly
const SEA=[[0,[98,146,255]],[30,[160,130,255]],[50,[240,100,172]],[70,[240,112,70]],[100,[232,150,48]]];
const W={v:null,phase:0,flow:0,at:0,run:false,still:matchMedia('(prefers-reduced-motion:reduce)')};
const mid=(a,b,t)=>a+(b-a)*Math.max(0,Math.min(1,t)),clear=(c,a)=>c.replace(')',` / ${a})`);
const paint=now=>{const c=$('.sea');if(!c||!['paths','tune'].includes(S.scr)&&!S.q.length){W.run=false;return}W.run=true;
 const dt=Math.max(0,Math.min(.05,(now-W.at)/1000||0));W.at=now;if(S.scr=='paths')voyage(c,dt);else water(c,dt);requestAnimationFrame(paint)};
const fit=(c,w,h)=>{const d=Math.min(2,devicePixelRatio||1);if(c.width!=Math.round(w*d)||c.height!=Math.round(h*d)){c.width=Math.round(w*d);c.height=Math.round(h*d)}const x=c.getContext('2d');x.setTransform(d,0,0,d,0,0);x.clearRect(0,0,w,h);return x};
const water=(c,dt)=>{const w=c.clientWidth,h=c.clientHeight,tuning=S.scr=='tune',goal=tuning?LEVEL[tn.at]:S.g[S.i]??40,still=W.still.matches,soft=t=>still?1:1-Math.exp(-dt*t);
 W.v=W.v==null?goal:W.v+(goal-W.v)*soft(1.3);W.flow+=(((tuning?tn.on:S.on)?1:0)-W.flow)*soft(1.6);const e=W.v/100;if(!still)W.phase+=dt*mid(.55,3.4,e)*mid(.14,1,W.flow);
 const x=fit(c,w,h),big=w>700,top=tuning&&$('.stops')?$('.stops').getBoundingClientRect().bottom-$('#phone').getBoundingClientRect().top-(big?54:34):big?h*.56:($('.now')?.offsetTop||h*.6)-26,light=tint(W.v,1,SEA);
 [[0,1,.26,0],[2.1,.8,.28,1],[4.4,.62,.32,2.1]].forEach(([o,sp,al,row],j)=>{const tall=mid(big?10:8,big?32:26,e)*(1-j*.12)*mid(.55,1,W.flow),long=(big?mid(1000,560,e):mid(w*1.25,w*.62,e))*(1+j*.22),y=top+row*(big?46:36);
  x.beginPath();x.moveTo(0,h);for(let p=0;p<=w+4;p+=4)x.lineTo(p,y+Math.sin(p/long*6.283-W.phase*sp+o)*tall+Math.sin(p/long*11.3-W.phase*sp*1.35+o*2)*tall*.38);x.lineTo(w+4,h);x.closePath();
  const g=x.createLinearGradient(0,y-tall,0,h);g.addColorStop(0,clear(light,al*mid(.9,.54,(e-.3)/.4)));g.addColorStop(1,clear(light,.03));x.fillStyle=g;x.fill()})};
// Before a route starts, the whole journey is one sea: how you feel now on the left, how you want to feel on the right.
// The eight real songs float on it, and choosing another way changes the water and the songs together
const voyage=(c,dt)=>{const w=c.clientWidth,h=c.clientHeight,big=w>700,still=W.still.matches,want=ways()[S.p].g,n=want.length,ease1=still?1:1-Math.exp(-dt*3),box=$('.boats'),boats=box?.children,front=$('.front');if(!box||!front)return;
 if(W.trip?.length!=n)W.trip=[...want];W.trip=W.trip.map((v,i)=>v+(want[i]-v)*ease1);if(!still)W.phase+=dt;
 const home=$('#phone').getBoundingClientRect(),b=box.getBoundingClientRect(),x0=b.left-home.left,step=b.width/n,size=boats[0].offsetWidth,line=b.bottom-home.top-size*.2;
 const lv=p=>{const f=Math.max(0,Math.min(n-1,(p-x0)/step-.5)),i=Math.floor(f),t=f-i;return mid(W.trip[i],W.trip[Math.min(n-1,i+1)],t*t*(3-2*t))};
 // colours are averaged with their neighbours, so one feeling melts into the next without stripes
 const across=(x,scale,al,soft,g)=>{for(let i=0;i<=12;i++){const sum=[0,0,0];for(let k=-4;k<=4;k++)tint(lv(Math.max(0,Math.min(w,w*(i/12+k/4*soft)))),1,scale).match(/\d+/g).forEach((c,j)=>sum[j]+=+c/9);g.addColorStop(i/12,`rgb(${sum.map(Math.round).join(' ')} / ${al})`)}return g},side=x=>x.createLinearGradient(0,0,w,0);
 const x=fit(c,w,h),f=fit(front,w,h);x.fillStyle=across(x,ROOM,1,.42,x.createLinearGradient(0,0,w,h*.45));x.fillRect(0,0,w,h);
 const wave=(o,sp,k)=>{const ys=[];let turn=o;for(let p=0;p<=w+4;p+=4){const e=lv(p)/100;turn+=4*6.283/(mid(big?430:230,big?170:96,e)*k);ys.push(Math.sin(turn-W.phase*sp)*mid(big?5:4,big?21:12,e))}return ys};
 const pour=(x,ys,y,fill)=>{x.beginPath();x.moveTo(0,h);ys.forEach((v,i)=>x.lineTo(i*4,y+v));x.lineTo(w+4,h);x.closePath();x.fillStyle=fill;x.fill()};
 const top1=wave(0,1.5,1);pour(x,wave(2.1,.9,1.5),line-(big?30:18),across(x,SEA,.26,.16,side(x)));pour(x,wave(4.2,1.15,1.25),line-(big?14:8),across(x,SEA,.3,.16,side(x)));
 pour(f,top1,line,across(f,SEA,.42,.16,side(f)));const deep=f.createLinearGradient(0,line,0,h);deep.addColorStop(0,'rgb(0 0 0 / 0)');deep.addColorStop(.4,'rgb(0 0 0 / .3)');deep.addColorStop(1,'rgb(0 0 0 / .36)');pour(f,top1,line,deep);
 const at=p=>top1[Math.max(0,Math.min(top1.length-1,Math.round(p/4)))];
 for(let i=0;i<boats.length;i++){const p=x0+step*(i+.5),y=at(p),lean=Math.atan2(at(p+size/2)-at(p-size/2),size)*.55;boats[i].style.transform=`translateY(${y.toFixed(1)}px) rotate(${lean.toFixed(3)}rad)`}};
const note=()=>S.msg?`<div class="say"><span class="did">${esc(S.msg)}</span>${S.undo?'<button data-a="undo">Undo</button>':''}</div>`:building()?'<div class="say"><span>Finding similar songs</span></div>':S.quick==1?`<div class="say">${ONEMORE}</div>`:'';
// While they play the ones they missed, every missed song says Not played, and the ones already heard step back
const list=()=>S.q.map((x,i)=>{const t=T[x],sk=S.skip.includes(i),now=i==S.i,had=S.heard.includes(i),un=!S.r.pick&&!now&&!sk&&!had&&(S.back||i<S.i),done=S.back&&had&&!now&&!sk;return`<button class="row ${now?'is':sk?'skip':done?'had':''}" data-a="jump" data-v="${i}" ${S.r.pick?'':`style="--m:${tint(S.g[i])}"`}>${S.r.pick?'':'<u></u>'}<span class="pic">${art(t)}${now&&S.on?eq:''}</span><span class="t"><strong>${esc(t.title)}</strong><small class="${S.why[x]&&!sk?'why':''}">${sk?'Skipped':done?'Heard':un?'Not played':esc(S.why[x]||(t.fav?'Because you like '+t.fav:t.artist))}</small></span></button>`}).join('');
/* ---------- take a saved route to YouTube Music ----------
   A plain link to open.html, which finds the songs and then becomes YouTube Music. One tap, and no phone blocks a link.
   Only saved routes can be taken along, so the playlist always matches what is in the Library */
const takeSongs=v=>S.saved[+v]?.songs||[];
const sendTo=(k,look,body)=>`<a class="${look}" data-a="leave" target="_blank" href="open.html#${k.id}" aria-label="Open ${esc(k.n)} in YouTube Music">${body}</a>`;
const copyBtn=v=>`<button class="line" data-a="copy" data-v="${v}">${ic('copy')}Export my playlist</button>`;
const take=v=>{const n=takeSongs(v).length;return n?`<div class="take" id="take">${sendTo(S.saved[v],'cta',ic('out')+'Open in YouTube Music')}${copyBtn(v)}<p class="hint" aria-live="polite">${n} full songs, in this order. Press Save there to keep them.</p></div>`:''};
const COPIED='Song list copied. Paste it into Spotify’s import, or any app that imports playlists.';
const copyList=async v=>{const text=takeSongs(v).map(t=>`${clean(t.title)} - ${t.artist}`).join('\n');try{await navigator.clipboard.writeText(text);const h=$('#take .hint');if(h)h.textContent=COPIED;else toast(COPIED)}catch{toast('Your browser didn’t allow copying.')}};
const ytm=t=>`https://music.youtube.com/search?q=${encodeURIComponent(t.title+' '+t.artist)}`;
const full=t=>`<a class="full" target="_blank" rel="noopener" title="Full song on YouTube Music" href="${ytm(t)}">${ic('out')}<span>Full song</span></a>`;
const ctl=()=>`<div class="ctl"><button class="ic" data-a="prev" aria-label="Previous">${PV}</button><button class="ic pp" id="pp" data-a="pp" aria-label="${S.on?'Pause':'Play'}">${S.on?PA:PL}</button><button class="ic" id="nx" data-a="skip" aria-label="Skip">${NX}</button></div>`;
const seg=`<div class="seg"><button data-a="queue">Up next</button><button disabled title="Not part of this concept">Lyrics</button><button disabled title="Not part of this concept">Related</button></div>`;
const NAV=[['home','Home'],['sam','Samples'],['exp','Explore'],['lib','Library']];
const tabs=c=>`<nav class="tabs" aria-label="App">${NAV.map(([k,n])=>`<button data-a="tab" data-v="${k}" ${c==k?'aria-current="page"':k=='sam'||k=='exp'?'disabled title="Not part of this concept"':''}>${ic(k,c==k&&k=='home'?'currentColor':'')}${n}</button>`).join('')}</nav>`;
const where=()=>S.r.pick?esc(T[S.q[S.i]].artist):`${esc(S.r.now)}${S.r.now==S.goal&&S.r.tuned?'':' to '+esc(S.goal.toLowerCase())}, ${S.i+1} of ${count()}`;
const mini=()=>live()?`<div class="mini"><div class="bar"><i id="pb"></i></div><button class="keepr" data-a="open" aria-label="Open player">${art(T[S.q[S.i]])}<span class="t"><strong>${esc(T[S.q[S.i]].title)}</strong><small>${where()}</small></span></button><button class="ic" data-a="pp" aria-label="${S.on?'Pause':'Play'}">${S.on?PA:PL}</button></div>`:'';
// The bar along the bottom of the web version
const dock=()=>{if(!live())return'';const t=T[S.q[S.i]],o=S.scr=='play'||S.scr=='queue';return`<footer class="dock">${o&&!S.r.pick?'':'<div class="bar"><i id="pb"></i></div>'}${ctl()}<span class="tm"><span id="pt">0:00</span> / 0:30</span><button class="keepr" data-a="${o?'home':'open'}" aria-label="${o?'Close':'Open'} player">${art(t)}<span class="t"><strong>${esc(t.title)}</strong><small>${esc(t.artist)}</small></span></button><div class="end">${full(t)}<button class="ic" data-a="snd" aria-label="${S.snd?'Mute':'Unmute'}">${ic(S.snd?'sound':'mute')}</button><button class="ic" data-a="${o?'home':'open'}" aria-label="${o?'Minimise':'Open'} player">${ic(o?'down':'up')}</button></div></footer>`};
// Short enough for one line, written the way someone would say it, so a new person can see what to type. Each tile sends exactly these words
const EX=['Long day, lift me up','Too many thoughts','Happy, let’s dance','Low, stay with me','A romantic evening','Focus, no lyrics'];
const EXT=['sunrise','boat','disco','rain','evening','lamp'];
const saved=lib=>S.saved.length?`<section class="shelf"><h3 class="sec">Your routes</h3><div class="rows ${lib?'mine':''}">${(lib?S.saved:S.saved.slice(0,6)).map((r,i)=>`<div class="row"><button class="keepr" data-a="${r.songs?'replay':'say'}" data-v="${r.songs?r.id:esc(r.text)}"><span class="art">${scene(sceneOf(r.g?.[0]??40,r.g?.at(-1)??40,r.goal))}</span><span class="t"><strong>${esc(r.n)}</strong><small>${r.songs?r.songs.length+' songs':'Makes a new route'}</small></span></button>${lib&&r.songs?sendTo(r,'pill ytp',ic('out')+'<span>YouTube<em> Music</em></span>'):''}${lib?`<button class="pill" data-a="editroute" data-v="${i}" aria-label="Edit ${esc(r.n)}">Edit</button>`:''}</div>`).join('')}</div></section>`:'';
const face=(a,act)=>`<button data-a="${act}" data-v="${esc(a.name)}"><img src="${esc(a.pic)}" alt="">${esc(a.name)}</button>`;
const sug=()=>`<div class="sug" id="sug"></div>`;
const brand=`<span class="brand"><svg width="30" height="30" viewBox="0 0 52 52" aria-hidden="true"><rect width="52" height="52" rx="12" fill="#f8f5f3"/><path d="M16 18v16M26 12.5v27M36 20.5v12" stroke="#0a0a0a" stroke-width="5.8" stroke-linecap="round"/></svg>Wavelength</span>`;
const langs=()=>`<button class="pill" data-a="taste">${S.langs.length?S.langs.slice(0,2).join(', ')+(S.langs.length>2?' +'+(S.langs.length-2):''):'My languages'}</button>`;
/* ---------- talking instead of typing ----------
   The browser turns speech into text for free, and the words land in the box like typed ones. Nothing is sent until the person
   presses the arrow, so a misheard word never picks the songs. Browsers without it (Firefox) don't show the microphone */
const Rec=window.SpeechRecognition||window.webkitSpeechRecognition;
const talk={on:false,r:null,text:'',err:'',resume:false,timers:{},note:''};
// what went wrong is said inside the search box, where people are looking. The three that need a setting changed open a sheet instead
const TALKERR={'no-speech':['I didn’t hear anything. Tap the microphone to try again','I didn’t hear you'],network:['Voice isn’t working right now. You can type instead','Voice isn’t working']};
const TALKFIX={'not-allowed':['The microphone is blocked','Allow the microphone for this page in your browser settings, then tap it again. You can also type how you feel.'],'service-not-allowed':['Voice needs Siri or Dictation','Turn on Siri or Dictation in your device settings, then tap the microphone again. You can also type how you feel.'],'audio-capture':['I can’t find a microphone','Check that one is connected, or type how you feel.']};
const later=(k,ms,f)=>{clearTimeout(talk.timers[k]);talk.timers[k]=setTimeout(f,ms)},calm=()=>Object.values(talk.timers).forEach(clearTimeout);
const talkShow=()=>{const b=$('#mic'),i=$('#mood'),l=$('#lim');if(!b||!i)return;b.classList.toggle('live',talk.on);b.innerHTML=talk.on?'<b class="tk" aria-hidden="true"><i></i><i></i><i></i></b>':ic('mic');b.setAttribute('aria-label',talk.on?'Stop listening':'Speak instead of typing');i.placeholder=talk.on?'Listening':talk.note||i.dataset.ph;i.classList.toggle('note',!talk.on&&!!talk.note);const say=talk.on?'Listening':talk.note;if(l.textContent!=say)l.textContent=say};
const talkEnd=(say=true)=>{calm();const had=talk.r,back=talk.resume,err=talk.err;Object.assign(talk,{on:false,r:null,resume:false,err:''});if(!say)try{had?.abort()}catch{}
 if(back&&S.scr!='load')S.on=true;if(talk.tune&&S.scr=='tune'&&tn.open)tunePlay();talk.tune=false;if(!say)return;const t=talk.text;draw();if($('#mood')&&t)$('#mood').value=t;limit();if(t)$('.ask .go')?.focus({preventScroll:true});else if(TALKFIX[err]){S.sheet='voice';S.vo=err;draw()}else{talk.note=(TALKERR[err]||TALKERR['no-speech'])[wide()?0:1];talkShow();later('note',7000,()=>{talk.note='';talkShow()})}};
const talkStart=()=>{hush();talk.tune=tn.open&&tn.on;if(talk.tune)tuneStop();calm();talk.note='';const r=new Rec,indian=S.langs.some(l=>!/English|Korean|Spanish/.test(l));Object.assign(r,{lang:indian?'en-IN':/^en/i.test(navigator.language)?navigator.language:'en-US',interimResults:true,continuous:false,maxAlternatives:1});
 const mine=f=>e=>{if(talk.r==r)f(e)};
 r.onresult=mine(e=>{talk.text=Array.from(e.results,x=>x[0].transcript).join(' ').replace(/\s+/g,' ').trim().slice(0,200);const i=$('#mood');if(i&&talk.text){i.value=talk.text;i.scrollLeft=i.scrollWidth}clearTimeout(talk.timers.first);later('quiet',1800,()=>talkStop())});
 r.onerror=mine(e=>{talk.err=e.error;if(e.error!='no-speech'&&e.error!='aborted')talkEnd()});r.onend=mine(()=>talkEnd());
 Object.assign(talk,{on:true,r,text:'',err:'',resume:S.on});try{r.start()}catch{talk.err='network';return talkEnd()}
 // some browsers go quiet without saying why, so never leave someone waiting
 later('first',9000,()=>{talk.err='no-speech';try{r.abort()}catch{}if(talk.r==r)talkEnd()});later('long',25000,()=>talkStop());
 S.on=false;if($('#mood'))$('#mood').value='';draw()};
const talkStop=()=>{const r=talk.r;if(!r)return;try{r.stop()}catch{}later('stop',1500,()=>{if(talk.r==r)talkEnd()})};
const ask=()=>`<form class="ask" id="f" data-new><div class="field">${ic('find')}<input id="mood" maxlength="200" autocomplete="off" aria-label="How you feel and who you want to hear" ${(p=>`placeholder="${p}" data-ph="${p}"`)(wide()?'How do you feel? Try “I had a long day”':'Try “I had a long day”')}>${Rec?`<button type="button" class="ic mic" id="mic" data-a="mic" aria-label="Speak instead of typing">${ic('mic')}</button>`:''}<button class="ic go" aria-label="Build my route">${ic('go')}</button></div><span class="micread" id="lim" aria-live="polite"></span></form>`;
const head=()=>`<header class="head">${brand}${S.scr=='setup'?'<span></span><span></span>':ask()+langs()}</header>`;
const rail=()=>`<div class="rail">${tabs(S.scr=='lib'?'lib':S.scr=='home'?'home':'')}</div>`;
const top=(t,a,i,r='<span class="ic"></span>')=>`<div class="top"><button class="ic" data-a="${a}" aria-label="${i=='down'?'Minimise player':'Back'}">${ic(i)}</button><b>${t}</b>${r}</div>`;
// Hear a song before choosing. It has its own player, so it never disturbs a route
const sipper=new Audio;let sipping=-1;sipper.onended=()=>{sipping=-1;sipShow()};
const sipText=()=>sipping>=0?`Playing ${esc(T[sipping]?.title||'')}`:'Tap a song to hear it';
const sipShow=()=>{const p=$('#sip');if(p)p.innerHTML=sipText();document.querySelectorAll('.boat').forEach(b=>{const on=+b.dataset.v==sipping;b.classList.toggle('on1',on);b.querySelector('b').innerHTML=on?PA:PL})};
const sip=i=>{if(sipping==i||!T[i]?.preview){sipper.pause();sipping=-1}else{sipping=i;sipper.src=T[i].preview;sipper.muted=!S.snd;sipper.play().catch(()=>{sipping=-1;sipShow();toast('That song isn’t playing right now')})}sipShow()};
const hush=()=>{if(sipping>=0){sipper.pause();sipping=-1}};
// The songs that stayed, ready to hear in full. Previews are only 30 seconds
// Reaching the end isn't the same as hearing the route. With less than half heard, "did that feel right?" would teach the app
// something untrue, so it offers the songs they missed, or lets them finish and learns nothing
// half or more was heard, so the question stands. A quiet line lets them go back to songs that were never played
const missedLine=()=>{const m=S.ans?0:missedOnes().length;return m?`<p class="hint out">You missed ${m} song${m>1?'s':''}. <button data-a="missed">Play ${m>1?'them':'it'}</button></p>`:''};
const part=()=>{const h=S.heard.length,n=S.q.length,m=missedOnes().length;return m?`<h2 data-new="in">You’ve heard ${h} of ${n} songs</h2><p class="hint">Hear a little more, and I’ll know if this route works for you.</p><div class="take"><button class="cta" data-a="missed">${m==1?'Play the one I missed':'Play the ones I missed'}</button><button class="plain" data-a="anyway">Finish anyway</button></div>`:`<h2 data-new="in">You skipped ${S.skip.length} of ${n} songs</h2><p class="hint">This route may not have been right for you.</p><div class="take"><button class="cta" data-a="other">Try a new route</button><button class="plain" data-a="anyway">Finish anyway</button></div>`};
const nameBox=()=>`<label class="nm" for="rname">Name this route</label><input class="nm" id="rname" maxlength="40" autocomplete="off" value="${esc(S.named??nameOf())}">${NONAME}${S.saved.length>=FULL?`<p class="hint" style="margin:10px 0 0">Your Library is full at ${FULL} routes. Saving this one removes your oldest, “${esc(S.saved.at(-1).n)}”.</p>`:''}<div class="two"><button class="hot" data-a="keep" data-v="yes">Save route</button><button data-a="keep" data-v="no">Don’t save</button></div>`;
const savedBox=()=>`<p class="hint">Saved as “${esc(S.saved[0]?.n||'')}”. You can rename it any time in your Library.</p><h3 class="sec" data-new="in" style="margin-top:22px">Take this route with you</h3>${take(0)}`;
const anyhow=()=>`<h2>${S.kept=='yes'?'Route saved':S.kept?'Not saved':'Want to keep this route?'}</h2><div class="learn">${S.kept=='yes'?savedBox():S.kept?'<p>Nothing from this route was kept.</p>':nameBox()}${S.kept?`<button class="${S.kept=='yes'?'plain':'cta'}" data-a="home">Back to home</button>`:''}</div>`;
const ended=()=>{const l=S.q.filter((_,i)=>!S.skip.includes(i)&&S.heard.includes(i)).map(x=>T[x]);return l.length?`<section><h3 class="sec">Hear the full songs</h3><div class="rows">${l.map(t=>`<a class="row" target="_blank" rel="noopener" href="${ytm(t)}" aria-label="${esc(t.title)} on YouTube Music">${art(t)}<span class="t"><strong>${esc(t.title)}</strong><small>${esc(t.artist)}</small></span>${ic('out')}</a>`).join('')}</div></section>`:''};
const V={
setup:()=>`<div class="body narrow"><h2 class="big">What do you listen to?</h2><p class="hint">Pick as many as you like. You can change this any time.</p><div class="lang">${LANGS.map(l=>`<button class="pill" data-a="lang" data-v="${l}" aria-pressed="${S.langs.includes(l)}">${l}</button>`).join('')}</div>
<h3 class="sec">Anyone you always go back to?</h3>${S.likes.length?`<div class="who" style="margin-bottom:12px">${S.likes.map(a=>`<button data-a="unlike" data-v="${esc(a.name)}" aria-label="Remove ${esc(a.name)}"><img src="${esc(a.pic)}" alt="">${esc(a.name)} ×</button>`).join('')}</div>`:''}<div class="field">${ic('find')}<input id="who" data-to="like" autocomplete="off" aria-label="Search for an artist" placeholder="Type any artist"></div>${sug()}</div><div class="foot"><button class="cta" data-a="done">${S.langs.length||S.likes.length?'Continue':'Skip for now'}</button></div>`,
home:()=>`${wide()?'':`<div class="top">${brand}${langs()}</div>`}<div class="body">${wide()?'':ask()}
<section class="shelf"><h3 class="sec" data-new="in">Start from a feeling</h3><div class="ex tiles">${EX.map((x,i)=>`<button type="button" data-a="say" data-v="${esc(x)}"><span class="art">${scene(EXT[i])}</span><strong>“${esc(x)}”</strong></button>`).join('')}</div></section>
<button class="unsure" type="button" data-a="tune" data-new>${ic('tune')}<span class="t"><strong>Not sure how you feel?</strong><small>Tune in and stop when a song feels right</small></span><span class="gob">Tune in</span></button>
<section class="shelf"><h3 class="sec">Quick picks</h3><div class="rows picks">${pickList().slice(0,wide()?12:6).map((t,i)=>`<button class="row" data-a="pick" data-v="${i}">${art(t)}<span class="t"><strong>${esc(t.title)}</strong><small>${esc(t.artist)}</small></span></button>`).join('')}</div></section>
${saved()}${S.likes.length?`<section class="shelf"><h3 class="sec">Lighter songs from</h3><div class="faces">${S.likes.map(a=>face(a,'light')).join('')}</div></section>`:''}</div>`,
load:()=>{const l=S.load;return`${wide()?'':top('','home','back')}<div class="wait">${l.err?`<h2 class="big">${esc(l.err)}</h2><button class="cta" data-a="${l.ask?'edit':'say'}" data-v="${esc(l.text)}">${l.ask?'Change what I typed':'Try again'}</button><button class="plain" data-a="home">Back to home</button>`:`<div class="wall" id="wall">${l.ok.slice(-12).map(art).join('')}</div><h2 class="big" id="lm" aria-live="polite">${esc(l.msg)}</h2><p class="hint">Checking how soft or lively each song really sounds.</p>`}</div>`},
paths:()=>{const r=S.r,e=paths(r.s,r.g),w=ways()[S.p],a=T[w.q[0]],z=T[w.q.at(-1)],said=r.text&&!r.tour?r.text:'';return`${wide()?'':top('Ask Music','home','back')}<div class="body plan"><section class="told">${said?`<button class="typed" data-a="edit" aria-label="Change what you typed: ${esc(said)}" style="--long:${said.length>90?.56:said.length>42?.74:1}"><span>“${esc(said)}”</span>${ic('edit')}</button>`:''}<p class="hear" data-new="in">${esc(r.hear)}</p>${r.note?`<p class="hint">${esc(r.note)}</p>`:''}
<div class="who">${r.artists.map(a=>`<span class="chip"><img src="${esc(a.pic)}" alt="">${esc(a.name)}<button data-a="drop" data-v="${esc(a.name)}" aria-label="Remove ${esc(a.name)}">×</button></span>`).join('')}${r.movie?`<button class="txt" data-a="dropm">${esc(r.movie)} ×</button>`:''}${!r.artists.length&&!r.movie?`<button class="txt" data-a="taste">${esc(r.langs.join(', ')||(faves(r).length?'Your artists':'English'))}</button>`:''}${(l=>l.length?`<button class="txt" data-a="taste">With ${esc(both(l))}, from your artists</button>`:'')([...new Set(w.q.map(x=>T[x].fav).filter(Boolean))])}${(r.removed||[]).map(a=>`<button class="txt" data-a="putback">Put ${esc(a.name)} back</button>`).join('')}<button class="txt" data-a="add">+ Artist</button></div>${memory(r)}</section>
<section class="ways"><h3 class="sec" data-new="in">${r.best?'How should we get there?':'What would help right now?'}</h3><div class="opts">${P.map((_,i)=>{const p=way(r,i);return`<button class="path" data-a="path" data-v="${i}" aria-pressed="${S.p==i}"><strong>${p[0]}</strong><small>${p[1]}</small></button>`}).join('')}</div></section></div>
<section class="trip" aria-label="Your 8 songs"><div class="boats">${w.q.map((x,i)=>`<button class="boat ${S.dealt==S.p?'':'new'}" data-a="sip" data-v="${x}" style="--n:${i}" aria-label="Hear ${esc(T[x].title)} by ${esc(T[x].artist)}">${art(T[x])}<b>${PL}</b></button>`).join('')}</div>
<div class="shore fix"><button data-a="fixnow"><small>Now</small><strong>${/start/i.test(r.now)?'Tell me':esc(r.now)}${ic('down')}</strong></button><div class="mid"><button class="cta" data-a="start">${PL}Start my route</button><p id="sip" aria-live="polite">${sipText()}</p></div><button data-a="fixgoal"><small>After</small><strong>${esc(goalOf(r,S.p))}${ic('down')}</strong></button></div></section>`},
tune:()=>{const f=tn.five;return`${wide()?'':top('Tune in','home','back')}<div class="body tune"><div><h2 class="big">${tn.err?esc(tn.err):'You don’t have to name it'}</h2><p class="hint">${tn.err?'Try again in a few seconds, or tell me an artist you like.':f.length?'Slide or tap until something feels right':'Finding five songs, from still to lively'}</p></div>${tn.err?`<div class="tact"><button class="cta" data-a="tune">Try again</button><button class="plain" data-a="home">Back to home</button></div>`:`
<div class="tdial ${f.length?'':'soon'}"><div class="stops">${(f.length?f:LEVEL).map((x,i)=>f.length?`<button class="stop" data-a="stop" data-v="${i}" aria-label="Song ${i+1} of ${f.length}: ${esc(tn.pool[x].title)} by ${esc(tn.pool[x].artist)}">${art(tn.pool[x])}<b>${PL}</b></button>`:`<span class="stop"><span class="art" style="background:${tint(x)}"></span></span>`).join('')}</div>
<input type="range" id="dial" min="0" max="4" step="1" value="${tn.at}" aria-label="From still to lively" ${f.length?'':'disabled'}><div class="ends"><span>Still</span><span>Lively</span></div></div>
<p id="tnow" aria-live="polite"></p><div class="tact"><button class="cta" data-a="feels" ${f.length?'':'disabled'}>This feels right</button><button class="plain" data-a="others" ${f.length?'':'disabled'}>Try other songs</button></div>`}</div>`},
play:()=>{const t=T[S.q[S.i]],big=art({cover:t.cover.replace('250x250','500x500')}),mix=S.r.pick;
 if(wide())return`<div class="player"><div class="lead"><div class="cover">${big}</div>${mix?note():route()}</div><aside class="next"><div class="seg"><button aria-current="true" data-a="queue">Up next</button><button disabled title="Not part of this concept">Lyrics</button><button disabled title="Not part of this concept">Related</button></div><div class="body">${list()}</div></aside></div>`;
 return`<div class="player">${top(S.r.pick?'Now playing':'Your route','home','down',`<button class="ic" data-a="snd" aria-label="${S.snd?'Mute':'Unmute'}">${ic(S.snd?'sound':'mute')}</button>`)}<div class="play"><div class="cover">${big}</div>
<div class="now"><div class="t"><h2>${esc(t.title)}</h2><p>${esc(t.artist)}</p></div>${full(t)}</div>${mix?`<div><div class="bar"><i id="pb"></i></div><div class="tm"><span id="pt">0:00</span><span>0:30</span></div></div>${note()}`:route()}${ctl()}
${seg}</div></div>`},
queue:()=>wide()?V.play():`${top('Up next','open','down')}<div class="body">${S.r.pick?note():`<div class="ends"><span>${swatch(S.g[0])}${esc(S.r.now)}</span>${S.r.now==S.goal&&S.r.tuned?'':`<span>${swatch(S.g.at(-1))}${esc(S.goal)}</span>`}</div>${note()}`}${list()}</div>`,
done:()=>{const f=S.fixd,l=lessonText(),quit=f=='Music wasn’t what I needed';S.lesson=l;
return`${wide()?'':top('End of route','home','down')}<div class="body fin"><div class="post ${last=='done'?'':'in'}">${scene(sceneOf(S.g[0],S.g.at(-1),S.goal),'live')}${route(1)}</div><div class="side"><section>${partly()?part():S.any?anyhow():`<h2 data-new="in">${S.r.now==S.goal?'Did that feel right?':'Did we get you there?'}</h2><div class="ans">${[['yes','Yes, I feel it'],['close','Close'],['no','Not really']].map(([k,n])=>`<button data-a="ans" data-v="${k}" aria-pressed="${S.ans==k}">${n}</button>`).join('')}</div>${missedLine()}
${S.ans=='no'&&!f?`<div class="learn"><small class="hint">What was missing?</small><div class="ans col">${['It moved too fast','The songs weren’t me','Music wasn’t what I needed'].map(x=>`<button data-a="miss" data-v="${x}">${x}</button>`).join('')}</div></div>`:S.ans?`<div class="learn"><small class="hint">${S.kept=='no'?'Forgotten':S.kept?'Saved for next time':'What I’d remember'}</small><p>${S.kept=='no'?'Nothing from this route was kept.':quit?'Some days need something other than a playlist. I won’t adjust your music for this one.':esc(l)}</p>${S.kept=='yes'&&S.ans!='no'?savedBox():''}${S.kept||quit?`<button class="${S.kept=='yes'&&S.ans!='no'?'plain':'cta'}" data-a="home">Back to home</button>`:S.ans=='no'?`<div class="two"><button class="hot" data-a="keep" data-v="yes">Keep</button><button data-a="keep" data-v="no">Forget</button></div>`:nameBox()}</div>`:''}`}</section>${ended()}</div></div>`},
lib:()=>`${wide()?'':`<div class="top"><b class="name">Library</b></div>`}<div class="body">${wide()?'<h2 class="big">Library</h2>':''}${saved(1)||'<section class="shelf"><h3 class="sec">Your routes</h3><p class="hint">Finish a route and save it. It will show up here.</p></section>'}${S.learned.length?`<section class="shelf"><h3 class="sec">What I remember</h3>${S.learned.map(x=>`<div class="row"><span class="t"><span class="mem">${esc(x.l)}</span></span><button class="pill" data-a="forget" data-v="${x.id}">Forget</button></div>`).join('')}</section>`:''}<section class="shelf"><h3 class="sec">Your artists</h3>${S.likes.length?`<div class="faces">${S.likes.map(a=>face(a,'say')).join('')}</div>`:'<p class="hint">Add the people you love from the language button on Home.</p>'}</section></div>`};
const pickl=(L,a)=>`<div class="two">${L.map((x,i)=>`<button data-a="${a}" data-v="${i}">${swatch(x[1])}${x[0]}</button>`).join('')}</div>`;
const memory=r=>{const m=recall(r),gone=[...m.songs.map(x=>x.title),...m.ban];if(!gone.length)return'';
 return`<p class="hint out">Leaving out ${gone.length==1?`“${esc(gone[0])}”`:gone.length+(m.ban.length?' songs or artists':' songs')+' that weren’t you'}. <button data-a="left">See ${gone.length==1?'it':'them'}</button></p>`};
const sheets={
route:()=>{const k=S.saved[S.ed];return`<h2>Edit route</h2><label class="nm" for="rerun">Name</label><input class="nm" id="rerun" data-calm maxlength="40" autocomplete="off" value="${esc(k.n)}">${NONAME}${k.songs?`<p class="hint">Remove any song you don’t want in this route.</p><div style="max-height:300px;overflow-y:auto;margin-top:8px">${k.songs.map((t,i)=>`<div class="row">${art(t)}<span class="t"><strong>${esc(t.title)}</strong><small>${esc(t.artist)}</small></span>${k.songs.length>1?`<button class="pill" data-a="cut" data-v="${i}" aria-label="Remove ${esc(t.title)}">Remove</button>`:''}</div>`).join('')}</div>`:''}${S.cuts?.length?`<button class="plain" data-a="uncut">Put “${esc(S.cuts.at(-1).t.title)}” back</button>`:''}${k.songs?`<div class="take">${copyBtn(S.ed)}</div>`:''}<div class="two"><button data-a="delroute">${S.sure?'Tap again to delete':'Delete route'}</button><button class="hot" data-a="close">Done</button></div>`},
left:()=>{const m=recall(S.r);return`<h2>Left out for this mood</h2><p class="hint">Bring back anything you skipped by mistake.</p><div style="max-height:300px;overflow-y:auto;margin-top:8px">${[...m.songs.map(x=>[x.id,x.title]),...m.ban.map(n=>[n,n])].map(([v,n])=>`<div class="row"><span class="t"><strong>${esc(n)}</strong></span><button class="pill" data-a="back1" data-v="${esc(v)}">Bring back</button></div>`).join('')}</div><button class="plain" data-a="close">Done</button>`},
why:()=>{const o=only();if(S.r.pick)return`<h2>Something’s off. What is it?</h2><p class="hint">I’ll change what comes next, not just this song.</p><button class="opt" data-a="re" data-v="kind">${ic('swap')}<span><strong>Not this kind of song</strong><small>Try something different</small></span></button><button class="opt" data-a="mood">${ic('turn')}<span><strong>My mood changed</strong><small>Tell me where you want to go</small></span></button><button class="plain" data-a="just">Just skip it</button>`;const flat=staying();return`<h2>Something’s off. What is it?</h2><p class="hint">I’ll change the route, not just the song.</p><button class="opt" data-a="re" data-v="soon">${ic('clock')}<span><strong>${flat?'Too much for me':'Moving too fast'}</strong><small>${flat?'Play something gentler':'Stay in this mood a little longer'}</small></span></button><button class="opt" data-a="re" data-v="song">${ic('swap')}<span><strong>${S.quick>1?'Not my songs':'Not my song'}</strong><small>${o?`Same mood, another from ${esc(o)}`:'Same mood, someone else'}</small></span></button><button class="opt" data-a="mood">${ic('turn')}<span><strong>My mood changed</strong><small>Pick somewhere new to go</small></span></button><button class="plain" data-a="just">Just skip it</button>`},
mood:()=>`<h2>Where to now?</h2><p class="hint">We’ll go from here, not from the start.</p>${pickl(AFTER,'to')}<button class="plain" data-a="backq">Back</button>`,
fixnow:()=>`<h2>How are you right now?</h2>${pickl(NOW,'setnow')}<button class="plain" data-a="close">Keep it as it is</button>`,
fixgoal:()=>`<h2>How do you want to feel?</h2>${pickl(AFTER,'setgoal')}<button class="plain" data-a="close">Keep it as it is</button>`,
add:()=>`<h2>Who do you want to hear?</h2><div class="field" style="margin-top:12px"><input id="who" data-to="join" autocomplete="off" aria-label="Search for an artist" placeholder="Type any artist"></div>${sug()}<button class="plain" data-a="close">Close</button>`,
voice:()=>`<h2>${TALKFIX[S.vo][0]}</h2><p style="font-size:16px;line-height:1.45;margin:8px 0">${TALKFIX[S.vo][1]}</p><button class="cta" data-a="close">OK</button>`,
care:()=>`<h2>This sounds bigger than a playlist</h2><p style="font-size:16px;line-height:1.45;margin:8px 0">I’m glad you said it. Please talk to someone now: a person you trust, or your local emergency number if you might be in danger. You can find a free helpline for your country at <a href="https://findahelpline.com" target="_blank" rel="noopener" class="link">findahelpline.com</a>.</p><button class="cta" data-a="close">Close</button>`};
let last='',tt,run=0;
const toast=m=>{$('.toast')?.remove();$('#phone').insertAdjacentHTML('beforeend',`<div class="toast" role="status">${esc(m)}</div>`);clearTimeout(tt);tt=setTimeout(()=>$('.toast')?.remove(),3200)};
const draw=()=>{const ph=$('#phone'),f=document.activeElement?.id,b=$('.body',ph),y=last==S.scr&&b?b.scrollTop:0,v=$('#mood')?.value,w=wide(),told=$('.toast',ph);
 // a song counts as heard only once it has been the one playing
 const view=V[S.scr](),flat=S.scr=='home'||S.scr=='lib';
 if(tn.open&&S.scr!='tune')tuneClose();const trip=S.scr=='paths',tuning=S.scr=='tune',mood=trip||tuning||!S.r.pick&&S.g.length&&['play','queue','done'].includes(S.scr);if(!trip){hush();W.trip=null}ph.style.setProperty('--glow',mood?tint(tuning?LEVEL[tn.at]:trip?S.r.s:S.scr=='done'?S.g.at(-1):S.g[S.i],1,ROOM):'#030303');
 ph.className=(w?'web':'app')+(mood?' mood':'')+(S.hl?' on':'')+' at-'+S.scr;
 const sea=trip||tuning||mood&&(S.scr=='play'||w&&S.scr=='queue');if(!sea||trip)W.v=null;
 ph.innerHTML=(sea?'<canvas class="sea" aria-hidden="true"></canvas>':'')+(trip?'<canvas class="front" aria-hidden="true"></canvas>':'')+(w?head()+rail()+`<main class="main">${view}</main>`+(['setup','load','tune'].includes(S.scr)?'':dock()):view+(flat?mini()+tabs(S.scr):''))+(S.sheet?`<div class="veil"><section class="sheet" role="dialog" aria-label="Question" ${S.sheet=='why'?'data-new':''}>${sheets[S.sheet]()}</section></div>`:'');
 if(told)ph.append(told);const box=$('.body',ph);if(box)box.scrollTop=y;
 // Up next opens at the song that is playing
 const at=last!=S.scr||last=='play'?S.i:null,row=at!=null&&(S.scr=='queue'||w&&S.scr=='play')?ph.querySelectorAll('.body .row')[at]:null;if(row){const c=row.closest('.body');c.scrollTop=row.offsetTop-c.offsetTop-c.clientHeight/3;}
 if(v&&$('#mood'))$('#mood').value=v;limit();if(last==S.scr&&f&&document.getElementById(f)&&ph.contains(document.getElementById(f)))document.getElementById(f).focus();if(S.sheet)($('.sheet input:not([data-calm])',ph)||$('.sheet button',ph))?.focus({preventScroll:true});
 if(sea&&!W.run){W.at=performance.now();paint(W.at)}else if(trip)voyage($('.sea'),0);if(trip){S.dealt=S.p;sipShow()}
 for(const i of['#rname','#rerun'])if($(i))needName($(i));
 if(talk.on&&!$('#mood'))talkEnd(false);
 hold();last=S.scr;if(S.scr=='play'&&!S.sheet)S.fresh=false;$('#hl').setAttribute('aria-checked',S.hl);document.body.dataset.view=w?'web':'phone';document.querySelectorAll('[data-view]').forEach(b=>b.setAttribute&&b.tagName=='BUTTON'&&b.setAttribute('aria-pressed',(b.dataset.view=='web')==w));tick();if(tuning)tuneShow();sync()};
const keepTaste=()=>store.set('wl-taste',{langs:S.langs,likes:S.likes});
const picks=async()=>{const k=S.langs.join();if(!k)return;try{const got=mix(await Promise.all(S.langs.slice(0,4).map(l=>byLang(l,[50]).then(a=>a.map(t=>({...t,lang:l}))).catch(()=>[]))));loadCounts();const a=(await inTheirs(got,S.langs,8,2500)).slice(0,12).map(slim);if(a.length&&k==S.langs.join()){S.picks=a;if(S.scr=='home'&&!S.sheet)draw()}}catch{}};
// words in, route out. `r` skips the reading step when only the artist or language changed
const go=async(text,r)=>{if(!r&&WL.nomood(text))return tuneIn();if(talk.on)talkEnd(false);const me=++run,L=S.load={msg:'Understanding what you said',ok:[],text};S.scr='load';S.on=false;S.sheet='';draw();
 try{r??=await read(text,S.langs);if(me!=run)return;if(r.heavy){S.scr='home';S.sheet='care';return draw()}
 if(r.lost){L.ask=1;L.err=r.missed.length?`I couldn’t find “${r.missed.join('” or “')}”. Check the spelling, or tell me a mood.`:r.lost=='event'?'I’m not sure how that feels for you. Add a mood, like low, calm or happy.':'I didn’t get that. Tell me a mood or an artist.';return draw()}
 L.msg='Finding 8 songs that fit your mood';draw();let shown=0;
 const pool=await gather(r,(n,all,ok)=>{if(me!=run)return;L.ok=ok;const m=$('#lm');if(m){while(shown<ok.length&&shown<12)$('#wall').insertAdjacentHTML('beforeend',art(ok[shown++]))}});if(me!=run)return;
 if(pool.length<4)throw new Error('few');if(pool.length<8)r.note=`I only found ${pool.length} songs, so this is a short route.`;T=pool;Object.assign(S,{r,p:r.best,q:[],g:[],ans:'',dealt:null,scr:'paths'});draw()}
 catch(e){console.error(e);if(me!=run)return;L.err=/none|few/.test(e.message)?'I couldn’t find enough songs for that. Try another spelling or artist.':'The music catalog is busy, so I stopped instead of guessing. Try again in a few seconds.';draw()}};
// Tapping a song works like any music app: that song plays at once, and similar ones line up behind it.
// Similar means the same language, artists people also listen to, and about the same energy. Never one artist's catalog
const sameArtist=(a,b)=>norm(a)==norm(b)||sim(a,b)>=.85;
const like=async(t,a)=>{const l=t.lang||S.langs[0]||'English',[near,...lists]=await Promise.all([a?dz(`artist/${a.id}/related?limit=20`).catch(()=>[]):[],...['sad songs','love songs','party','hits'].map(w=>playlist([`${l} ${w}`],[l]).catch(()=>[]))]);
 const old=new Set(S.history.flatMap(h=>h.all)),n={},seen=new Set([norm(clean(t.title))]);
 const all=shuffle(mix(lists)).filter(x=>{const k=norm(clean(x.title));return x.id!=t.id&&!seen.has(k)&&seen.add(k)}).map(x=>({...x,lang:l,rel:near.some(b=>sameArtist(b.name,x.artist.name))?1:0}));
 // new songs first, then related artists, and at most three songs by anyone, so one busy artist can't fill the list
 return all.sort((x,y)=>old.has(x.id)-old.has(y.id)||y.rel-x.rel).filter(x=>{const k=norm(x.artist.name);n[k]=(n[k]||0)+1;return n[k]<4})};
// The next songs: closest in energy, related artists first, at most two by the same artist in any eight, never back to back
const queueUp=(want,level,q,ban=[])=>{const out=[],name=i=>T[i].artist,old=new Set(S.history.filter(h=>h.id!=S.hid).flatMap(h=>h.all));for(let k=0;k<want;k++){const last=[...q,...out].slice(-7),of=i=>last.filter(j=>sameArtist(name(i),name(j))).length;
  const c=T.map((_,i)=>i).filter(i=>!q.includes(i)&&!out.includes(i)&&!ban.some(b=>sameArtist(b,name(i)))&&of(i)<2&&!(last.length&&sameArtist(name(i),name(last.at(-1))))).map(i=>[Math.abs(T[i].lift-level)+(T[i].rel?0:12)+(old.has(T[i].id)?25:0)+Math.random()*6,i]).sort((a,b)=>a[0]-b[0]);if(!c.length)break;out.push(c[0][1])}return out};
// Keep going, as a music app does, until there is nothing similar left
const topUp=()=>{if(!S.r.pick||building()||S.i<S.q.length-2)return;const m=queueUp(6,S.g.at(-1),S.q,S.ban);S.q.push(...m);S.g.push(...m.map(()=>S.g.at(-1)))};
const pickList=()=>S.picks.length?S.picks:samples().slice(0,5).map(t=>({...t,lang:'Hindi'}));
const building=()=>S.building&&S.building==S.r.bid;
const playPick=async v=>{const t={...pickList()[v]};if(!t.id)return;run++;cur='';T=[{...t,raw:50,lift:50}];const r={text:'',pick:t.title,bid:Date.now(),now:'Start',s:50,goal:'More like this',g:50,best:0,hear:'',note:'',artists:[],avoid:[],needs:[],movie:'',langs:S.langs};
 Object.assign(S,{r,p:0,g:[50],q:[0],i:0,on:true,quick:0,asked:0,heard:[],any:false,back:false,skip:[],ban:[],slow:false,nope:[],turned:false,why:{},old:null,msg:'',sheet:'',undo:null,log:'',ans:'',kept:'',fixd:'',fresh:false,goal:r.goal,hid:0,mem:{slow:false,early:false,ban:[],songs:[]},scr:'play',building:r.bid});draw();
 const still=()=>S.building==r.bid&&S.r.bid==r.bid;
 try{const a=await artist(t.artist).catch(()=>0),raw=[{...t,artist:{name:t.artist},album:{cover_medium:t.cover}},...(await inTheirs(await like(t,a),[...new Set([...S.langs,...(t.lang?[t.lang]:[])])])).slice(0,36)];if(!still())return;
  const pool=await listen(raw,37,()=>{});if(!still())return;
  let at=pool.findIndex(x=>x.id==t.id);if(at<0){pool.unshift({...t,raw:50});rank(pool);at=0}if(pool.length<4)throw new Error('few');
  const kept=T[0];T=pool;Object.assign(T[at],{preview:kept.preview,at:kept.at});const lv=T[at].lift;r.s=r.g=lv;Object.assign(S,{q:[at],g:[lv],building:0});logRoute();
  const more=queueUp(7,lv,[at]);Object.assign(S,{q:[at,...more],g:[lv,...more.map(()=>lv)]});record();draw()}
 catch(e){console.error(e);if(still()){S.building=0;toast('I couldn’t find more songs like this one right now.');draw()}}};
/* ---------- Tune in: for someone who has no mood, or can't name it ----------
   Five songs in their languages, from still to lively. They slide or tap until one feels right, and that song becomes the
   first of eight at the same level. It never guesses a feeling: choosing a quiet song doesn't mean someone is sad.
   It has its own songs until they choose, so a route that was paused stays safe */
const LEVEL=[6,28,50,72,94],TUNED='Tuned by ear',HUSH='data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';
const tn={open:false,pool:[],five:[],at:2,on:false,seen:new Set(),err:'',url:{}};
const tuneSong=()=>tn.pool[tn.five[tn.at]];
const tunePool=async()=>{const need=S.langs.length?S.langs.slice(0,4):S.likes.length?[]:['English'],like=shuffle(S.likes).slice(0,3);
 const[lists,mine,near]=await Promise.all([Promise.all(need.map(l=>byLang(l,[12,50,90]).then(d=>d.map(t=>({...t,lang:l}))).catch(()=>[]))),Promise.all(like.map(a=>byArtist(a,[12,50,90],S.langs).catch(()=>[]))),need.length?[]:Promise.all(like.map(a=>similar(a).catch(()=>[])))]);
 const old=new Set(S.history.flatMap(h=>h.all)),fresh=d=>[...d.filter(t=>!old.has(t.id)),...d.filter(t=>old.has(t.id))],keys=new Set();
 // some of their own artists, and the rest from their languages, so it is familiar without being only one singer
 return[...shuffle(fresh(mix(mine)).slice(0,24)).slice(0,9),...fresh(shuffle(mix([...lists,...near]).slice(0,120)))].filter(t=>{const k=norm(clean(t.title));return!tn.seen.has(t.id)&&!keys.has(k)&&keys.add(k)}).slice(0,32)};
// One song for each step, never heard in this visit, and five different artists when possible
const deal=()=>{const out=[],free=tn.pool.map((_,i)=>i).filter(i=>!tn.seen.has(tn.pool[i].id));
 for(const v of LEVEL){const left=free.filter(i=>!out.includes(i)),other=left.filter(i=>!out.some(j=>sameArtist(tn.pool[i].artist,tn.pool[j].artist))),c=(other.length?other:left).map(i=>[Math.abs(tn.pool[i].lift-v),i]).sort((a,b)=>a[0]-b[0]);const close=c.filter(x=>x[0]<=c[0][0]+7).slice(0,3);if(close.length)out.push(close[Math.floor(Math.random()*close.length)][1])}
 // still to lively has to be true for the ear, so they stand in measured order
 return out.sort((a,b)=>tn.pool[a].lift-tn.pool[b].lift)};
const tuneIn=async more=>{const me=++run;if(talk.on)talkEnd(false);hush();S.on=false;S.sheet='';cur='';if(!more)tn.seen=new Set();Object.assign(tn,{open:true,five:[],at:2,on:true,err:''});
 // phones only allow sound that starts from a tap, so the player is woken by this tap, while the songs are still loading
 au.src=HUSH;au.play().catch(()=>{});S.scr='tune';draw();
 const still=()=>me==run&&S.scr=='tune';
 try{const left=more?tn.pool.filter(t=>!tn.seen.has(t.id)):[];tn.five=left.length>=12?deal():[];const far=tn.five.some((i,k)=>Math.abs(tn.pool[i].lift-LEVEL[k])>20);
  if(tn.five.length<5||far){tn.five=[];const raw=await tunePool();if(!still())return;const pool=await listen(await inTheirs(raw,S.langs),32,()=>{});if(!still())return;if(pool.length<5)throw new Error('few');tn.pool=pool;tn.five=deal()}
  tn.five.forEach(i=>tn.seen.add(tn.pool[i].id));for(const u of Object.values(tn.url))if(u!=au.src)URL.revokeObjectURL(u);tn.url={};draw();tunePlay();
  // fetch all five now, so sliding between them doesn't wait
  tn.five.forEach(i=>{const t=tn.pool[i];fetch(t.preview).then(r=>r.ok?r.blob():0).then(b=>{if(b&&still()&&tn.five.includes(i)&&tn.pool[i]==t)tn.url[t.id]=URL.createObjectURL(b)}).catch(()=>{})})}
 catch(e){console.error(e);if(!still())return;tn.on=false;tn.five=[];tn.err=/few/.test(e.message)?'I couldn’t find enough songs right now.':'The music catalog is busy right now.';draw()}};
const tunePlay=async()=>{const t=tuneSong();if(!t||!tn.open)return;tn.on=true;tuneShow();au.volume=1;au.muted=!S.snd;if(cur!=t.id){cur=t.id;au.src=tn.url[t.id]||t.preview}
 try{await au.play()}catch(e){if(e.name!='AbortError'&&cur==t.id&&tn.open){tn.on=false;tuneShow()}}};
const tuneStop=()=>{tn.on=false;au.pause();tuneShow()};
const tuneTo=(v,now)=>{v=Math.max(0,Math.min(tn.five.length-1,+v));if(v==tn.at&&now){tn.on?tuneStop():tunePlay();return}if(v==tn.at)return;tn.at=v;tuneShow();clearTimeout(tn.wait);tn.wait=setTimeout(tunePlay,now?0:140)};
// Sliding changes the screen in place. Drawing it again would drop the thumb from under the finger
const tuneShow=()=>{const t=tuneSong(),d=$('#dial');if(S.scr!='tune'||!d||!t)return;if(+d.value!=tn.at)d.value=tn.at;d.setAttribute('aria-valuetext',`Song ${tn.at+1} of ${tn.five.length}, ${t.title} by ${t.artist}`);$('#phone').style.setProperty('--glow',tint(LEVEL[tn.at],1,ROOM));
 document.querySelectorAll('.stop').forEach((b,i)=>{const on=i==tn.at;b.classList.toggle('on2',on);b.setAttribute('aria-pressed',on);b.querySelector('b').innerHTML=on&&tn.on?PA:PL});
 $('#tnow').innerHTML=`<strong>${esc(t.title)}</strong><small>${esc(t.artist)}</small>`};
const tuneClose=()=>{tn.open=false;tn.on=false;clearTimeout(tn.wait);au.pause();cur=''};
// The chosen song plays on without a break, and becomes the first of eight
// they listened to this song and said yes to it, so it is heard already and Next on it is not a skip. Tune in only
const feelsRight=async()=>{const n=tn.five[tn.at],t=tn.pool[n];if(!t)return;run++;clearTimeout(tn.wait);tn.open=false;if(cur!=t.id)cur='';loaded=cur;T=tn.pool;const lv=LEVEL[tn.at];
 const r={text:'',tuned:true,bid:Date.now(),now:TUNED,s:lv,goal:TUNED,g:lv,best:0,hear:'',note:'',artists:[],avoid:[],needs:[],movie:'',langs:S.langs,passed:[...tn.seen].filter(id=>id!=t.id)};
 Object.assign(S,{r,p:0,g:[lv],q:[n],i:0,on:true,quick:0,asked:0,heard:[0],any:false,back:false,skip:[],ban:[],slow:false,nope:[],turned:false,why:{},old:null,msg:'',sheet:'',undo:null,log:'',ans:'',kept:'',fixd:'',fresh:false,goal:TUNED,hid:0,mem:{slow:false,early:false,ban:[],songs:[]},scr:'play',building:r.bid});S.mem=recall(r);logRoute();draw();
 const still=()=>S.building==r.bid&&S.r.bid==r.bid;
 try{const a=await artist(t.artist).catch(()=>0),tag=d=>d.map(x=>({...x,rel:1,...(t.lang?{lang:t.lang}:{})}));
  const[same,near,wide1]=await Promise.all([a?byArtist(a,[lv],S.langs).catch(()=>[]):[],a&&!t.lang?similar(a).catch(()=>[]):[],like(t,a)]);const own=await inTheirs([...tag(same).slice(0,8),...tag(near).slice(0,14),...wide1],[...new Set([...S.langs,...(t.lang?[t.lang]:[])])]);if(!still())return;
  const no=new Set([t.id,...r.passed]),seen=new Set([norm(clean(t.title))]),raw=[{...t,artist:{name:t.artist},album:{cover_medium:t.cover}},...own.filter(x=>{const k=norm(clean(x.title));return!no.has(x.id)&&!seen.has(k)&&seen.add(k)}).slice(0,36)];
  const pool=await listen(raw,37,()=>{});if(!still())return;let at=pool.findIndex(x=>x.id==t.id);if(at<0){pool.unshift({...t});at=0}if(pool.length<8)throw new Error('few');
  Object.assign(pool[at],{preview:t.preview,at:t.at,lift:lv});T=pool;S.q=[at];S.building=0;tuneFill()}
 // nothing closer was found: the songs that are already here still match the level
 catch(e){console.error(e);if(!still())return;S.building=0;tuneFill()}};
const tuneFill=()=>{const gone=T.map((t,i)=>i).filter(i=>S.r.passed?.includes(T[i].id)||S.mem.songs.some(x=>x.id==T[i].id)),m=queueUp(8-S.q.length,S.r.s,[...gone,...S.q],[...S.ban,...S.mem.ban]);
 // rather the same singer again than a short route
 const more=T.map((_,i)=>i).filter(i=>![...gone,...S.q,...m].includes(i)).sort((x,y)=>Math.abs(T[x].lift-S.r.s)-Math.abs(T[y].lift-S.r.s));m.push(...more.slice(0,8-S.q.length-m.length));S.q=[...S.q,...m];S.g=S.q.map(()=>S.r.s);if(!S.i&&S.heard.includes(0))enjoyed();record();draw()};
const again=()=>{S.r.avoid=S.r.avoid.filter(a=>!S.r.artists.some(b=>b.id==a.id));if(S.r.tour)S.r.text=EX[0];S.r.tour=false;S.r.hear=S.r.artists.length?S.r.now==S.r.goal?`You want ${S.r.artists.map(a=>a.name).join(' and ')}, and you’re feeling ${S.r.now.toLowerCase()}.`:`You want ${S.r.artists.map(a=>a.name).join(' and ')}, going from ${S.r.now.toLowerCase()} to ${S.r.goal.toLowerCase()}.`:S.r.hear;return go(S.r.text||S.r.artists.map(a=>a.name).join(' and '),S.r)};
// Low and calm are equally soft. Going from one to the other means staying soft, never a lift
const near=r=>Math.abs(r.s-r.g)<8?0:1;
const A={leave:()=>{S.on=false;au.pause();setTimeout(draw,600);return 1},copy:v=>(copyList(v),1),
tab:v=>{S.scr=v},
home:()=>{run++;if(S.scr=='done'){S.q=[];S.ans='';S.kept='';S.fixd=''}S.sheet='';S.scr='home'},
lang:v=>{S.langs=S.langs.includes(v)?S.langs.filter(x=>x!=v):[...S.langs,v];keepTaste()},unlike:v=>{S.likes=S.likes.filter(a=>a.name!=v);keepTaste()},
done:()=>{keepTaste();S.scr='home';S.picks=[];picks()},taste:()=>{S.scr='setup'},
say:v=>(go(v),1),pick:v=>(playPick(+v),1),replay:v=>{replay(v)},light:v=>(go(v+' songs, I want to feel light'),1),
fixnow:()=>{S.sheet='fixnow'},fixgoal:()=>{S.sheet='fixgoal'},add:()=>{S.sheet='add'},close:()=>{S.sheet=''},
setnow:v=>{Object.assign(S.r,{felt:'',now:NOW[v][0],s:NOW[v][1],note:''});S.p=S.r.best=near(S.r);S.sheet='';S.dealt=null;hush();S.r.hear=`You’re feeling ${S.r.now.toLowerCase()}, and want to feel ${S.r.goal.toLowerCase()}.`},
setgoal:v=>{const old=zone(S.r.g);if(S.r.felt==null)S.r.felt=/^You’re feeling [^,]+\.$/.test(S.r.hear)&&Math.abs(S.r.s-S.r.g)<8?S.r.hear.slice(0,-1):'';Object.assign(S.r,{goal:AFTER[v][0],g:AFTER[v][1],note:''});S.p=S.r.best=near(S.r);S.sheet='';S.dealt=null;hush();S.r.hear=S.r.felt?`${S.r.felt}, and want to feel ${S.r.goal.toLowerCase()}.`:/start/i.test(S.r.now)?`You want to feel ${S.r.goal.toLowerCase()}.`:`You’re feeling ${S.r.now.toLowerCase()}, and want to feel ${S.r.goal.toLowerCase()}.`;if(!S.r.tour&&zone(S.r.g)!=old){again();return 1}},
drop:v=>{S.r.removed=S.r.artists.filter(a=>a.name==v);S.r.artists=S.r.artists.filter(a=>a.name!=v);if(!S.r.artists.length&&!S.r.movie)S.r.hear=`Going from ${S.r.now.toLowerCase()} to ${S.r.goal.toLowerCase()}.`;again();return 1},dropm:()=>{S.r.movie='';again();return 1},
path:v=>{hush();S.p=+v},sip:v=>(sip(+v),1),edit:v=>{const t=v||S.r.text;if(!wide())S.scr='home';draw();const f=$('#mood');f.value=t;f.focus();f.setSelectionRange(t.length,t.length);limit();return 1},left:()=>{S.sheet='left'},back1:v=>{S.learned=S.learned.map(x=>({...x,songs:x.songs.filter(y=>y.id!=v),ban:x.ban.filter(n=>n!=v)})).filter(x=>x.slow||x.early||x.songs.length||x.ban.length);store.set('wl-learned',S.learned);const m=recall(S.r);if(!m.songs.length&&!m.ban.length)S.sheet=''},
putback:()=>{S.r.artists=[...S.r.artists,...S.r.removed];S.r.removed=[];again();return 1},forget:v=>{S.learned=S.learned.filter(x=>x.id!=v);store.set('wl-learned',S.learned)},start:()=>{const p=S.p;start(p);S.on=true;cur=''},editroute:v=>{Object.assign(S,{was:null,ed:+v,cuts:[],sure:false,sheet:'route'})},
cut:v=>{const k=S.saved[S.ed];S.cuts.push({i:+v,t:k.songs.splice(v,1)[0],g:k.g.splice(v,1)[0]});S.sure=false;store.set('wl-routes',S.saved)},
uncut:()=>{const k=S.saved[S.ed],c=S.cuts.pop();k.songs.splice(c.i,0,c.t);k.g.splice(c.i,0,c.g);store.set('wl-routes',S.saved)},
delroute:()=>{if(!S.sure){S.sure=true;return}S.saved.splice(S.ed,1);S.sheet='';S.sure=false;store.set('wl-routes',S.saved);toast('Route deleted')},
tune:()=>(tuneIn(),1),others:()=>(tuneIn(1),1),stop:v=>(tuneTo(v,1),1),feels:()=>(feelsRight(),1),mic:()=>(talk.on?talkStop():talkStart(),1),open:()=>{S.scr='play'},queue:()=>{S.scr='queue'},pp:()=>{S.on=!S.on},snd:()=>{S.snd=!S.snd},skip:()=>{skip()},
prev:()=>{if(au.currentTime<3&&S.i)S.i--;S.skip=S.skip.filter(x=>x!=S.i);au.currentTime=0;S.fresh=false},jump:v=>{if(S.scr=='done')return 1;S.i=+v;S.quick=0;S.fresh=false;S.skip=S.skip.filter(x=>x!=v)},
re:v=>{v=='kind'?otherKind():reroute(v);record();S.on=S.scr!='done'},mood:()=>{S.sheet='mood'},backq:()=>{S.sheet='why'},to:v=>{const mix=S.r.pick;reroute('mood',AFTER[v]);if(mix&&S.scr!='done'){S.r={...S.r,pick:'',now:'Start',s:S.g[0],goal:AFTER[v][0],g:AFTER[v][1]};S.mem.ban=[...S.ban]}S.on=S.scr!='done'},
just:()=>{S.sheet='';S.quick=0;const to=after();if(!S.skip.includes(S.i))S.skip.push(S.i);if(to<0)finish();else S.i=to},
missed:()=>{const m=missedOnes();if(!m.length)return;Object.assign(S,{back:true,i:m[0],scr:'play',on:true,quick:0,skip:S.skip,msg:'',fresh:false});cur=''},anyway:()=>{S.any=true;S.kept='';S.ans='';S.named=null},other:()=>{if(S.r.tuned){tuneIn();return 1}again();return 1},
undo:()=>{if(S.undo){const{hl,saved,snd,on,picks,langs,likes,learned,history}=S;Object.assign(S,JSON.parse(S.undo),{hl,saved,snd,on,picks,langs,likes,learned,history,msg:'',fresh:true})}},
ans:v=>{S.ans=v;S.named=null;S.kept='';S.fixd='';record();draw();const b=$('.learn .two')||$('.learn');if(b){const r=b.getBoundingClientRect(),c=b.closest('.body').getBoundingClientRect();if(r.bottom>c.bottom)b.closest('.body').scrollTop+=r.bottom-c.bottom+20}return 1},miss:v=>{S.fixd=v},
keep:v=>{S.kept=v;if(v=='yes'){S.saved=[{...keepSongs(),text:S.r.text||EX[0],n:S.named?.trim()||nameOf(),l:S.lesson},...S.saved].slice(0,FULL);store.set('wl-routes',S.saved);const L=lesson();if(!S.any&&(L.slow||L.early||L.ban.length||L.songs.length)){S.learned=[{id:Date.now(),moment:moment(S.r),l:S.lesson,...L},...S.learned].slice(0,12);store.set('wl-learned',S.learned)}}},
like:v=>{const a=found[v];if(a&&!S.likes.some(x=>x.id==a.id))S.likes.push(a);keepTaste()},join:v=>{const a=found[v];if(!a)return 1;if(!S.r.artists.some(x=>x.id==a.id))S.r.artists.push(a);S.sheet='';again();return 1}};
let found=[],st;
// Say it when someone is close to the 200 letter limit, instead of just stopping
const limit=()=>talkShow();
// Laptop keys: Space plays or pauses, Escape closes a question
document.addEventListener('keydown',e=>{if(e.key=='Enter'&&/^(rname|rerun)$/.test(e.target.id)){e.preventDefault();if(needName(e.target))return;if(e.target.id=='rname')A.keep('yes');else S.sheet='';return draw()}
 if(e.key=='Escape'&&talk.on){talkEnd(false);if($('#mood'))$('#mood').value='';return draw()}
 if(e.key=='Escape'&&S.sheet){if(S.sheet=='why'||S.sheet=='mood')A.just();else S.sheet='';return draw()}
 if(e.key==' '&&!S.sheet&&S.q.length&&['play','queue','home','lib'].includes(S.scr)&&!e.target.closest('button,input,a,[role=switch]')){e.preventDefault();A.pp();draw()}});
$('#phone').addEventListener('input',e=>{if(e.target.id=='dial')return tuneTo(e.target.value);if(e.target.id=='mood'){if(talk.on)talkEnd(false);limit()}if(e.target.id=='rname'){S.named=e.target.value;needName(e.target);return}if(e.target.id=='rerun'){const k=S.saved[S.ed],n=e.target.value.trim();S.was??=k.n;k.n=n||S.was;store.set('wl-routes',S.saved);needName(e.target);return}if(e.target.id!='who')return;clearTimeout(st);const q=e.target.value.trim(),to=e.target.dataset.to;if(q.length<2){$('#sug').innerHTML='';return}st=setTimeout(async()=>{try{const d=(await dz('search/artist?limit=12&q='+encodeURIComponent(q))).sort((a,b)=>(sim(q,b.name)>=.7)-(sim(q,a.name)>=.7)||b.nb_fan-a.nb_fan).slice(0,4);if($('#who')?.value.trim()!=q)return;found=d.map(a=>({id:a.id,name:a.name,pic:a.picture_medium,fans:a.nb_fan}));$('#sug').innerHTML=found.map((a,i)=>`<button type="button" data-a="${to}" data-v="${i}"><img src="${esc(a.pic)}" alt="">${esc(a.name)}</button>`).join('')||'<p class="hint" style="padding:12px 0">No artist by that name.</p>'}catch{if($('#sug'))$('#sug').innerHTML='<p class="hint" style="padding:12px 0">Couldn’t search right now.</p>'}},300)});
$('#phone').addEventListener('click',e=>{if(e.target.classList.contains('veil')){if(S.sheet=='why'||S.sheet=='mood')A.just();else S.sheet='';return draw()}const b=e.target.closest('[data-a]');if(b&&!A[b.dataset.a](b.dataset.v))draw()});
$('#phone').addEventListener('submit',e=>{e.preventDefault();const t=$('#mood').value.trim();if(!t)return $('#mood').focus();$('#mood').value='';if(HEAVY.test(t)){S.sheet='care';return draw()}go(t)});
$('#hl').onclick=()=>{S.hl=!S.hl;draw()};document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{S.view=b.dataset.view;store.set('wl-view',S.view);draw()});
let was=wide();matchMedia('(min-width:900px)').addEventListener('change',()=>{if(was!=wide()){was=wide();draw()}});
if(taste)pickUp();draw();if(S.half){S.half=false;tuneFill()}picks();
}
