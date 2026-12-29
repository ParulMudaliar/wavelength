// The simple reader: turns a typed sentence into a mood, a destination and who to play.
// It is the backup when no AI is available, and the baseline the AI has to beat.
// Needs words.js first. Used by the page and by evals/run.mjs, so the test always checks the code people actually use.
(() => {
const NOW=[['Low',12],['Drained',20],['Okay',45],['Restless',72],['Happy',74],['Angry',88]];
const AFTER=[['Calm',10],['Light',28],['Romantic',40],['Focused',45],['Fresh',66],['Happy',76],['Energised',94]];
const LANGS=['Hindi','Tamil','Telugu','Punjabi','English','Malayalam','Kannada','Bengali','Marathi','Korean','Spanish'];

// People who may be at risk get support, not a playlist. Better to show it once too often than to miss someone.
const HEAVY=/suicid|kill(ing)? (myself|me now)|end (my life|it all)|want(ed)? to die|wanna die|hurt(ing)? myself|self.?harm|(don.?t|do not) want to (live|be here|exist|wake up)|better off without me|nothing matters( any ?more)?|(no|can.?t (see|find) (a|any|the)|don.?t (see|have) (a|any|the)) (point|reason) (in |to )?(living|life|live|going on|go on|keep going|anything)|can.?t (go on|do this any ?more)|tired of (living|life|being alive)|\b(my )?life (is|feels|seems)( so| just| completely| totally)? (pointless|meaningless|worthless|not worth)|no (purpose|meaning) (in|to) (my )?life|\bi( a|')?m (so |just |completely )?worthless|feel(ing)? (so )?worthless|\b(mar (jana|jaana) (chaht|hai)|marna chaht|jeena nahi chaht|jeene ka mann nahi)|आत्महत्या|खुदकुशी|मर ?जाना (चाह|है)|मरना (चाह|है)|जीना नहीं|जीने का मन नहीं|தற்கொலை|சாகணும்|சாக வேண்டும்|செத்து(ப்|ப் )?போ|வாழ(வே)? (பிடிக்க|விருப்ப|வேண்டா)|ఆత్మహత్య|చనిపోవాల|చచ్చిపోవాల|చావాల|బతకాలని లేదు/i;

// Whole phrases that carry a feeling, turned into a word the lists below know
const GYM=/\b(gym|work ?outs?|training|weights|dead ?lifts?|squats?|bench|lifting|(leg|chest|arm|back|push|pull) day)\b/i;
const SAYING=[
 [/\b(don'?t|do not|no idea|not sure|unsure)( even)? (know )?(what|where|how|who|which)\b[^,.!?]*\b(life|do|doing|going|am|career|future|want)\b|\b(what am i doing|no direction|no clue|lost my way|samajh n(ahi|hi) aa\w*( raha)?( kya karu?n?)?|kya karu?n?\b|enna panradhu\w*|puriyala)/gi,'clueless'],
 [/\b(nothing|everything) (is |ever |keeps |s )?(going|goes|went|works?|working)( out)?( right| wrong| for me)?\b|\b(life is|life'?s|it'?s been|having a) (so |really |too |a )?(hard|tough|rough|unfair|bad)( day| week| time)?|\b(messed|screwed) (it |this |everything )?up|\b(ahead of me|left out|let (me|everyone) down|not good enough|fell apart|falling apart|blue mood|feel\w* (so )?blue)\b|\b(fight|fought|argument|argued) with\b|\blost my\b|\b(failed|flunked)\b/gi,'sad'],
 // "everything feels heavy" is a weight on someone. If the sentence is about the gym, heavy stays with the lively words
 [/\b((feel\w*|felt|heart)|(chest|mind|head|mann|life|everything|day|week)( (is|was|has been|feels?|feeling|felt))+)( (is|was|has been|feels?|so|very|really|too|just|all|kinda|a bit))* heavy\b|\bheavy[- ]?(heart\w*|day|week|mind|chest|feeling)\b/gi,(m,...a)=>GYM.test(a.find((x,k)=>k&&typeof x=='string'&&typeof a[k-1]=='number'))?m:'low'],
 [/\bwiped out\b|\bno motivation\b|\bunmotivated\b|\bcan'?t get (up|out of bed)\b/gi,'tired']];
const FROM=[
 [/\b(clueless|confused|directionless|aimless|torn between|(feel\w*|i'?m|i am|so|bit|totally|completely) (\w+ )?lost\b(?! in)|(feel\w*|i'?m|i am) (\w+ )?stuck\b(?! in))/i,['Unsure',24]],
 [/\b(nostalgic|nostalgia|old memories|childhood memories)\b/i,['Nostalgic',38]],
 [/\b(can'?t sleep|cannot sleep|racing|stress(ed|ful)?|anxious|anxiety|nervous|restless|overthink\w*|overwhelm\w*|too many thoughts|worried|panick\w*|tension|tensed|shaking|scared|afraid|uneasy|presentation|interview|exam (stress|tomorrow)|noise in my head|ghabra\w*)\b/i,3],
 [/\b(angry|furious|annoyed|mad at|pissed|gussa|kovam)\b/i,5],
 [/\b(drained|tired|exhausted|worn out|burnt? out|sleepy|demotivated|long day|thak\w*|kshamisa|no energy)\b/i,1],
 [/\b(sad|sadness|low|feeling down|heart ?broken|heartbreak|break ?up|broke up|dumped|crying|cry|lonely|homesick|gloomy|depress\w*|rejected|miss(ing)?( home| her| him| them| you| my| someone)|away from (home|family)|passed away|died|moved (away|to another)|mood (is )?(off?|kharab)|dimag kharab|dil toot\w*|udaas|dukhi|sogam\w*|kashtam\w*|badha\w*|bejaar|hopeless|helpless|numb|disappointed|insecure|jealous|ashamed|guilty|embarrassed|regret\w*|hurt|devastated|miserable|(feel\w*|i'?m|i am|so) (\w+ )?empty)\b/i,0],
 [/\b(happy|excited|thrilled|great mood|got the job|got in|passed my|we won|i won|promoted|promotion|khush|jolly|santhosham\w*|proud|on top of the world)\b/i,4],
 [/\b(grateful|thankful|blessed|relieved|content|feel\w* loved|hopeful|peaceful and happy)\b/i,['Warm',50]],
 [/\b(bored|bore|okay|fine)\b/i,2]];
const TO=[
 [/\b(calm\w*|peace(ful)?|quiet|relax\w*|to sleep|asleep|can'?t sleep|settle|cool off|wind down|unwind|yoga|meditat\w*|sukoon|shaant|neend|nimmadhi|thoonga|3 ?am|ceiling|silent)\b/i,0],
 [/\b(light(er)?|soft(er)?|slow(er)?|mellow|gentle|melody|melodies|halka|lazy|feel it)\b/i,1],
 [/\b(romantic|love songs?|date night|rain\w*|sunset|night drive|(driving|drive) (alone )?(at )?(late )?night|late night drive|classy|chai|painting|pyaar)\b/i,2],
 [/\b(focus\w*|study\w*|coding|reading|concentrate|padhai)\b/i,3],
 [/\b(energ\w*|pump\w*|gym|work ?out|leg day|running|run|jog\w*|danc\w*|party|loud|full volume|hype|unstoppable|wake me up|heavy|nach\w*|kuthu|semma|dhamaka)\b/i,6],
 [/\b(happy|happier|cheer(ful)?|fun|joy|uplift\w*|cleaning|cooking|mast|jolly|khush)\b/i,5],
 [/\b(fresh|better|good|motivat\w*|lift|accha|nalla)\b/i,4]];
// "sad songs" describes the music they want, not something to be fixed
const KIND=[[/\b(sad|emotional|heartbreak|crying|gloomy)\s+(songs?|ones|music|gaane|paatu|paatalu|hits)\b/i,'Low',12],[/\b(angry|rage)\s+(songs?|ones|music|gaane)\b/i,'Angry',88]];
const STAY=/\b(let me (just )?(be|feel|cry|stay)|(want|like) to (stay|cry|be sad)|just want to cry|stay (sad|angry|here|like this|in)|don'?t (cheer|fix|lift|bring|try to)\b|keep (it|this|that)\b|sit with|wallow|like this (\w+ )?(feeling|mood))/i;
const NEG=/\b(not|no|nothing|never|without|except|avoid|other than|anything but|don'?t (?:want|play|like|feel like)|do not (?:want|play|feel like))\s+([^,.!?;]*?)(?=[,.!?;]|\bbut\b|\bjust\b|\bplease\b|$)|(\w+(?:\s+(?:songs|gaane|paatu|paatalu))?)\s+(?:nahi|mat|vendam|vaddu)\b/gi;

const NEEDS=[
 [/\b(no|without) (lyrics|words|vocals|singing)|instrumental/i,()=>'No lyrics'],
 [/\b(kids?|child(ren)?|toddler|year ?olds?|clean songs?|family friendly)\b/i,()=>'Clean songs only'],
 [/\b(friends|for everyone|everyone (has|likes|wants|is)|guests|with (my )?(parents|family)|group of)\b/i,()=>'Mix for a group'],
 [/\b(?:the )?((?:19|20)?\d0s)\b/i,(m,t)=>/kumar|rafi|lata|asha/i.test(t)?'Older songs only':'Songs from the '+m[1].toLowerCase()],
 [/\b(old|older|purane|purana|retro|classics?|pazhaya|evergreen)\b/i,()=>'Older songs only'],
 [/\b(\d+|five|ten|fifteen|twenty|thirty) ?(minutes?|mins?)\b/i,(m,t)=>/presentation|interview|in (\d+|ten|five) min|arriv/i.test(t)?'':({five:5,ten:10,fifteen:15,twenty:20,thirty:30}[m[1].toLowerCase()]||m[1])+' minutes long']];

// Words that are never an artist on their own. Bands named after them still work when typed in full.
const TALK=new Set(("up down favourite favorite monday tuesday wednesday thursday friday saturday sunday i im i'm ive i've i'll am is are was were be been being a an the and or of by from to for in on at with but so some any just only really very my me mine we our you your it it's its this that these those there here when if while until till as than then too also about after before again right now today tonight tomorrow yesterday morning afternoon evening night late early long day week hour hours minute minutes first last next final round one ones two three five six ten "+
"want wanna need like love feel feels feeling listen listening hear play put give make makes made get gets got getting go going goes gone keep stay let take took bring show start stop find help try come came leave left turn move moved wake watch watching sitting staring waiting arriving delayed driving drive cooking cleaning painting working work office house home train flight beach sunset rain raining outside background traffic drive trip road class dinner guests party gym leg run running yoga meditation "+
"song songs music track tracks playlist album artist artists singer band movie movies film soundtrack hits hit mood vibe vibes something anything nothing everything everyone someone else more most much many little bit lot lots few all both each other another different taste type kind sort style new old latest best good great nice better bad big small full half super "+
"please can can't cannot could would should will won't don't dont do does did didn't not no never without except avoid maybe actually literally yaar bro man guys his her their him them she he they who what where why how because since "+
"head hands mind thoughts dog baby friend friends family parents mother father mom dad boyfriend girlfriend country year years old olds kid kids child finals job exam fan hard die kills instrumental lyrics words clean only mix alone silent slow fast loud soft sleep asleep ceiling volume place part way time energy peace fun "+
"kuch koi hai ho hu hoon raha rahi rahe hua gaya gayi ko ka ki ke se mein me aaj abhi bahut bhi toh chahiye sunao suna laga lagao do dede bajao gaane gaana geet accha acha sahab da ji wala wale wali "+
"oru romba konjam ah iruku irukku paatu paattu podu podunga venum en enakku nalla da dei chala undi ga naku manchi paatalu pata pettu petu kavali").split(/\s+/));
// Hindi, Tamil and Telugu script: common mood words become words this reader knows, and names are spelled out in English letters
const SCRIPT=[
 [/(मूड|दिमाग) (बहुत )?(ऑफ|खराब)|उदास\S*|दुखी|दुःखी|रोना|अकेल\S*|दिल टूट\S*|(மூட்|மூடு) (அவுட்|ஆஃப்|ஆப்)|சோக\S*|கஷ்ட\S*|வருத்த\S*|அழுகை\S*|தனிமை\S*|బాధ\S*|దిగులు\S*|ఏడుపు\S*|(మూడ్|మూడు) (ఆఫ్|బాలేదు)/g,'sad'],
 [/खुश\S*|சந்தோஷ\S*|மகிழ்ச்சி\S*|ஹேப்பி|సంతోష\S*|హ్యాపీ\S*/g,'happy'],
 [/गुस्स\S*|கோப\S*|కోప\S*/g,'angry'],
 [/थक\S*|சோர்வ\S*|களைப்ப\S*|டயர்ட்\S*|అలసట\S*|అలసి\S*/g,'tired'],
 [/टेंशन|तनाव|घबरा\S*|चिंता|बेचैन\S*|டென்ஷன்\S*|பதட்ட\S*|கவலை\S*|టెన్షన్\S*|ఆందోళన\S*/g,'stressed'],
 [/शांत\S*|शांति|सुकून|नींद|நிம்மதி\S*|அமைதி\S*|தூக்க\S*|ప్రశాంత\S*|నిద్ర\S*/g,'calm'],
 [/रोमांटिक|प्यार|इश्क|बारिश|காதல்\S*|ரொமான்டிக்|மழை\S*|ప్రేమ\S*|వర్షం\S*|రొమాంటిక్/g,'romantic'],
 [/नाच\S*|डांस|पार्टी|जोश|குத்து\S*|டான்ஸ்|பார்ட்டி|డాన్స్|పార్టీ/g,'party'],
 [/धीमे|धीरे|हल्क\S*|மெலடி\S*|மெதுவா\S*|మెలోడీ\S*/g,'soft'],
 [/पढाई|படிக்க\S*|చదువు\S*/g,'study'],
 [/नहीं/g,'nahi'],[/(^|\s)मत(?=\s|$)/g,' mat'],[/வேண்டாம்|வேணாம்/g,'vendam'],[/వద్దు/g,'vaddu'],
 [/गान[ेा]|गीत|संगीत|பாட்டு\S*|பாடல்\S*|పాట\S*/g,'gaane'],[/सुना\S*|बजा\S*|लगाओ|चलाओ|போடு\S*|పెట్టు\S*/g,'sunao'],
 // small words that carry no mood and are not names
 [/(^|\s)(है|हैं|हूं|हूँ|हो|मैं|मुझे|मेरा|मेरी|मेरे|मन|का|की|के|को|से|में|और|कुछ|कोई|आज|अभी|बहुत|थोडा|दो|यार|रहा|रही|गया|गई|गयी|लग|चाहिए|अच्छ\S*|இருக்க\S*|எனக்கு|என்|நான்|ரொம்ப|கொஞ்சம்|இன்னைக்கு|இன்று|ஒரு|நல்ல|வேணும்|வேண்டும்|மாதிரி|నాకు|నేను|చాలా|ఉంది|ఉన్నాను|ఒక|కావాలి|కొంచెం|ఈరోజు|మంచి)(?=[\s,.!?।]|$)/g,' hai ']];
// The scripts of India share one layout, so a single table spells a name in any of them: अरिजीत, அனிருத், రెహమాన్
const CONS='k kh g gh n ch ch j jh n t th d dh n t th d dh n n p f b bh m y r r l l zh v sh sh s h'.split(' '),VOW={5:'a',6:'a',7:'i',8:'i',9:'u',10:'u',11:'ri',14:'e',15:'e',16:'ai',17:'o',18:'o',19:'o',20:'au'},SIGN={62:'a',63:'i',64:'i',65:'u',66:'u',67:'ri',70:'e',71:'e',72:'ai',73:'o',74:'o',75:'o',76:'au'};
const spell=w=>{let o='';const c=[...w].map(x=>x.codePointAt(0)),tamil=c[0]>>7==0xb80>>7,north=c[0]<0xb00;c.forEach((p,i)=>{const n=p&127,x=c[i+1]&127;if(n>=21&&n<=57){o+=tamil&&n==36?'th':tamil&&n==26?'s':CONS[n-21];if(!(x>=62&&x<=77))o+='ə'}else o+=VOW[n]||SIGN[n]||(n==1||n==2?'n':'')});
 if(north)o=o.replace(/ə$/,'').replace(/(?<=[aeiouə][^aeiouə]{1,2})ə(?=[^aeiouə]{1,2}[aeiou])/g,'');return o.replace(/ə/g,'a')};
const native=t=>{if(!/[\u0900-\u0d7f]/.test(t))return t;t=t.normalize('NFC').replace(/\u093c/g,'').replace(/।/g,'. ');for(const[r,w]of SCRIPT)t=t.replace(r,m=>(/^\s/.test(m)?' ':'')+w);return t.replace(/[\u0900-\u0d7f]+/g,spell).replace(/\s+/g,' ').trim()};
// Emoji only count when the words say nothing about a mood, so "so happy 😭" stays happy
const FACES=[[/[😭😢😔😞😥😿🙁☹💔🥺😓]/u,'sad'],[/[😡😠🤬👿]/u,'angry'],[/[😴🥱😩😫😪]/u,'tired'],[/[😰😟😨😱😖]/u,'stressed'],[/[🥳🎉💃🕺🔥💪🏋]/u,'party'],[/[❤🥰😍😘💕💖💗🌧☔]/u,'romantic'],[/[😊😁😄😀😃🙂☺😆]/u,'happy'],[/[😌🧘🍃]/u,'calm']];
const face=t=>FACES.find(f=>f[0].test(t))?.[1];
// Asking for music without naming a mood is fine. Anything else that says nothing gets a question, not random songs
const ASK=/\b(play|something|anything|songs?|music|tracks?|playlist|surprise|whatever|kuch|sunao|suna|bajao|lagao|gaan[ae]|geet|paatu|paattu|paatalu|pata|podu|pettu)\b/i;
const CHEER=/\b(don'?t|do not|stop|quit|no need to|spare me|not here to|without)\b[^,.!?;]*\b(positiv\w*|smile|cheer(ing)? up|look on the bright|motivat\w*|good vibes|be happy|advice|lectur\w*|pep talk)\b/i;
const norm=s=>String(s).toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]/gu,'');
const lev=(a,b)=>{let p=[...Array(b.length+1).keys()];for(let i=1;i<=a.length;i++){const c=[i];for(let j=1;j<=b.length;j++)c[j]=Math.min(p[j]+1,c[j-1]+1,p[j-1]+(a[i-1]!=b[j-1]));p=c}return p[b.length]};
const sim=(x,y)=>{const a=norm(x),b=norm(y);if(!a||!b)return 0;if(a==b)return 1;const w=String(y).split(/[\s.]+/).map(norm);if(a.length>3&&w.some((_,i)=>w.slice(0,i+1).join('')==a))return .9;if(a.length>4&&w.includes(a))return .85;return 1-lev(a,b)/Math.max(a.length,b.length)};
// "I am tired" is not the group IAM: words starting with "I" must be spaced like the name. "black pink" is still BLACKPINK
const spaced=(q,a)=>!/^i\s/i.test(q)||/\s/.test(a.name.trim());
// Short words need an exact match: "stay" is not STAYC, and "done" is not Rone
// A phrase made only of everyday words counts when a very well known act has exactly that name, such as Queen
const everyday=q=>q.toLowerCase().split(/\s+/).every(w=>EVERYDAY.has(w.replace(/'s$/,''))||TALK.has(w));
// One slipped letter in a well known first or last name: "arjit" is still Arijit Singh
const slip=(q,a)=>!/\s/.test(q)&&norm(q).length>4&&a.nb_fan>=20000&&/\s/.test(a.name)&&String(a.name).split(/[\s.]+/).some(w=>norm(w).length>4&&lev(norm(q),norm(w))==1);
const pick=(q,found,min=1000)=>{const n=norm(q).length,plainWord=everyday(q);return found.map(a=>({a,s:sim(q,a.name)})).filter(({a,s})=>plainWord?s==1&&spaced(q,a)&&a.nb_fan>=(/\s/.test(q)?20000:1e6):a.nb_fan>=min&&(s==1?n>2:s>=.85?n>4:n>6&&s>=.76)||!plainWord&&slip(q,a)).sort((x,y)=>y.a.nb_fan-x.a.nb_fan)[0]?.a};

const plain=t=>String(t).replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim();
// Every phrase worth looking up, longest first
const phrases=text=>{const out=[];for(const seg of text.split(/[,&+\/!?;:]|\.\s|\band\b|\bor\b|\bbut\b/i)){let runs=[[]];for(const w of seg.split(/\s+/).map(w=>w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}.]+$/gu,'')).filter(Boolean)){if(TALK.has(w.toLowerCase())||/^\d/.test(w)||LANGS.some(l=>l.toLowerCase()==w.toLowerCase())||/^(b|k|t|h)ollywood$/i.test(w))runs.push([]);else runs.at(-1).push(w)}
 // names made of everyday words, such as Nothing But Thieves, only count when the whole name is there
 for(const r of runs.filter(r=>r.length))for(let n=Math.min(4,r.length);n;n--)for(let i=0;i+n<=r.length;i++)out.push(r.slice(i,i+n).join(' '))}return out};
// Names made of everyday words (Bad Bunny, One Direction, Nothing But Thieves) are only tried at the start of a clause
const whole=text=>{const o=[];for(const c of text.split(/[,.!?;]|\b(?:by|from|and|or|play|some)\b/i)){const w=c.replace(/[^\p{L}\p{N}' ]/gu,' ').split(/\s+/).filter(Boolean);for(const n of[3,2])if(w.length>=n)o.push(w.slice(0,n).join(' '))}return o};
const strip=(t,rs)=>rs.reduce((s,[r])=>s.replace(new RegExp(r,'gi'),' , '),t);

const names=async(text,look,max=8)=>{const got=[],used=[];let n=0;
 for(const q of phrases(text)){if(n>=max)break;if(used.some(u=>norm(u).includes(norm(q))||norm(q).includes(norm(u))))continue;n++;const a=pick(q,await look(q),/\s/.test(q)?1000:3000);if(a&&!got.some(g=>g.id==a.id)){got.push(a);used.push(q)}}return got};

const read=async(raw,taste,by)=>{const t=native(plain(raw)),x=await words(t,taste,by),f=!x.heavy&&!x.f&&!x.t&&face(t);return{...(f?await words(t+', '+f,taste,by):x),text:plain(raw),heavy:x.heavy||HEAVY.test(plain(raw))}};
const words=async(text,taste,{look,film})=>{
 if(HEAVY.test(text))return{heavy:true,artists:[],avoid:[],needs:[],movie:'',langs:taste,text};
 const needs=NEEDS.map(([r,f])=>{const m=text.match(r);return m&&f(m,text)}).filter(Boolean).filter((v,i,a)=>!(v=='Older songs only'&&a.some(x=>/^Songs from/.test(x)))&&a.indexOf(v)==i);
 const stay=STAY.test(text);let out='',t=SAYING.reduce((a,[r,w])=>a.replace(r,w),text).replace(/\bcalm(ing)?( \w+)?( \w+)? down\b/gi,'calm')
  // "iam feeling low" is "I am" typed quickly. "play IAM" and "IAM songs" still mean the group
  .replace(/(^|[,.!?;]\s*|\b(?:and|but|so|because|now|today|hi|hey|hello)\s+)iam(?=\s+(?!songs?\b|music\b|tracks?\b|and\b|or\b)\w)/gi,'$1I am');
 // full band names that contain everyday words are found before "nothing" or "no" is treated as a refusal
 let artists=[];for(const q of whole(t).slice(0,6)){const a=pick(q,await look(q),100000);if(a&&(sim(q,a.name)==1)){artists.push(a);t=t.replace(q,' , ');break}}
 if(!stay)t=t.replace(NEG,(m,_,a,b)=>{out+=' , '+(a||b||'');return ' , '});
 let from,to;const kind=KIND.find(k=>k[0].test(t));
 if(kind){to=[kind[1],kind[2]];t=t.replace(kind[0],' , ')}else{const f=FROM.find(x=>x[0].test(t));from=f&&(f[1].map?f[1]:NOW[f[1]]);const rest=f&&f[1]!=3?t.replace(f[0],' '):t;const g=TO.find(x=>x[0].test(rest));to=g&&AFTER[g[1]]}
 if(out){if(/\b(slow|boring|sleepy)\b/i.test(out)){from=null;to=to&&to[1]>58?to:AFTER[5]}else if(/\b(sad|low|gloomy)\b/i.test(out)){from=null;to=to||AFTER[5]}else if(/\b(loud|fast|party|energetic|noisy|heavy|cheer\w*|happy|upbeat|lively|motivat\w*|inspir\w*)\b/i.test(out)&&(!to||to[1]>58))to=AFTER[1];if(/\b(love|romantic)\b/i.test(out))needs.push('Leave out love songs')}
 // someone who refuses cheering up gets something soft, never the cheerful default
 if(!from&&!to&&CHEER.test(text))to=AFTER[1];
 // anxious and nowhere named: head for calm, because staying there would mean restless songs
 if(from==NOW[3]&&!to&&!stay)to=AFTER[0];
 // no destination given, or they asked to stay: stay with the feeling instead of trying to fix it
 const sit=!!(from&&(stay||!to));if(sit)to=from;
 const langs=LANGS.filter(l=>new RegExp('\\b'+l+'\\b','i').test(t));for(const[r,l]of[[/bollywood/i,'Hindi'],[/tollywood/i,'Telugu'],[/kollywood/i,'Tamil'],[/hollywood/i,'English']])if(r.test(t)&&!langs.includes(l))langs.push(l);
 let movie='';const cue=t.match(/\b(?:play |the )*([^,.!?]+?)\s+(?:soundtrack|ost)\b/i)||t.match(/\b(?:movie|film)\s+(?:called\s+)?([^,.!?]+)/i)||t.match(/\b(?:songs?|music|gaane|soundtrack|ost)\s+(?:from|of)\s+(?:the (?:movie|film) )?([^,.!?]+)/i);
 if(cue){const q=cue[1].trim();if(!/^\s*(the )?\d|^(the )?(19|20)?\d0s|^my\b|^the\b/i.test(q)&&!pick(q,await look(q),20000)&&await film(q)>3){movie=q;t=t.replace(q,' ')}}
 const left=strip(t,[...FROM,...TO,...KIND]);if(!movie)for(const a of await names(left,look))if(!artists.some(b=>b.id==a.id))artists.push(a);
 const avoid=out?await names(strip(out,[...FROM,...TO]),look,4):[];avoid.forEach(a=>needs.push('Leave out '+a.name));
 // say which name wasn't found, instead of quietly playing someone else
 const missed=artists.length||movie?[]:phrases(left).filter(q=>!/\s/.test(q)&&q.length>3&&!everyday(q)).slice(0,2);
 return{f:from||0,t:to||0,sit,missed,langs,artists,avoid,movie,needs,heavy:false,text}};

// Turns either reader's answer into what the page shows
const settle=(x,taste)=>{
 // Whatever a reader answers, never head towards something the person just refused
 if(x.refuse=='lively'&&(x.t?x.t[1]>58:!x.f||x.f[1]>58)){x.t=AFTER[1];x.sit=false}
 if(x.refuse=='soft'&&(x.t?x.t[1]<40:!x.f||x.f[1]<40)){x.t=AFTER[5];x.sit=false}
const who=x.artists.map(a=>a.name).join(' and ')||(x.movie&&'songs from '+x.movie),none=!x.f&&!x.t;
 const g=x.t||(x.f?x.f:['Lifted',66]),f=x.f||(none?['Easy start',28]:['Start',g[1]>50?Math.max(0,g[1]-12):g[1]+(g[1]<20?14:10)]);
 const same=x.sit||(x.f&&x.t&&Math.abs(x.f[1]-x.t[1])<8);
 const hear=x.hear||(who?`You want ${who}${x.sit?`, and you’re feeling ${f[0].toLowerCase()}`:x.t?`, and to feel ${g[0].toLowerCase()}`:''}.`:none?'You want something good on.':same?`You’re feeling ${f[0].toLowerCase()}, so I’ll stay with that.`:x.f?`You’re feeling ${f[0].toLowerCase()}, and want to feel ${g[0].toLowerCase()}.`:`You want to feel ${g[0].toLowerCase()}.`);
 const lost=none&&!who&&!(x.needs||[]).length&&!(x.avoid||[]).length&&!x.langs?.length&&!x.heavy&&((x.missed||[]).length>0||!ASK.test(native(String(x.text||''))));
  const said=String(x.text||'').split(/[^\p{L}'’]+/u).filter(Boolean),real=said.length>2&&said.filter(everyday).length>=said.length*.75;
 return{asked:!!x.langs?.length,named:x.artists.length>0,lost:lost&&(real&&!(x.missed||[]).length?'event':'unknown'),text:x.text,now:f[0],s:f[1],goal:g[0],g:g[1],best:same?0:1,hear,missed:x.missed||[],note:none?'You didn’t name a mood, so I’ll start easy and lift slowly.':'',artists:x.artists,avoid:x.avoid||[],needs:x.needs||[],movie:x.movie||'',langs:x.langs?.length?x.langs:taste,heavy:!!x.heavy,live:!!x.live}};
// The AI's sentence is only shown if it reads like one said to the listener. "You boss shouted at me" is not, so our own sentence is used
const clear=h=>{h=String(h||'').trim().replace(/’/g,"'");return !/\b(i|i'm|i've|me|my|mine)\b/i.test(h.replace(/"[^"]*"|“[^”]*”/g,''))&&(/^your \w+/i.test(h)||/^you'(re|ve|d|ll) \w+/i.test(h)||/^you (are|were|feel|felt|want|need|have|had|just|only|would|could|can|do|don't|didn't|can't|cannot|aren't|say|said|like|love|miss|got|get|asked|wanted|typed|named|chose|seem|sound|think|hope|wish|prefer|enjoy|finished|started|passed|lost|won|broke|missed)\b/i.test(h))};
// The AI's answer, in the same shape as the simple reader's
const fromAI=(d,taste)=>{const lab=(l,v)=>{l=String(l||'').split(/ or |\/|,/)[0].trim();return l?[l[0].toUpperCase()+l.slice(1),v]:0};return{f:lab(d.from_label,d.from_level),t:lab(d.to_label,d.to_level)||(d.from_label&&lab(d.from_label,d.from_level)),sit:!!d.stay||!!(d.from_label&&!d.to_label),langs:(d.languages||[]).filter(l=>LANGS.includes(l)),movie:d.film||'',needs:[...(d.needs||[]),...(d.avoid_artists||[]).map(a=>'Leave out '+a)],hear:clear(d.heard)?kind(d.heard):'',refuse:d.refuses,heavy:!!d.needs_support,live:true}};
// Best of both. The AI understands meaning; exact rules never overlook "for my 5 year old" or "from the 80s".
// If the AI finds no mood at all, the simple reader's guess is used. Either one can call for support.
const nobody={look:async()=>[],film:async()=>0};
const combine=async(text,ai,taste)=>{const s=await read(text,taste,nobody);const blank=!ai.f&&!ai.t&&ai.refuse!='lively'&&ai.refuse!='soft';
 // Relate first: someone who only says they feel low or drained hasn't asked to go anywhere. If the AI guesses a soft
 // destination that they never mentioned, stay with the feeling instead. Anything they did ask for is always kept
 const guess=ai.f&&ai.t&&!ai.sit&&(!s.t||s.sit)&&ai.f[1]<34&&ai.t[1]<34;if(guess)ai={...ai,t:ai.f,sit:true};
 return{...ai,text,heavy:ai.heavy||s.heavy,needs:[...new Set([...ai.needs,...s.needs])],...(blank?{f:s.f,t:s.t,sit:s.sit}:{})}};
// "You are clueless about life" sounds like a verdict. A feeling is something you have right now, not who you are
const kind=h=>String(h).trim().replace(/^you(?: are|['’]re) (?!feeling|not\b|in\b|a\b|an\b|the\b|at\b|on\b|up\b|home\b|about\b|done\b|ready\b|looking|\w+ing\b)/i,'You’re feeling ');
// Someone who has no mood, or can't name it. They get Tune in, which plays songs and lets them choose by ear, instead of being
// asked again for the one thing they can't give. "Mood off" is a feeling (low), so it never counts. Everything else in the
// sentence has to be small talk: an artist, a feeling or a worry means the normal reader takes over
const SMALL=new Set(("i i'm im am me my mera mere meri mujhe hai h he ye yaar bro man dude hi hello hey please pls so but and or to be honest honestly tbh really exactly even just at all right now today tonight currently actually the a time have got have have has there is in no not dont without know sure unsure idea idk dunno tell say decide explain describe name cant pata nahi nahin nhi nai kya kaisa konsa kaunsa kar raha rahi lag aaj abhi kuch bhi koi hi sunu sunna sunao suna bajao laga lagao gaana gaane entha oru um illa illai ledu ledhu theriyala teliyadu enaku naku play something anything whatever songs song music some you choose pick surprise for of it it's its feel feeling feelings how what which kind type that particular specific special clear real mood moodum moodu listen hear want wanna should uh hmm well maybe also any").split(' '));
const nomood=raw=>{const said=plain(raw);if(HEAVY.test(said))return false;
 const t=native(said).toLowerCase().replace(/\b(do not|don't|haven't|do'nt)\b/g,'dont').replace(/\b(can't|cannot|can not)\b/g,'cant').replace(/\bmu+d(?=\b|um)/g,'mood').replace(/[^\p{L}\p{M}']+/gu,' ').trim();if(!t||HEAVY.test(t))return false;
 const w=t.split(' '),none=/\bmood/.test(t)&&/\b(no|not|dont|without|nahi|nahin|nhi|nai|illai?|ledh?u)\b/.test(t)&&!/\bthe mood\b|\bmood (for|to|of)\b/.test(t),
  lost=/\b(dont( \w+)? know|not sure|unsure|no idea|idk|dunno|pata (nahi|nahin|nhi)|theriyala|teliyadu)\b/.test(t)||/\bcant( \w+)? (tell|say|decide|explain|describe|name)\b/.test(t)&&/\b(feel\w*|mood|listen|hear|play)\b/.test(t);
 return(none||lost)&&!/\bwant\b(?! to (listen|hear|play|feel)\b)|\bknow (the |any |that |song)/.test(t)&&w.every(x=>SMALL.has(x))};
globalThis.WL={nomood,native,clear,kind,fromAI,combine,NOW,AFTER,LANGS,HEAVY,norm,sim,pick,read,settle,phrases,whole};
})();
