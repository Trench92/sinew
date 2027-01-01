// Body map, exercise figures and icons, taken from the reference prototype.
// Colours are CSS variables, so both themes use the same drawings.

/* ---------- body map: half figure, mirrored ---------- */
const BASE='M0 42L10 42C10 55 13 61 24 66C37 70 51 72 56 88C61 100 62 112 63 124C67 138 71 152 73 168C75 181 79 192 81 201C84 210 82 219 78 221C73 223 70 214 68 204C63 190 57 176 54 163C51 152 47 140 45 127C44 119 42 113 41 109C40 123 36 137 32 151C30 161 31 169 35 181C42 199 42 221 40 245C38 263 34 277 33 290C37 304 36 322 31 341C28 354 26 364 26 373C30 381 35 387 34 392L12 392C9 386 12 378 12 370C10 350 7 326 9 306C10 296 9 288 8 280C6 250 3 226 1 204L0 204Z';
const ARM='M55 156C60 157 65 154 68 158C71 172 75 186 77 197C75 200 72 200 70 198C65 186 58 170 55 156Z';
const FRONT=[['back','M10 52C12 60 17 65 26 68C20 70 15 70 11 69Z'],
['chest','M1.5 75C13 70 27 71 37 79C41 90 38 102 29 108C19 112 8 110 1.5 105Z'],
['shoulders','M31 71C47 71 56 83 58 101C57 108 53 111 49 109C46 96 42 84 31 75Z'],
['biceps','M46 113C51 115 57 113 60 110C63 124 66 138 64 149C60 153 55 151 53 147C49 136 46 124 46 113Z'],
['forearms',ARM],
['core','M1.5 110C6 112 11 113 14 113L14 126L1.5 126ZM1.5 129L14 129L14 142L1.5 142ZM1.5 145L14 145L14 159L1.5 159ZM1.5 162L14 162C14 174 11 186 1.5 197Z'],
['core','M17.5 113C25 112 33 108 38 106C38 122 33 137 29 150C27 160 29 168 32 177C27 183 21 187 16 188C17 176 17.5 164 17.5 150Z'],
['quads','M20 194C27 189 33 185 35.5 189C41 212 40 240 34 263C31 271 27 270 26 262C25 240 23 216 20 194Z'],
['quads','M16 196C20 218 23 242 23 264C21 276 14 277 12 269C8 248 5 228 3.5 209C8 205 12 201 16 196Z'],
['calves','M25 292C33 296 34 314 30 334C28 343 26 350 25 356C21 340 21 312 25 292Z'],
['calves','M12 297C18 300 19 320 16.5 347C12 332 10 314 12 297Z']];
const BACK=[['back','M1.5 46L9 48C11 59 18 65 30 69C21 80 13 102 1.5 124Z'],
['shoulders','M34 71C49 72 57 84 58.5 101C55 107 50 107 47 103C43 93 37 85 28 81Z'],
['back','M26 85C35 87 41 97 42 108C41 124 35 140 29 150C19 149 10 140 4.5 126C13 113 20 99 26 85Z'],
['triceps','M45.5 108C50 111 56 110 60 107C63 122 66 138 64 149C60 153 55 151 53 147C48 135 45 121 45.5 108Z'],
['forearms',ARM],
['back','M1.5 130C7 142 16 151 27 154C26 160 27 165 28 169C18 167 8 170 1.5 177Z'],
['glutes','M1.5 181C12 170 28 171 35 184C40 198 37 213 27 217C17 220 6 216 1.5 209Z'],
['hamstrings','M22 221C30 220 36 216 39 212C41 232 37 255 32 275C28 278 25 273 24.5 267C24 250 23 235 22 221Z'],
['hamstrings','M4.5 216C9 219 14 221 18.5 221C20.5 238 21.5 254 21 271C18 281 12 281 11 274C8 254 5 234 4.5 216Z'],
['calves','M22.5 289C33 290 37 309 32 331C29 338 24 338 22.5 329Z'],
['calves','M19 289L19 327C16 336 12 332 11 321C8 306 10 293 19 289Z']];

// f gives the fill for a muscle group. The label is read out for the pair of figures.
const fig=(ms,f,skin)=>{const h=`<path d="${BASE}" fill="${skin}"/>`+ms.map(([g,d])=>`<path class="mu" data-g="${g}" d="${d}" fill="${f(g)}"/>`).join('');
return `<ellipse cx="0" cy="25" rx="16.5" ry="22" fill="${skin}"/><g>${h}</g><g transform="scale(-1 1)">${h}</g>`};
export const bodies=(f,label)=>`<svg viewBox="-85 0 170 396" role="img" aria-label="${label}">${fig(FRONT,f,'var(--skin)')}</svg><svg viewBox="-85 0 170 396" aria-hidden="true">${fig(BACK,f,'var(--skin)')}</svg>`;

/* ---------- exercise figures: one jointed figure, two poses per lift ---------- */
const V={r:[1,0],l:[-1,0],u:[0,-1],d:[0,1],ru:[1,-.6],lu:[-1,-.8],ld:[-1,.7],rd:[1,.7]};
const ik=(a,b,l1,l2,dir)=>{let dx=b[0]-a[0],dy=b[1]-a[1],d=Math.hypot(dx,dy)||.01;const M=(l1+l2)*.997;if(d>M){b=[a[0]+dx/d*M,a[1]+dy/d*M];dx=b[0]-a[0];dy=b[1]-a[1];d=M}
const t=(l1*l1-l2*l2+d*d)/(2*d),h=Math.sqrt(Math.max(0,l1*l1-t*t)),mx=a[0]+dx/d*t,my=a[1]+dy/d*t,p=[mx-dy/d*h,my+dx/d*h],q=[mx+dy/d*h,my-dx/d*h],w=V[dir];return [(p[0]-q[0])*w[0]+(p[1]-q[1])*w[1]>=0?p:q,b]};
const n1=x=>Math.round(x*10)/10;
/* tapered limb between two round ends */
const limb=(a,b,r1,r2,c)=>{const dx=b[0]-a[0],dy=b[1]-a[1],d=Math.hypot(dx,dy)||.01;const s=Math.max(-1,Math.min(1,(r1-r2)/d)),k=Math.sqrt(1-s*s),ux=dx/d,uy=dy/d,A=[ux*s-uy*k,uy*s+ux*k],B=[ux*s+uy*k,uy*s-ux*k];const P=(o,r,v)=>n1(o[0]+v[0]*r)+' '+n1(o[1]+v[1]*r);
return `<path d="M${P(a,r1,A)}L${P(b,r2,A)}A${r2} ${r2} 0 0 0 ${P(b,r2,B)}L${P(a,r1,B)}A${r1} ${r1} 0 ${s>0?1:0} 0 ${P(a,r1,A)}Z" fill="${c}"/>`};
/* muscle lens lying along one side of a limb */
const lens=(a,b,f,t,side,off,w,c)=>{const dx=b[0]-a[0],dy=b[1]-a[1],d=Math.hypot(dx,dy)||.01,nx=dy/d*side,ny=-dx/d*side,p=(k,o)=>n1(a[0]+dx*k+nx*o)+' '+n1(a[1]+dy*k+ny*o),m=(f+t)/2;
return `<path d="M${p(f,off)}Q${p(m-.12,off+w)} ${p(m,off+w)}T${p(t,off)}Q${p(m+.1,off-w*.75)} ${p(m,off-w*.75)}T${p(f,off)}Z" fill="${c}"/>`};
const ball=(p,r,c)=>`<circle cx="${n1(p[0])}" cy="${n1(p[1])}" r="${r}" fill="${c}"/>`;
const seam=(a,e,h)=>limb(e,h,6.7,4.9,'var(--seam)')+limb(a,e,8.5,6.5,'var(--seam)');
const I='var(--iron)';
const GEAR={kb:(h,a=90,s=1)=>`<g transform="translate(${n1(h[0])} ${n1(h[1])}) rotate(${n1(a-90)}) scale(${s})"><path d="M-6.500 9C-9 1-6-2.500 0-2.500S9 1 6.500 9" fill="none" stroke="${I}" stroke-width="3.600"/><path d="M-7 24.500a10.500 10.500 0 1 1 14 0z" fill="${I}"/></g>`,
db:h=>`<g transform="translate(${n1(h[0])} ${n1(h[1])})"><circle r="7.500" fill="${I}"/><circle r="2.600" fill="var(--fig)"/></g>`,
dbs:(h,a=0)=>`<g transform="translate(${n1(h[0])} ${n1(h[1])}) rotate(${n1(a)})"><path d="M-8 0H8" stroke="${I}" stroke-width="3.600"/><rect x="-14" y="-6.500" width="7" height="13" rx="2" fill="${I}"/><rect x="7" y="-6.500" width="7" height="13" rx="2" fill="${I}"/></g>`};
/* pose: hip, t torso lean, hands relative to shoulder unless A (absolute), feet absolute, toe relative to ankle */
const box=(x,y,w,h)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="7" fill="var(--prop)"/>`;
const MV={
'Raised split squat':{prop:box(4,131,46,39),g:'db',ga:['N','F'],hi:{qN:1,gN:2},ek:'r',track:'hip',e:['ld','ld'],kd:['r','d'],
a:{hip:[102,91],t:4,hN:[3,50],hF:[3,50],fN:[126,164],fF:[43,124],toF:[-12,3]},b:{hip:[94,121],t:16,hN:[3,50],hF:[3,50],fN:[126,164],fF:[43,124],toF:[-12,3]}},
'One-arm row':{prop:box(132,116,60,54),g:'kb',ga:['N'],hi:{bk:1,biN:2},track:'hN',e:['lu','rd'],kd:['r','r'],
a:{hip:[66,96],t:74,hN:[0,51],hF:[30,33],fN:[58,164],fF:[86,164]},b:{hip:[66,96],t:74,hN:[-22,19],hF:[30,33],fN:[58,164],fF:[86,164]}},
'Press-up':{g:'db',ga:['N'],hi:{ch:1,trN:2,abN:2},track:'sh',e:['lu','lu'],kd:['d','d'],
a:{hip:[100.4,125],t:65,hN:[142,161],hF:[142,161],A:1,fN:[28,158],fF:[28,158],toN:[5,9],toF:[5,9]},b:{hip:[107,147],t:82,hN:[142,161],hF:[142,161],A:1,fN:[28,158],fF:[28,158],toN:[5,9],toF:[5,9]}},
'Single-leg deadlift':{g:'kb',ga:['F'],hi:{hmN:1,gN:2,bk:2},track:'sh',e:['ld','ld'],kd:['r','d'],
a:{hip:[92,84.4],t:2,hN:[-2,50],hF:[11,49],fN:[94,164],fF:[80,159],toF:[14,6]},b:{hip:[82,91],t:78,hN:[-26,42],hF:[2,51],fN:[94,164],fF:[6,86],toF:[3,15]}},
'Curl':{g:'db',ga:['N','F'],hi:{biN:1},track:'hN',e:['ld','ld'],kd:['r','r'],
a:{hip:[90,84.3],t:0,hN:[4,51],hF:[10,50],fN:[92,164],fF:[96,164]},b:{hip:[90,84.3],t:0,hN:[18,7],hF:[22,7],fN:[92,164],fF:[96,164]}},
'Triceps extension':{g:'kb',gs:.8,ga:['N'],hi:{trN:1},track:'hN',vb:-34,e:['ru','ru'],kd:['r','r'],
a:{hip:[90,84.3],t:0,hN:[-13,-12],hF:[-13,-12],ba:110,fN:[92,164],fF:[96,164]},b:{hip:[90,84.3],t:0,hN:[3,-50],hF:[3,-50],ba:250,fN:[92,164],fF:[96,164]}},
'One-arm floor press':{g:'kb',ga:['N'],hi:{ch:1,trN:2,shN:2},track:'hN',e:['d','u'],kd:['u','u'],
a:{hip:[104,156],t:-90,hN:[23,-19],hF:[48,8],ba:50,fN:[152,164],fF:[158,164]},b:{hip:[104,156],t:-90,hN:[2,-51],hF:[48,8],ba:62,fN:[152,164],fF:[158,164]}},
'Single-leg hip thrust':{prop:box(2,124,52,46),g:'kb',gh:1,ga:[],hi:{gN:1,hmN:2},track:'hip',e:['rd','rd'],kd:['ru','u'],
a:{hip:[80,149],t:-40,hN:[30,18],hF:[30,18],fN:[136,164],fF:[152,118]},b:{hip:[97,119],t:-88,hN:[42,-9],hF:[42,-9],fN:[136,164],fF:[170,98]}},
'Overhead press':{front:1,g:'dbs',ga:['R','L'],hi:{sh:1,tr:2},vb:-34,a:{R:[13,-4],L:[-13,-4]},b:{R:[2,-51.6],L:[-2,-51.6]}},
'Goblet squat':{prop:box(76,162,20,8),g:'kb',ga:['N'],hi:{qN:1,gN:2},track:'hip',e:['d','d'],kd:['r','r'],
a:{hip:[88,77.6],t:3,hN:[17,10],hF:[17,10],fN:[90,157],fF:[90,157],toN:[16,10],toF:[16,10]},b:{hip:[69,126],t:20,hN:[17,12],hF:[17,12],fN:[90,157],fF:[90,157],toN:[16,10],toF:[16,10]}},
'Bent-over row':{g:'db',ga:['N','F'],hi:{bk:1,biN:2},track:'hN',e:['lu','lu'],kd:['r','r'],
a:{hip:[70,92],t:64,hN:[0,51],hF:[7,50],fN:[78,164],fF:[84,164]},b:{hip:[70,92],t:64,hN:[-19,20],hF:[-13,20],fN:[78,164],fF:[84,164]}},
'Lateral raise':{front:1,g:'dbs',ga:['R'],hi:{shR:1},a:{R:[6,50],L:[-4,51.5]},b:{R:[41,3],L:[-4,51.5]},bendR:'d'},
'Calf raise':{prop:box(103,153,49,17),g:'kb',ga:['N'],hi:{clN:1},track:'hip',wall:152,e:['ld','d'],kd:['r','r'],
a:{hip:[97,76],t:0,hN:[2,50],hF:[51,4],fN:[98,155],fF:[78,132],toN:[14,-6],toF:[-6,13]},b:{hip:[101,58],t:0,hN:[2,50],hF:[48,16],fN:[102,137],fF:[82,114],toN:[10,12],toF:[-6,13]},vb:-34},
'Weighted crunch':{curl:1,g:'kb',gs:.66,ga:['N'],hi:{ab:1},track:'sh',e:['rd','rd'],kd:['u','u'],
a:{hip:[104,156],t:-90,hN:[1,-18],hF:[1,-18],ba:0,fN:[150,164],fF:[156,164]},b:{hip:[104,156],t:-38,hN:[15,-11],hF:[15,-11],ba:52,fN:[150,164],fF:[156,164]}},
'Glute bridge':{hi:{gN:1,hmN:2},ga:[],track:'hip',e:['u','u'],kd:['u','u'],
a:{hip:[100,156],t:-90,hN:[49,7],hF:[49,7],fN:[140,164],fF:[144,164]},b:{hip:[95,132],t:-118,hN:[49,9],hF:[49,9],fN:[140,164],fF:[144,164]}},
'Dead bug':{hi:{ab:1},ga:[],track:'fN',e:['u','u'],kd:['u','u'],
a:{hip:[100,156],t:-90,hN:[2,-51],hF:[6,-50],fN:[138,118],fF:[142,120]},b:{hip:[100,156],t:-90,hN:[2,-51],hF:[-42,-24],fN:[177,148],fF:[142,120]}},
'Bodyweight squat':{hi:{qN:1,gN:2},ga:[],track:'hip',e:['d','d'],kd:['r','r'],
a:{hip:[88,84.4],t:2,hN:[8,49],hF:[8,49],fN:[90,164],fF:[94,164]},b:{hip:[67,130],t:30,hN:[49,2],hF:[49,2],fN:[90,164],fF:[94,164]}}};
// Floor sessions do press-ups with hands flat on the floor, so no dumbbells and a slightly lower body.
MV['Press-up F']={...MV['Press-up'],g:null,ga:[],
a:{...MV['Press-up'].a,hip:[102.9,130.5],t:69.9,hN:[146,166.2],hF:[146,166.2]},
b:{...MV['Press-up'].b,hip:[107.4,150.4],t:84.5,hN:[146,166.2],hF:[146,166.2]}};
// The drawing for an exercise by name, allowing for a plan that does it differently.
export const drawingFor=(plan,name)=>MV[`${name} ${plan}`]?`${name} ${plan}`:name;
const mix=(a,b,k)=>typeof a==='number'?a+(b-a)*k:a.map((v,i)=>v+(b[i]-v)*k);
const FG='var(--fig)',FR='var(--far)',HOT=['','var(--m3)','var(--m2s)'];
const sidePose=(m,k)=>{const a=m.a,b=m.b,g=(n,d)=>mix(a[n]??d,b[n]??a[n]??d,k),hi=m.hi,hip=g('hip'),t=g('t')*Math.PI/180,lo=m.curl?-Math.PI/2:t,wa=[hip[0]+23*Math.sin(lo),hip[1]-23*Math.cos(lo)],sh=[wa[0]+23*Math.sin(t),wa[1]-23*Math.cos(t)];
const H=n=>{const h=g(n);return a.A?h:[sh[0]+h[0],sh[1]+h[1]]};
const nt=t*.85,hd=[sh[0]+21*Math.sin(nt)+(Math.abs(g('t'))<45?2.5:0),sh[1]-21*Math.cos(nt)];
const [eN,hN]=ik(sh,H('hN'),27,25,m.e[0]),[eF,hF]=ik(sh,H('hF'),27,25,m.e[1]),[kN,fN]=ik(hip,g('fN'),40,40,m.kd[0]),[kF,fF]=ik(hip,g('fF'),40,40,m.kd[1]);
const leg=(kn,f,to,c,s)=>limb(f,[f[0]+to[0],f[1]+to[1]],4.6,3,c)+limb(kn,f,7.2,4.2,c)+limb(hip,kn,10.5,7.2,c)+(hi['cl'+s]?lens(kn,f,.04,.66,-1,2.6,4.4,HOT[hi['cl'+s]]):'')+(hi['q'+s]?lens(hip,kn,.14,.94,1,3.4,5,HOT[hi['q'+s]]):'')+(hi['hm'+s]?lens(hip,kn,.2,.95,-1,3.4,4.8,HOT[hi['hm'+s]]):'');
const arm=(e,h,c,s)=>limb(e,h,5.2,3.4,c)+limb(sh,e,7,5,c)+(hi['bi'+s]?lens(sh,e,.24,.95,1,1.6,3.8,HOT[hi['bi'+s]]):'')+(hi['tr'+s]?lens(sh,e,.2,.95,-1,1.6,3.8,HOT[hi['tr'+s]]):'')+(hi['sh'+s]?lens(sh,e,-.2,.42,1,0,5.4,HOT[hi['sh'+s]]):'')+ball(h,3.8,c);
const ba=g('ba',90),gear=(h)=>m.g==='kb'?GEAR.kb(h,ba,m.gs||1):GEAR.db(h);
const uw=[sh[0]-hip[0],sh[1]-hip[1]],mid=[hip[0]+uw[0]*.5,hip[1]+uw[1]*.5];
let s=(m.ga.includes('F')?gear(hF):'')+arm(eF,hF,FR,'F')+leg(kF,fF,g('toF',[15,3]),FR,'F')
+(m.curl?limb(hip,wa,10.5,11,FG)+limb(wa,sh,11,11.5,FG):limb(hip,sh,10.5,11.5,FG))+limb(sh,hd,5.5,5.5,FG)+`<ellipse cx="${n1(hd[0])}" cy="${n1(hd[1])}" rx="9" ry="11" transform="rotate(${n1(nt*57.3)} ${n1(hd[0])} ${n1(hd[1])})" fill="${FG}"/>`
+((hi.ab||hi.abN)&&!m.curl?lens(hip,sh,.16,.68,-1,4.6,4.4,HOT[hi.ab||hi.abN]):'')+(hi.ch?lens(hip,sh,.62,1.06,-1,5,5.6,HOT[hi.ch]):'')+(hi.bk?lens(hip,sh,.26,1.1,1,4.6,6.4,HOT[hi.bk]):'')
+leg(kN,fN,g('toN',[15,3]),FG,'N');
if(hi.gN){const q=[hip[0]+uw[0]*.12,hip[1]+uw[1]*.12],r=[hip[0]+(kN[0]-hip[0])*.34,hip[1]+(kN[1]-hip[1])*.34];const nx=uw[1]/46,ny=-uw[0]/46;s+=`<path d="M${n1(q[0]+nx*9)} ${n1(q[1]+ny*9)}Q${n1(hip[0]+nx*17)} ${n1(hip[1]+ny*17)} ${n1(r[0]+nx*6)} ${n1(r[1]+ny*6)}Q${n1(hip[0]-nx*3)} ${n1(hip[1]-ny*3)} ${n1(q[0]+nx*9)} ${n1(q[1]+ny*9)}Z" fill="${HOT[hi.gN]}"/>`}
if(m.gh){const nx=-uw[1]/46,ny=uw[0]/46;const p=[hip[0]+nx*29+uw[0]*.06,hip[1]+ny*29+uw[1]*.06];s+=GEAR.kb(p,Math.atan2(-ny,-nx)*57.3,.9)}
s+=seam(sh,eN,hN);const nA=arm(eN,hN,FG,'N');s+=m.ga.includes('N')?(a.A?gear(hN)+nA:nA.replace(/<circle[^>]*>$/,'')+gear(hN)+ball(hN,3.8,FG)):nA;
if(m.curl)s+=lens(hip,[wa[0]+(sh[0]-wa[0])*.5,wa[1]+(sh[1]-wa[1])*.5],.08,1,-1,4.5,5,HOT[1]);
return {s,pt:{hip,sh,hN:m.g==='kb'&&m.ga.includes('N')?hN:hN,fN}[m.track||'hip']}};
const frontPose=(m,k)=>{const hi=m.hi,y=39,cx=100,R=mix(m.a.R,m.b.R,k),L=mix(m.a.L,m.b.L,k);const sR=[cx+19,y+3],sL=[cx-19,y+3];
const [eR,hR]=ik(sR,[sR[0]+R[0],sR[1]+R[1]],27,25,m.bendR||'rd'),[eL,hL]=ik(sL,[sL[0]+L[0],sL[1]+L[1]],27,25,'ld');
const leg=s=>limb([cx+s*10,164],[cx+s*14,167],4.5,3.5,FG)+limb([cx+s*10,125],[cx+s*10,164],7,4.2,FG)+limb([cx+s*8.500,86],[cx+s*10,125],10.500,7,FG);
const arm=(a,e,h,s,key)=>seam(a,e,h)+limb(e,h,5.2,3.4,FG)+limb(a,e,7,5,FG)+(hi.tr?lens(a,e,.3,.95,s,1,3.6,HOT[hi.tr]):'')+(hi.sh||hi[key]?lens(a,e,-.24,.56,1,0,7.6,HOT[hi.sh||hi[key]]):'');
const gr=h=>GEAR.dbs(h)+ball(h,3.8,FG);
return {s:leg(1)+leg(-1)+`<path d="M${cx-20} ${y-3}Q${cx} ${y-11} ${cx+20} ${y-3}Q${cx+22} ${y+18} ${cx+15} ${y+34}L${cx+18} ${y+50}Q${cx} ${y+62} ${cx-18} ${y+50}L${cx-15} ${y+34}Q${cx-22} ${y+18} ${cx-20} ${y-3}Z" fill="${FG}"/>`+limb([cx,y],[cx,y-14],6,6,FG)+`<ellipse cx="${cx}" cy="${y-21}" rx="9" ry="11.500" fill="${FG}"/>`+arm(sL,eL,hL,1,'shL')+arm(sR,eR,hR,-1,'shR')+(m.ga.includes('L')?gr(hL):ball(hL,3.8,FG))+gr(hR),pt:hR}};
const pose=(m,k)=>(m.front?frontPose:sidePose)(m,k);
const trail=m=>{const P=[0,.2,.4,.6,.8,1].map(k=>pose(m,k).pt),e=P[5],d=P[4],an=Math.atan2(e[1]-d[1],e[0]-d[0])*57.3;
return `<path d="M${P.map(p=>n1(p[0])+' '+n1(p[1])).join('L')}" fill="none" stroke="var(--move)" stroke-width="2.400" stroke-dasharray="1 5" stroke-linecap="round"/><path d="M-6-5L1 0L-6 5" transform="translate(${n1(e[0])} ${n1(e[1])}) rotate(${n1(an)})" fill="none" stroke="var(--move)" stroke-width="2.800" stroke-linecap="round" stroke-linejoin="round"/>`};
const scene=(m,k,tr)=>`<path d="M0 170H200" stroke="var(--prop)" stroke-width="2"/>${m.wall?`<path d="M${m.wall} ${m.vb||-10}V170" stroke="var(--prop)" stroke-width="3"/>`:''}${m.prop||''}<g class="fg">${pose(m,k).s}</g>${tr?trail(m):''}`;
// k runs from 0, the start of a rep, to 1, the end. tr adds the dotted arrow.
export const draw=(n,k,tr,label)=>{const m=MV[n],t=m.vb||-10;return `<svg class="mv" viewBox="0 ${t} 200 ${182-t}" role="img" aria-label="${label}">${scene(m,k,tr)}</svg>`};
// Runs one rep every 3.6 seconds until the drawing leaves the page. Returns a stop function.
export const play=(svg,n)=>{const m=MV[n],g=svg.querySelector('.fg'),T=3600;let t0=performance.now(),id;const f=t=>{if(!g.isConnected)return;const p=((t-t0)%T)/T;const k=p<.06?0:p<.4?(p-.06)/.34:p<.52?1:p<.95?1-(p-.52)/.43:0;g.innerHTML=pose(m,(1-Math.cos(k*Math.PI))/2).s;id=requestAnimationFrame(f)};id=requestAnimationFrame(f);return ()=>{cancelAnimationFrame(id);g.innerHTML=pose(m,1).s}};

/* ---------- icons ---------- */
const ICONS={cog:'<path d="M4 8h7M17 8h3M4 16h3M13 16h7"/><circle cx="14" cy="8" r="2.8"/><circle cx="10" cy="16" r="2.8"/>',x:'<path d="M6 6l12 12M18 6L6 18"/>',minus:'<path d="M5 12h14"/>',plus:'<path d="M5 12h14M12 5v14"/>',back:'<path d="M15 5l-7 7 7 7"/>',fwd:'<path d="M9 5l7 7-7 7"/>',bell:'<path d="M8.6 10.400 7.700 6.300C7.300 4.600 8.300 3.500 9.800 3.500h4.400c1.500 0 2.500 1.100 2.100 2.800l-.900 4.100"/><path d="M8.700 20.500a6.300 6.300 0 1 1 6.600 0z"/>',cal:'<rect x="4" y="5" width="16" height="15.500" rx="3.500"/><path d="M4 10h16M8.500 3v3.500M15.500 3v3.500"/>',up:'<path d="M4 18l5.500-6 4 3.500L20 7.500M15 7h5v5"/>'};
export const icon=n=>`<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;
