// Pisca, o mascote do Arrisca Aí: 2D liso, desenhado em canvas, montado em partes e animado por molas.
// Na página ele é só um <canvas class="pk" data-p="inicio|vivo|festa|certo|errado|rosto">: quem desenha e troca a cara é o laço do fim deste arquivo.
// criaPisca(): p.humor('calmo'); p.anda(dt) devolve o que aconteceu; p.desenha(ctx) com a origem no chão e ~290 de altura.
// navegador antigo (Android e TV sem atualizar) não tem roundRect: sem isto o Pisca não aparecia
if(typeof Path2D==='function')for(const C of [Path2D,CanvasRenderingContext2D])if(!C.prototype.roundRect)C.prototype.roundRect=function(x,y,w,h,r){r=Math.min(r,w/2,h/2);this.moveTo(x+r,y);this.arcTo(x+w,y,x+w,y+h,r);this.arcTo(x+w,y+h,x,y+h,r);this.arcTo(x,y+h,x,y,r);this.arcTo(x,y,x+w,y,r);this.closePath()};
function criaPisca(op={}){
const {PI,sin,cos,max,min,abs,exp,sqrt,hypot,asin,atan2}=Math,lerp=(a,b,t)=>a+(b-a)*t,cl=(x,a=0,b=1)=>max(a,min(b,x)),sv=(a,b,x)=>{x=cl((x-a)/(b-a));return x*x*(3-2*x)};
const V='#3A0612',hx=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)),mix=(a,b,t)=>{a=hx(a);b=hx(b);return `rgb(${a.map((v,i)=>v+(b[i]-v)*t|0)})`};
let c,L=1;const cor=(on,off)=>L>.995?on:mix(off,on,cl(L)); // cor acesa/apagada
// ---------- pincéis
const traco=(p,w,s=V)=>{c.lineWidth=w;c.strokeStyle=s;c.stroke(p)};
const dentro=(p,f)=>{c.save();c.clip(p);f();c.restore()},PT=f=>{const p=new Path2D();f(p);return p},fio=pts=>{const p=new Path2D();pts.forEach((q,i)=>i?p.lineTo(q[0],q[1]):p.moveTo(q[0],q[1]));return p};
const capsula=(p,x1,y1,x2,y2,r)=>{const a=atan2(y2-y1,x2-x1);p.moveTo(x1+r*cos(a+PI/2),y1+r*sin(a+PI/2));p.arc(x1,y1,r,a+PI/2,a+PI*1.5);p.arc(x2,y2,r,a-PI/2,a+PI/2);p.closePath()};
const curva=(a,b,d,e,n)=>Array.from({length:n},(_,i)=>{const t=i/(n-1),u=1-t;return [0,1].map(k=>a[k]*u*u*u+3*b[k]*u*u*t+3*d[k]*u*t*t+e[k]*t*t*t)});
// ---------- pose
const base={x:0,y:0,aga:0,est:0,incl:0,cz:0,vira:0,cima:0,lx:0, mlx:-66,mly:56,mlr:-2.9,l1:.3,l2:.3,l3:.3,lp:.45,ls:.2,lc:1, mrx:66,mry:56,mrr:2.9,r1:.3,r2:.3,r3:.3,rp:.45,rs:.2,rc:1,
 plx:-19,ply:0,pla:0,pls:-1,prx:19,pry:0,pra:0,prs:1, ox:0,oy:0,pal:0,wk:0,ri:0,bai:.12,pup:1,sh:0,sa:0,sd:0, bw:19,bc:9,ba:0,bo:0,bx:0,by:-47,bz:0};
const P={...base},vel=Object.fromEntries(Object.keys(base).map(k=>[k,0]));let alvo={...base},A={};
const MOLA=k=>/^(ox|oy)$/.test(k)?[420,38]:/^(pal|wk|ri|bai)$/.test(k)?[560,42]:/^b[wcaoxyz]$|^s[had]$/.test(k)?[330,24]:/^(m[lr][xyr]|p[lr][xyas]|y|aga|est)$/.test(k)?[250,21]:/^[lr][123ps]$/.test(k)?[300,24]:[120,13.5],mk=Object.fromEntries(Object.keys(base).map(k=>[k,MOLA(k)]));
let nome='calmo',th=0,tt=0,pisca=1.5,pn=0,vagX=0,vagY=0,vag=1,olhX=0,olhY=0,foco=0,toque=0,luz=1,giroD=0,frE=0,frD=0,larg=150,dirC=1,xC=0,pisou=0,moleza=0,lagX=0,lagV=0,coroa=null,ev=[];
const mv=[-1,-1],cv=[1,1];let corrA=0;const cic=(t,p)=>((t%p)+p)%p;
const QUADRIL={mlx:-47,mly:80,mlr:1.15,l1:.05,l2:.05,l3:.05,lp:.1,lc:1.5};
const HUM={
 calmo(t){const r=sin(t*2),q=cic(t,11),a={aga:.05+.03*r,incl:.02*sin(t),cz:-.03*sin(t),...QUADRIL,mly:86+1.2*r,mry:58+1.5*r};
  if(q>.7&&q<3.3){const b=sv(.7,1,q);Object.assign(a,{mrx:97,mry:186+2*r,mrr:.1+.05*sin(q*7),r1:1,r2:0,r3:0,rp:.05,rc:1.1,cz:-.1,incl:-.035,wk:q>1.05&&q<2.7?1:0,bw:23,ba:25,bc:7,bx:3,by:-55,bz:2,sh:4,sd:-3,aga:.02});}
  else if(q>4&&q<6.9){const w=sin((q-4)*11);Object.assign(a,{mrx:101+5*w,mry:180,mrr:.12+.42*w,r1:1,r2:1,r3:1,rp:1,rs:.9,rc:1.05,cz:-.07,incl:-.03,ri:q>4.9&&q<6.3?1:0,bw:24,ba:30,bc:7,by:-57,sh:5})}
  else if(q>7.7&&q<10){const l=q<8.9?-1:1;Object.assign(a,{vira:.42*l,ox:.75*l,cz:.05*l,ba:0,bw:13,bc:5,bx:3*l,sd:4*l,pra:-.28*max(0,sin(q*11))})}return a},
 feliz(t){const p=1.06,n=Math.floor(t/p),q=cic(t,p),flip=n%3===2,a={bw:27,bc:7,ba:37,by:-60,sh:6,l1:1,l2:1,l3:1,lp:1,ls:1,r1:1,r2:1,r3:1,rp:1,rs:1};
  if(q<.24)Object.assign(a,{aga:1.15,est:-.09,mlx:-76,mly:44,mlr:-2.3,mrx:76,mry:44,mrr:2.3,cima:-.3,lc:1.2,rc:1.2});
  else if(q<.78){const u=(q-.24)/.54,h=4*u*(1-u);Object.assign(a,{dir:1,y:(flip?80:62)*h,est:.13*(1-u)*sv(0,.1,u)-.02,cima:.3,ri:1,plx:-30-10*h,prx:30+10*h,ply:(flip?80:62)*h+15*h,pry:(flip?80:62)*h+4*h,pla:.55*h,pra:-.35*h});if(flip){Object.assign(a,{giro:PI*2*sv(.02,.98,u),mlx:-62,mly:112,mrx:62,mry:112,mlr:-.6,mrr:.6,plx:-22,prx:22})}else Object.assign(a,{mlx:-98,mly:200,mlr:-.42,mrx:98,mry:200,mrr:.42,lc:.8,rc:.8})}
  else{const u=(q-.78)/.28;Object.assign(a,{aga:.95*(1-u),est:-.12*(1-u),mlx:-88,mly:150,mlr:-.7,mrx:88,mry:150,mrr:.7})}return a},
 medo(t){const q=cic(t,6),k=q>2.4&&q<3.9?max(0,sin((q-2.4)*17)):0,tr=q<2.1||q>4.6?1.3*sin(t*36):0;return {lx:tr,aga:.24,cz:.06*sin(t*1.2),mlx:-50,mly:116,mlr:-.1,l1:.9,l2:.9,l3:.9,lp:.7,ls:.7,mrx:50,mry:116+9*k,mrr:.1-.22*k,r1:k?.2:.9,r2:k?.2:.9,r3:k?.2:.9,rp:.7,rs:.7,frE:1,frD:1,lc:1,rc:1,pup:.74,sa:.36,sh:4,ox:.65*sin(t*.9),oy:.1,ba:0,bw:12,bc:-5,by:-47}},
 torce(t){const b=abs(sin(t*4.6));return {aga:.34*(1-b),est:.05*b,y:0,mlx:-58,mly:124+15*b,mlr:-.3,mrx:58,mry:124+15*b,mrr:.3,l1:0,l2:0,l3:0,r1:0,r2:0,r3:0,lp:0,rp:0,frE:1,frD:1,ba:23,bw:21,bc:7,by:-54,sh:5,cz:.05*sin(t*4.6)}},
 errou(t){const r=sin(t*1.6);if(t<.5){const j=sin(t*85)*4*(1-t);return {lx:j,est:.09,aga:-.12,pup:.45,sh:11,ba:20,bw:11,bc:-3,by:-56,mlx:-84,mly:138,mlr:-.9,mrx:84,mry:138,mrr:.9,l1:1,l2:1,l3:1,lp:1,ls:1,r1:1,r2:1,r3:1,rp:1,rs:1}}
  return {aga:.62+.03*r,est:-.045+.008*r,incl:.03*sin(t*.8),cz:.1*sin(t*.8+.4),cima:-.62,mlx:-60,mly:32+1.5*r,mlr:-3.05,mrx:60,mry:32+1.5*r,mrr:3.05,l1:.35,l2:.35,l3:.35,lp:.3,ls:.1,r1:.35,r2:.35,r3:.35,rp:.3,rs:.1,lc:.5,rc:.5,pal:.4,oy:-.55,ox:.3*sin(t*.7),sa:.34,sh:-1,ba:0,bw:15,bc:-9,by:-46,pls:-.8,prs:.8}},
 pensa(t){const r=sin(t*1.8),l=cic(t,5.2)>2.7?1:-1;return {aga:.06+.02*r,incl:.035,cz:.09+.02*r,vira:.16*l,cima:.22,mrx:42,mry:124+1.5*r,mrr:-.62,r1:.85,r2:0,r3:0,rp:.6,rs:.1,rc:1.25,frD:1,...QUADRIL,ox:.45*l,oy:.75,pal:.12,sd:-5,sh:4,ba:0,bw:11,bc:-3,bx:4,by:-48,bz:-3,pra:-.34*max(0,sin(t*8)),prx:24}},
 corre(t){const f=t*10.2,s=sin(f),k=cos(f),d=dirC,pe=q=>{const a=-sin(q),b=cos(q);return {x:8+38*b,y:max(0,a)*30,a:a>0?.95*a*(b<.3?1:.4)-.1:-.18*max(0,b)}},e=pe(f),g=pe(f+PI);return {dir:1,corr:1,y:9*abs(k)+2,aga:.22,est:.03*cos(f*2),incl:.15*d,cz:-.04*d+.02*s,vira:.72*d,cima:.05,plx:d*e.x,ply:e.y,pla:d*e.a,pls:d,prx:d*g.x,pry:g.y,pra:d*g.a,prs:d,
  mlx:d*(4+56*-k),mly:98+32*max(0,-k)-4*max(0,k),mlr:d*(1.1-.9*(k<0?-k:-k*.7)),mrx:d*(4+56*k),mry:98+32*max(0,k)-4*max(0,-k),mrr:d*(1.1-.9*(k>0?k:k*.7)),l1:0,l2:0,l3:0,lp:.05,r1:0,r2:0,r3:0,rp:.05,lc:.85*d,rc:-.85*d,frE:d<0?1:0,frD:d>0?1:0,sa:-.2,sh:-1,ba:22,bw:21,bc:7,by:-54,ox:.3*d,bai:.25}},
 campeao(t){if(t<.62)return {cima:.9,oy:.95,aga:.1,sh:8,bw:10,ba:18,bc:0,by:-54,pup:1.12,mlx:-74,mly:92,mlr:-.9,mrx:74,mry:92,mrr:.9,l1:1,l2:1,l3:1,r1:1,r2:1,r3:1,ls:.8,rs:.8};if(t<.8)return {aga:.9,est:-.12,pal:.8,ba:4,bw:18,mlx:-80,mly:70,mrx:80,mry:70};
  const r=sin(t*2.2),q=cic(t-.8,6.5),a={...QUADRIL,mly:82+r,mrx:47,mry:82+r,mrr:-1.15,r1:.05,r2:.05,r3:.05,rp:.1,rc:1.5,aga:-.06+.03*r,est:.035,incl:.025*sin(t*1.1),cz:-.04*sin(t*1.1),cima:.28,ri:1,bw:25,ba:28,bc:7,by:-56,sh:4};
  if(q>2.6&&q<5.2)Object.assign(a,{mrx:80,mry:152+3*sin(q*6),mrr:1.18,r1:0,r2:0,r3:0,rp:1.15,rc:1.1,ri:0,wk:q>3.1&&q<4.5?1:0,cz:-.08,cima:.05,thumb:1});return a}};
const RN=12,RB0=[[0,-12],[40,-2],[76,-4],[104,-24],[112,-54],[104,-82],[114,-106]],raboP=[];const suaveC=(P0,n)=>{const o=[];for(let i=0;i<n;i++){const t=i/(n-1)*(P0.length-1),k=min(P0.length-2,t|0),u=t-k,g=j=>P0[cl(j,0,P0.length-1)],a=g(k-1),b=g(k),d=g(k+1),e=g(k+2);o.push([0,1].map(m=>.5*(2*b[m]+(d[m]-a[m])*u+(2*a[m]-5*b[m]+4*d[m]-e[m])*u*u+(3*b[m]-a[m]-3*d[m]+e[m])*u*u*u)))}return o};
const RB=suaveC(RB0,RN),RD=RB.slice(1).reduce((s,p,i)=>s+hypot(p[0]-RB[i][0],p[1]-RB[i][1]),0)/(RN-1);RB.forEach(p=>raboP.push({x:-p[0],y:p[1]-54,ox:-p[0],oy:p[1]-54}));
const H=()=>54-P.aga*20;
const naTela=(x,y)=>{const a=cos(P.incl),b=sin(P.incl);let X=x*a-y*b,Y=x*b+y*a;if(giroD){const g=cos(giroD),s=sin(giroD),u=Y+62;Y=X*s+u*g-62;X=X*g-u*s}return [P.x+P.lx+X,-(H()+P.y)+Y]}; // na cambalhota, gira em volta do mesmo ponto que o corpo (desenha): senão o fio se solta e parece uma perna esticada
const FIO=()=>giroD?.2:.055; // quanto o fio segue o corpo a cada passo
function passo(dt){tt+=dt;th+=dt;const a=A=HUM[nome](th);alvo={...base,...a};giroD=a.giro||0;frE=a.frE||0;frD=a.frD||0;
 pisca-=dt;if(pisca<0){pn=.19;pisca=Math.random()<.2?.3:1.6+Math.random()*3.2}pn=max(0,pn-dt);vag-=dt;if(vag<0){vag=.8+Math.random()*2;vagX=Math.random()<.45?0:(Math.random()-.5)*.9;vagY=(Math.random()-.5)*.4}
 if(nome==='calmo'){alvo.ox+=vagX*.5+olhX;alvo.oy+=vagY*.5+olhY;alvo.vira+=olhX*.45;alvo.cima+=olhY*.4;alvo.cz+=olhX*.05}else if(nome==='pensa'&&foco&&(foco>1||cic(th,6)>1.8)){alvo.ox=olhX;alvo.oy=olhY;alvo.vira=olhX*.42;alvo.cima=olhY*.32;alvo.cz=olhX*.07}
  else if(nome!=='errou'&&nome!=='corre'){alvo.ox+=olhX*.35;alvo.oy+=olhY*.3}
 if(nome==='corre'){xC+=dirC*240*dt;const lim=larg+98;if(xC*dirC>lim){dirC*=-1;for(const k of ['vira','incl','cz'])P[k]*=-1;P.pls=P.prs=dirC;P.plx*=-1;P.prx*=-1;P.mlx*=-1;P.mrx*=-1;P.lc=alvo.lc*-1;P.rc=alvo.rc*-1}P.x=xC;const n=Math.floor(th*10.2/PI);if(n!==pisou){pisou=n;ev.push({t:'pisa',x:xC-dirC*20,d:dirC})}}
 else if(abs(P.x)>larg+90){P.x=(P.x>0?1:-1)*(larg+90)}
 if(toque>0){toque-=dt;const k=toque/.7;alvo.est=-.17*sin(k*21)*k;alvo.ri=1;alvo.bw=26;alvo.ba=34;alvo.by=-58;alvo.sh=7}
 for(const k in base){if(k==='x'&&nome==='corre')continue;const d=(alvo[k]??0)-P[k];if(a.dir&&/^(y|p[lr][xya])$/.test(k)||a.corr&&/^m[lr][xyr]$/.test(k)){vel[k]=d*18;/* nunca dividir por dt: num quadro muito curto a perna dispara */P[k]+=d*(1-exp(-dt*(k[0]==='m'?26:40)))}else{const [K,D]=mk[k];vel[k]+=(d*K-vel[k]*D)*dt;P[k]+=vel[k]*dt}}
 const n=nome==='feliz'?Math.floor((th-.24)/1.06):-1,m=nome==='feliz'?Math.floor((th-.78)/1.06):-1;if(n>=0&&n!==passo.n)ev.push({t:'pulo',x:P.x,n});if(m>=0&&m!==passo.m)ev.push({t:'cai',x:P.x});passo.n=n;passo.m=m;
 if(nome==='errou'){luz=th<.16?1:th<.3?.12:th<.46?.9:th<.62?.1:th<.76?.65:lerp(luz,0,.22);if(th<.5&&Math.random()<dt*46)ev.push({t:'faisca'});if(th>.55&&th<7&&cic(th,.42)<dt)ev.push({t:'fumaca'})}else luz=lerp(luz,1,1-exp(-dt*9));
 mv.forEach((v,i)=>{mv[i]=lerp(v,cos(P[i?'mrr':'mlr'])<-.45?-1:1,1-exp(-dt*26))});corrA=lerp(corrA,nome==='corre'?1:0,1-exp(-dt*10));cv.forEach((v,i)=>{const fr=i?frD:frE,al=nome==='corre'||fr?1:cl((H()+46-P[i?'mry':'mly']*.86+5)/30,-1,1);cv[i]=lerp(v,al,1-exp(-dt*14))}); // cotovelo sempre para fora

 // cabeça mole: fica para trás e volta
 const ax=-(vel.x+vel.lx*.3+(nome==='corre'?dirC*60:0))*.0004-vel.incl*.055;lagV+=((ax-lagX)*190-lagV*9)*dt;lagX+=lagV*dt;
 if(nome==='campeao'){const t=th;coroa=t<.62?250*(1-(t/.62)**2):20*abs(sin((t-.62)*11))*exp(-(t-.62)*5);if(t>=.62&&!passo.c){passo.c=1;ev.push({t:'coroa'})}}else{coroa=null;passo.c=0}
 // rabo
 const sol=nome==='errou'&&th>.45;moleza=lerp(moleza,sol?0:1,1-exp(-dt*(sol?6:4)));const bal=nome==='feliz'||nome==='campeao'?16:nome==='calmo'?7:4,vb=nome==='feliz'?11:2.6;raboP.forEach((n,i)=>{const k=(i/(RN-1))**1.5,m=nome==='corre'?-dirC:-1,q=naTela(RB[i][0]*m+sin(tt*vb-i*.4)*bal*k,RB[i][1]+cos(tt*vb*.8-i*.4)*bal*.5*k);if(!i){n.x=n.ox=q[0];n.y=n.oy=q[1];return}const vx=(n.x-n.ox)*.965,vy=(n.y-n.oy)*.965;n.ox=n.x;n.oy=n.y;n.x+=vx+(q[0]*(.95+.05*moleza)-n.x)*(FIO()*moleza+.0012);n.y+=vy+(q[1]-n.y)*(FIO()*moleza)+820*dt*dt*(1-moleza*.75)});
 for(let s=0;s<6;s++)for(let i=1;i<RN;i++){const a=raboP[i-1],b=raboP[i],dx=b.x-a.x,dy=b.y-a.y,d=hypot(dx,dy)||1e-3,f=(d-RD)/d;if(i===1){b.x-=dx*f;b.y-=dy*f}else{a.x+=dx*f*.5;a.y+=dy*f*.5;b.x-=dx*f*.5;b.y-=dy*f*.5}if(b.y>-8)b.y=-8}
}
const BULBO=PT(p=>{p.moveTo(-41,4);p.bezierCurveTo(-42,-16,-60,-24,-75,-47);p.arc(0,-100,92,PI-.614,.614);p.bezierCurveTo(60,-24,42,-16,41,4);p.quadraticCurveTo(0,13,-41,4);p.closePath()});
const F=(x,y)=>{const R=95,a=asin(cl(x/R,-.97,.97)),b=a+P.vira*.6;return {x:R*sin(b),y:y-P.cima*14,k:max(.2,cos(b)/cos(a)),b}};
const K_={g:'#FFD02B',gs:'#FFB70A',gl:'#FFF0AE',mb:'#FFA400',mbs:'#F08700',ris:'#DB7600',sob:'#C96F00',boch:'#FF9A3C',tn:'#FF4B62',tns:'#DB2A48',hal:'255,208,43'};
const C={g:()=>cor(K_.g,'#BFB4CC'),gs:()=>cor(K_.gs,'#A296B4'),gl:()=>cor(K_.gl,'#DDD5E6'),mb:()=>cor(K_.mb,'#9186A5'),mbs:()=>cor(K_.mbs,'#7C7092'),ris:()=>cor(K_.ris,'#6A5E80'),esc:'#4A1230'};
const cobre=(p,s)=>{c.fillStyle=s;c.fill(p)};
function cabo(pts,w,s){c.lineCap=c.lineJoin='round';traco(fio(pts),w,s)}
function mao(x,y,r,f,pol,sep,l,s){c.save();c.translate(x,y);c.rotate(r);const vir=mv[l>0?1:0];c.scale(l*(abs(vir)<.3?.3*(vir<0?-1:1):vir),1);const p=new Path2D(),d=[];
 [-1,0,1].forEach((k,i)=>{const e=f[i],a=k*sep*.4*e,bx=k*9,by=-17+abs(k)*2,n=1+(16-abs(k)*1.5)*e;capsula(p,bx,by,bx+sin(a)*n,by-cos(a)*n,6.6);d.push([bx,by,e])});p.moveTo(16,-10);p.ellipse(0,-10,16,15,0,0,7);const at=-lerp(.3,1.15,pol),nt=lerp(2,14,pol);capsula(p,-10,-7,-10+sin(at)*nt,-7-cos(at)*nt,6.6);cobre(p,s);
 d.forEach(([bx,by,e],i)=>{if(i<2&&e<.6)traco(PT(o=>{o.moveTo(bx+4.5,by-1);o.lineTo(bx+4.5,by+6)}),2.6,C.ris())});c.restore()}
const T1=PT(p=>{p.moveTo(-15,-6);p.lineTo(-15,-20);p.quadraticCurveTo(-15,-30,-5,-30);p.lineTo(4,-30);p.quadraticCurveTo(11,-30,13,-23);p.quadraticCurveTo(15,-18,23,-17);p.quadraticCurveTo(35,-15,35,-6);p.closePath()}),T3=PT(p=>p.roundRect(-18,-10,56,10,5)),T2=PT(p=>{p.moveTo(-20,-13.5);p.lineTo(40,-13.5);p.lineTo(40,0);p.lineTo(-20,0);p.closePath()});
function tenis(x,y,g,s){c.save();c.translate(x,y);c.rotate(g);c.scale(abs(s)<.3?.3*(s<0?-1:1):s,1);c.lineCap='round';cobre(T1,cor(K_.tn,'#D95570'));dentro(T1,()=>cobre(T2,cor(K_.tns,'#B33C58')));cobre(T3,'#FFFFFF');for(const [a,b] of [[6,-25],[10.5,-19.5]])traco(PT(p=>{p.moveTo(a,b);p.lineTo(a+8,b-1)}),3.6,'#fff');c.restore()}
function olho(l){const o=F(30.5*l,-99);if(abs(o.b)>1.33)return;const rx=25.5*o.k,ry=31;c.save();c.translate(o.x,o.y);const pis=pn>0?sin((1-pn/.19)*PI):0,f=cl(max(P.pal,pis,l>0?P.wk:0),0,1.06),ri=cl(max(P.ri,l>0?P.wk:0)),fecha=ri>.9||f>.95;
 const el=d=>PT(p=>p.ellipse(0,0,rx+d,ry+d,0,0,7));let e1=lerp(-14,4,f),c1=lerp(-2*ry-14,ry*.8,f),e2=lerp(18,12,cl(P.bai)),c2=lerp(2*ry+16,ry*.6,cl(P.bai));if(ri>0){e1=lerp(e1,11,ri);c1=lerp(c1,-31,ri);e2=lerp(e2,11,ri);c2=lerp(c2,-31,ri)}
 if(!fecha){cobre(el(0),'#FFFFFF');dentro(el(0),()=>{const ix=P.ox*rx*.42-l*2.5*o.k,iy=-P.oy*ry*.4+2;c.fillStyle=C.esc;c.beginPath();c.ellipse(ix,iy,15*P.pup*o.k,18.5*P.pup,0,0,7);c.fill();c.fillStyle='#fff';c.beginPath();c.ellipse(ix+4.8*o.k,iy-7*P.pup,5*o.k,5.6,0,0,7);c.fill()
   c.rotate(l*P.sa*.9);const T=(e,k,y)=>PT(p=>{p.moveTo(-50,e-3);p.lineTo(-rx-3,e);p.quadraticCurveTo(0,k,rx+3,e);p.lineTo(50,e-3);p.lineTo(50,y);p.lineTo(-50,y);p.closePath()});cobre(T(e1,c1,-80),C.gs());cobre(T(e2,c2,80),C.g())})}
 else{if(ri<=.9){dentro(el(0),()=>cobre(el(0),C.gs()))}c.lineCap='round';traco(PT(p=>{p.moveTo(-rx*.8,ri>.9?8:7);p.quadraticCurveTo(0,ri>.9?-20:21,rx*.8,ri>.9?8:7)}),8,C.esc)}c.restore()}
function sobrancelha(l){const o=F(33*l,-141-P.sh-l*P.sd);if(abs(o.b)>1.25)return;c.lineCap='round';const h=12.5*o.k,k=-P.sa*l*20;traco(PT(p=>{p.moveTo(o.x-h,o.y+2.5+k);p.quadraticCurveTo(o.x,o.y-6,o.x+h,o.y+2.5-k)}),8,cor(K_.sob,'#5F5276'))}
function boca(){const a=max(0,P.ba),n=25,top=[],fun=[],m=(u,k)=>{const q=F(P.bx+u*P.bw,P.by-P.bc*(u*u-.42)-P.bz*u+k);return [q.x,q.y]};for(let i=0;i<n;i++){const u=i/(n-1)*2-1,e=sqrt(max(0,1-u*u));top.push(m(u,0));fun.push(m(u,a*(.5*e+.5*e*e)))}c.lineCap=c.lineJoin='round';const s=L>.5?'#7C1236':'#43223F';
 if(a<3)traco(fio(top),7.5,s);else{const p=fio([...top,...[...fun].reverse()]);p.closePath();traco(p,8,s);cobre(p,s);dentro(p,()=>{const f=fun[n>>1];c.fillStyle='#FF7186';c.beginPath();c.ellipse(f[0],f[1]+a*.2,P.bw*.66,a*.62,0,0,7);c.fill()})}}
const mancha=(k,f)=>cobre(PT(f),k),VX=k=>P.vira*k;
function interroga(){const an=nome==='feliz'||nome==='torce',w=an?sin(tt*11)*.16:sin(tt*1.7)*.05;c.save();c.translate(P.vira*24,-164-P.cima*4);c.rotate(w);c.scale(1-abs(P.vira)*.15,1);c.lineCap=c.lineJoin='round';const k=cor('#D4203F','#75698B');traco(PT(p=>{p.moveTo(-10,-9);p.bezierCurveTo(-9,-23,13,-22,12,-8);p.bezierCurveTo(11,1,0,1,0,9)}),8,k);mancha(k,p=>p.arc(0,20.5,4.9,0,7));c.restore()}
// gorro do estilo Natal: caído para o lado, para não tapar o "?"; o pompom balança com a cabeça
function gorro(){const w=lagX*1.6+sin(tt*2.3)*.07;c.save();c.translate(VX(10)+53,-164);c.rotate(.62);c.scale(.9,.9);c.lineCap=c.lineJoin='round';
 const px=62+30*w,py=-20+10*w,p=PT(o=>{o.moveTo(-43,4);o.bezierCurveTo(-42,-44,-14,-72,20,-66);o.bezierCurveTo(50,-60,66,-44,px+6,py-4);o.lineTo(px-8,py);o.bezierCurveTo(50,-26,44,-22,43,4);o.closePath()});cobre(p,'#F0353F');
 dentro(p,()=>mancha('#C91F3A',o=>{o.moveTo(8,10);o.bezierCurveTo(6,-22,22,-46,44,-44);o.lineTo(100,-44);o.lineTo(100,20);o.closePath()}));
 mancha('#FFFFFF',o=>o.arc(px,py+4,14,0,7));mancha('#DDD3F0',o=>{o.arc(px,py+4,14,-.5,PI*.75);o.quadraticCurveTo(px+7,py+8,px+12.3,py-2.7)});
 traco(PT(o=>{o.moveTo(-42,3);o.quadraticCurveTo(0,-9,42,5)}),24,'#FFFFFF');traco(PT(o=>{o.moveTo(-36,11);o.quadraticCurveTo(0,1,43,13)}),7,'#DDD3F0');c.restore()}
function cabeca(){cobre(BULBO,C.g());dentro(BULBO,()=>{const p=new Path2D();p.rect(-150,-250,300,320);p.addPath(BULBO,new DOMMatrix([1,0,0,1,-17,-9]));c.fillStyle=C.gs();c.fill(p,'evenodd');});
 c.lineCap='round';traco(PT(p=>p.arc(0,-100,72,PI*1.13,PI*1.33)),13,C.gl());traco(PT(p=>p.arc(0,-100,72,PI*1.02,PI*1.022)),13,C.gl());
 interroga();
 for(const l of [-1,1]){const q=F(61*l,-61);if(abs(q.b)>1.3)continue;c.fillStyle=cor(K_.boch,'#A896B0');c.beginPath();c.ellipse(q.x,q.y-P.ri*4,11.5*q.k,8.5,0,0,7);c.fill()}
 boca();olho(-1);olho(1);sobrancelha(-1);sobrancelha(1);if(op.gorro)gorro();
 if(nome==='errou'&&th>1.6){const q=F(-30.5,-99),u=cic(th-1.6,3.2)/1.7;if(u<1){c.save();c.translate(q.x-17,q.y+24+u*u*56);const s=cl(u*5)*cl((1-u)*5)*1.15;cobre(PT(p=>{p.moveTo(0,-12*s);p.bezierCurveTo(9*s,0,8*s,9*s,0,9*s);p.bezierCurveTo(-8*s,9*s,-9*s,0,0,-12*s)}),'#4CC4FF');c.fillStyle='#B8E9FF';c.beginPath();c.arc(-2.6*s,2.5*s,2.2*s,0,7);c.fill();c.restore()}}
 if(coroa!==null){c.save();c.translate(P.vira*8+4,-181-coroa);c.rotate(.08);coroaD();c.restore()}}
function coroaD(){c.lineJoin='round';const p=PT(o=>{o.moveTo(-34,4);o.lineTo(-42,-34);o.lineTo(-20,-17);o.lineTo(0,-46);o.lineTo(20,-17);o.lineTo(42,-34);o.lineTo(34,4);o.closePath()});const q=new Path2D();q.rect(0,-80,70,110);traco(p,9,'#FFCB3D');cobre(p,'#FFCB3D');c.save();c.clip(q);traco(p,9,'#FFAA0D');cobre(p,'#FFAA0D');c.restore();traco(PT(o=>{o.moveTo(-33,4);o.lineTo(33,4)}),11,'#E87800');for(const [x,y,k] of [[-42,-37,'#FF4B62'],[0,-50,'#3CC4F5'],[42,-37,'#FF4B62']]){c.fillStyle=k;c.beginPath();c.arc(x,y,7,0,7);c.fill()}for(const x of [-18,0,18]){c.fillStyle='#FFE58A';c.beginPath();c.arc(x,4,3.2,0,7);c.fill()}}
const BASE=PT(p=>{p.moveTo(-41,-50);p.lineTo(41,-50);p.quadraticCurveTo(48,-50,47,-42);p.lineTo(41,-17);p.quadraticCurveTo(36,2,18,2);p.lineTo(-18,2);p.quadraticCurveTo(-36,2,-41,-17);p.lineTo(-47,-42);p.quadraticCurveTo(-48,-50,-41,-50)});
function rosca(){cobre(BASE,cor('#EDE7F8','#CBC2D8'));dentro(BASE,()=>{c.fillStyle=cor('#D3C8EA','#B0A5C2');c.beginPath();c.moveTo(24+P.vira*8,-60);c.lineTo(60,-60);c.lineTo(60,10);c.lineTo(14+P.vira*8,10);c.fill();c.lineCap='butt';for(const y of [-33,-18])traco(PT(p=>{p.moveTo(-60,y+4);p.lineTo(60,y-4)}),6.5,cor('#A896CE','#8C7FA6'));c.fillStyle=cor('#6E5798','#5C4F78');c.beginPath();c.moveTo(-60,-8);c.lineTo(60,-13);c.lineTo(60,10);c.lineTo(-60,10);c.fill()})}
function tomada(x,y,g){c.save();c.translate(x,y);c.rotate(g);c.lineCap='round';for(const s of [-1,1])traco(PT(o=>{o.moveTo(s*6.5,-22);o.lineTo(s*6.5,-33)}),5.5,'#B9ABD9');const p=PT(o=>{o.moveTo(-6,6);o.quadraticCurveTo(-15,2,-15,-8);o.lineTo(-15,-18);o.quadraticCurveTo(-15,-24,-9,-24);o.lineTo(9,-24);o.quadraticCurveTo(15,-24,15,-18);o.lineTo(15,-8);o.quadraticCurveTo(15,2,6,6);o.closePath()});cobre(p,'#FFFFFF');dentro(p,()=>{c.fillStyle='#DDD3F0';c.fillRect(4,-30,20,40)});c.restore()}
function membro(a,b,cot,comp){const d=hypot(b[0]-a[0],b[1]-a[1])||1;comp=max(comp,d*1.12);const h=sqrt(max(0,comp*comp-d*d))*.62*cot,nx=(b[1]-a[1])/d,ny=-(b[0]-a[0])/d,e=abs(h)*.42;return curva(a,[lerp(a[0],b[0],.28)+nx*h+ny*e,lerp(a[1],b[1],.28)+ny*h-nx*e],[lerp(a[0],b[0],.74)+nx*h-ny*e,lerp(a[1],b[1],.74)+ny*h+nx*e],b,26)}
function desenha(ctx){c=ctx;L=cl(luz);c.save();c.lineCap=c.lineJoin='round';const g=giroD,cx=P.x+P.lx,cy=-(H()+P.y)-62;if(g){c.translate(cx,cy);c.rotate(g);c.translate(-cx,-cy)}
 const G=(x,y)=>{const r=P.incl;return [cx+x*cos(r)-y*sin(r),-(H()+P.y)+x*sin(r)+y*cos(r)]},hy=k=>P[k]*.86-5;
 if(L>.02&&!op.busto){const q=G(0,-146);for(const [r,a] of [[126,.1],[109,.15]]){c.fillStyle=`rgba(${K_.hal},${a*L})`;c.beginPath();c.arc(q[0],q[1],r+3*sin(tt*2.4),0,7);c.fill()}}
 if(!op.busto){c.save();if(g){c.translate(cx,cy);c.rotate(-g);c.translate(-cx,-cy)}let rp=raboP.map(n=>[n.x,n.y]);for(let k=0;k<3;k++)rp=rp.map((q,i)=>i&&i<RN-1?[0,1].map(j=>(rp[i-1][j]+2*q[j]+rp[i+1][j])/4):q);rp=suaveC(rp,40);cabo(rp,9,cor('#C9BCE6','#9D91B4'));const f=rp[39],an=rp[35];tomada(f[0],f[1],atan2(f[1]-an[1],f[0]-an[0])+PI/2);c.restore()}
 const bu=op.busto,cr=nome==='corre',pes=[-1,1].map((l,i)=>{const k=i?'pr':'pl',x=(cr?cx:P.x+P.lx*.3)+P[k+'x'],y=-max(0,P[k+'y']),a=P[k+'a'];return {l,x,y,a,s:P[k+'s'],t:[x+sin(a)*26,y-cos(a)*26]}});
 if(!bu)for(const i of cr&&P.pls>0?[0,1]:[1,0]){const p=pes[i],tr=cr&&i===(P.pls>0?0:1);cabo(membro(G(p.l*(cr?6:17),-6),p.t,(cr?-dirC:p.l)*(cr?-1:1)*.75,36),15,tr?C.mbs():C.mb());tenis(p.x,p.y,p.a,p.s)}
 const br=[-1,1].map((l,i)=>{const k=i?'mr':'ml',o=G(lerp(l*40-P.vira*4*l,(i===(P.pls>0?1:0)?-4:8)*P.pls,corrA),-32),m=[cx+P[k+'x'],-(hy(k+'y')+P.y)],r=P[k+'r'];return {l,m,r,frente:i?frD:frE,pts:membro(o,[m[0]-sin(r)*-2,m[1]+cos(r)*-2],(i?P.rc:P.lc)*l*cv[i],70)}});
 const tr=bu?[]:br.filter(b=>!b.frente),fr=bu?[]:br.filter(b=>b.frente),cT=cr?C.mbs():C.mb();tr.forEach(b=>cabo(b.pts,14,cT));if(cr)tr.forEach(b=>maoL(b,cT));
 c.save();c.translate(...G(0,0));c.rotate(P.incl);const ey=1+P.est-P.aga*.05,ex=1/sqrt(ey);c.scale(ex,ey);rosca();c.save();c.translate(0,-48);c.transform(1,0,lagX*1.2,1,0,0);c.rotate(P.cz);c.scale(1/ex*lerp(1,ex,1.35),1+P.est*.45);cabeca();c.restore();c.restore();
 fr.forEach((b,i)=>{const s=fr.length>1&&!i?C.mbs():C.mb();cabo(b.pts,14,s);if(fr.length>1)maoL(b,s)});if(!bu)br.forEach(b=>{if(b.frente?fr.length<2:!cr)maoL(b,C.mb())});
 if(nome==='calmo'){const q=cic(th,11);if(q>1&&q<1.9){const u=(q-1)/.9,b=br[1];c.fillStyle='#FFFFFF';c.fill(estrela(b.m[0]+sin(b.r)*50+4,b.m[1]-cos(b.r)*50,16*sin(PI*u),6*sin(PI*u),u*1.5))}}
 c.restore()}
const maoL=(b,s)=>{const i=b.l>0;mao(b.m[0],b.m[1],b.r,i?[P.r1,P.r2,P.r3]:[P.l1,P.l2,P.l3],i?P.rp:P.lp,i?P.rs:P.ls,b.l,s)};
const estrela=(x,y,R,r=R*.45,g=0)=>PT(p=>{for(let i=0;i<10;i++){const a=-PI/2+g+i*PI/5,q=i%2?r:R;p[i?'lineTo':'moveTo'](x+q*cos(a),y+q*sin(a))}p.closePath()});
return {P,desenha,anda(dt){dt=min(dt,.05);while(dt>1e-5){const h=min(dt,1/120);passo(h);dt-=h}return ev.splice(0)},humor(n){if(!HUM[n])return;if(n==='corre'&&nome!=='corre'){xC=P.x;dirC=1}else if(nome==='corre'&&n!=='corre'){vel.x=dirC*180}nome=n;th=0;pisou=0;passo.n=passo.m=-1},olha(x,y,f){olhX=x;olhY=y;foco=f},cutuca(){toque=.7},set largura(v){larg=v},get nome(){return nome},get t(){return th},get luz(){return luz},topo:()=>[P.x+P.lx+sin(P.incl+P.cz)*236,-(H()+P.y)-236*(1+P.est)]};
}

(()=>{
const REDUZ=(()=>{try{return matchMedia('(prefers-reduced-motion: reduce)').matches}catch(e){return false}})(),html=document.documentElement;
const VIVO={pensa:'pensa',pressa:'medo',feliz:'feliz',erra:'errou'},POSE={festa:'feliz',certo:'torce',errado:'errou'};
const op=busto=>({busto,get gorro(){return html.dataset.estilo==='natal'}});
// área desenhada: [x, y, largura, altura] nas medidas da caixa (.mscot e .mscv têm 300x400, com o chão em 332; o rosto do círculo tem 200x200)
const CORPO=[-60,-150,420,500],ROSTO=[10,-50,280,308];
const cara=c=>{const t=c.dataset.p,m=c.parentElement;return t==='vivo'?VIVO[m.dataset.h]||'pensa':/^(inicio|rosto)$/.test(t)?(m.classList.contains('feliz')?'feliz':'calmo'):POSE[t]||'calmo'};
let donos=[],antes=0,vez=0,gasto=0,lento=false;
function nasce(c,busto,t){ // a tela foi redesenhada: o Pisca que acabou de sair continua no lugar novo, sem recomeçar
  const i=donos.findIndex(e=>e.busto===busto&&!e.c.isConnected&&t-e.visto<700);
  const e=i>=0?donos.splice(i,1)[0]:{p:criaPisca(op(busto)),busto,solto:[],h:''};
  if(!e.h){e.h=cara(c);e.mudou=t;e.p.humor(e.h);const pula=REDUZ?0:busto&&!document.body.classList.contains('mscentra')?2.4:.5;for(let s=0;s<pula;s+=.05)e.p.anda(.05);if(!busto||!pula)e.p.humor(e.h)} // o rosto só apaga (ou comemora) na hora do resultado
  e.c=c;e.x=null;c.__p=e;donos.push(e);return e;
}
function olhar(c,e,t){ // --ox e --oy do CSS (ou postos pelo jogo) dizem para onde: 3% é o canto do olho
  if(t<(e.olhou||0))return;e.olhou=t+140;const m=c.parentElement,s=getComputedStyle(m),x=parseFloat(s.getPropertyValue('--ox')),y=parseFloat(s.getPropertyValue('--oy')),l=v=>Math.max(-1,Math.min(1,v/2.4));
  if(isNaN(x)&&isNaN(y))e.p.olha(0,0,0);else e.p.olha(l(x||0),-l(y||0),m.dataset.o?2:1);
}
function solta(e,v){
  const [x,y]=e.p.topo(),r=(a,b)=>a+Math.random()*(b-a);
  if(v.t==='faisca')e.solto.push({x:x+r(-80,80),y:y+r(0,150),vx:r(-280,280),vy:r(-300,60),v:0,m:r(.2,.45)});
  else if(v.t==='fumaca')e.solto.push({s:1,x:x+r(-8,8),y:y+6,vx:r(-4,16),vy:-r(46,66),v:0,m:1.8,k:r(.85,1.25)});
}
function pinta(c,e){
  const [x0,y0,w,h]=e.busto?ROSTO:CORPO,z=c.currentCSSZoom||parseFloat(getComputedStyle(html).getPropertyValue('--z'))||1,k=Math.min(3,c.offsetWidth*z*Math.min(lento?2:3,devicePixelRatio||1)/w);if(!k)return;
  const W=Math.round(w*k),A=Math.round(h*k);if(c.width!==W||c.height!==A){c.width=W;c.height=A}
  const g=e.x||(e.x=c.getContext('2d'));g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,W,A);g.setTransform(k,0,0,k,-x0*k,-y0*k);
  if(e.busto){g.beginPath();g.rect(-50,-80,400,238);g.arc(150,158,100,0,Math.PI);g.clip('nonzero');g.translate(150,323);g.scale(.957,.957)} // embaixo o círculo corta; em cima a cabeça pode sair
  else{const u=1-Math.min(110,e.p.P.y)/220;g.translate(150,332);g.fillStyle='rgba(0,0,0,.24)';g.beginPath();g.ellipse(e.p.P.x,3,64*u,8*u,0,0,7);g.fill()}
  e.p.desenha(g);
  for(const q of e.solto){const u=q.v/q.m;if(q.s){g.fillStyle=`rgba(207,195,224,${.75*(1-u)})`;g.beginPath();g.arc(q.x,q.y,(7+15*u)*q.k,0,7);g.fill()}
    else{g.strokeStyle='#FFE58A';g.lineWidth=5*(1-u)+1;g.lineCap='round';g.beginPath();g.moveTo(q.x,q.y);g.lineTo(q.x-q.vx*.04,q.y-q.vy*.04);g.stroke()}}
}
function quadro(t){
  requestAnimationFrame(quadro);
  if(gasto>5)lento=true; // e o desenho com menos pontos
  if(gasto>7&&++vez&1)return; // aparelho lento: metade dos quadros
  const dt=Math.min(.05,(t-antes)/1000||0),ini=performance.now(),parado=html.classList.contains('parado');antes=t;let n=0;
  for(const c of document.getElementsByClassName('pk')){
    const novo=!c.__p,e=c.__p||nasce(c,/^(certo|errado|rosto)$/.test(c.dataset.p),t),h=cara(c);e.visto=t;
    const mudou=h!==e.h;if(mudou){e.h=h;e.mudou=t;e.p.humor(h);if(h!=='errou')e.solto=[]}
    if(REDUZ){if(novo||mudou){e.p.humor(h==='feliz'?'torce':h);for(let s=0;s<2.6;s+=.05)e.p.anda(.05)}if(novo||mudou||c.offsetWidth!==e.larg){e.larg=c.offsetWidth;pinta(c,e)}continue}
    if(parado&&!novo&&c.width>1&&t-e.mudou>3500)continue; // janela sem foco: termina o que começou e para
    const r=c.getBoundingClientRect();if(r.bottom<0||r.top>innerHeight||!r.width&&!c.offsetWidth)continue;
    olhar(c,e,t);for(const v of e.p.anda(dt))solta(e,v);
    e.solto=e.solto.filter(q=>(q.v+=dt)<q.m);for(const q of e.solto){q.x+=q.vx*dt;q.y+=q.vy*dt;if(!q.s)q.vy+=700*dt}
    pinta(c,e);n++;
  }
  if(donos.length)donos=donos.filter(e=>e.c.isConnected||t-e.visto<700);
  if(n)gasto=gasto*.95+(performance.now()-ini)*.05;
}
requestAnimationFrame(quadro);
})();
