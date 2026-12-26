// Música de fundo do Arrisca Aí: nove músicas nossas, escritas em notas aqui embaixo e tocadas por instrumentos de síntese. Nenhum arquivo de áudio.
// Cada uma é montada uma vez, fora da linha principal (OfflineAudioContext, de dois em dois compassos), e depois só repete: não gasta processador enquanto toca.
// O mesmo arquivo vai dentro do app, no modo solo (arrisca-ai-app/solo/musica.js). Mudou aqui, copie para lá.
var MUSICA=(()=>{
  const LISTA=[['samba','Roda de samba','Cavaquinho, pandeiro e surdo'],['tarde','Fim de tarde','Violão e vibrafone, bem calma'],['palco','Auditório','Baixo andando e marimba'],['noite','Noite calma','Caixinha de música'],['fliper','Fliperama','Joguinho antigo'],
    ['sapeca','Sapeca','Xilofone, assobio e tuba'],['lofi','Quarto da bagunça','Batida lenta e piano elétrico'],['baiao','Baião','Sanfona, triângulo e zabumba'],['suspense','Pergunta final','Suspense de programa de prêmio']];
  const PADRAO=LISTA[0][0],SR=24000,CAUDA=3.2,TRECHO=2,hz=m=>440*2**((m-69)/12);
  // ---------- instrumentos. comum: o que serve para todos os trechos da música (eco, chiado e cordas do violão)
  function comum(c){
    const n=c.sampleRate*1.9|0,ir=c.createBuffer(2,n,c.sampleRate);
    for(let k=0;k<2;k++){const d=ir.getChannelData(k);let p=0;for(let i=0;i<n;i++){p=p*.55+(Math.random()*2-1)*.45;d[i]=p*(1-i/n)**3}}
    const rb=c.createBuffer(1,c.sampleRate,c.sampleRate),rd=rb.getChannelData(0);for(let i=0;i<rd.length;i++)rd[i]=Math.random()*2-1;
    return {ir,rb,cordas:{}};
  }
  // fora: por onde o som sai; seca(): sem eco (efeitos leves)
  function pecas(c,{ir,rb,cordas},fora=c.destination,seca=()=>false){
    const seco=c.createGain(),eco=c.createConvolver(),ge=c.createGain();eco.buffer=ir;ge.gain.value=.55;seco.connect(fora);eco.connect(ge);ge.connect(fora);
    const sai=(g,lado,wet)=>{let s=g;if(lado&&c.createStereoPanner){s=c.createStereoPanner();s.pan.value=lado;g.connect(s)}s.connect(seco);if(wet&&!seca()){const w=c.createGain();w.gain.value=wet;s.connect(w);w.connect(eco)}};
    const env=(t,a,d,v)=>{const g=c.createGain();g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+a);g.gain.exponentialRampToValueAtTime(v*.001,t+a+d);return g};
    const tom=(f,t,d,v,o={})=>{const s=c.createOscillator(),g=env(t,o.a||.006,d,v);s.type=o.tipo||'sine';s.frequency.setValueAtTime(f,t);if(o.f2)s.frequency.exponentialRampToValueAtTime(o.f2,t+(o.fd||d));if(o.des)s.detune.value=o.des;
      let u=s;if(o.lp){u=c.createBiquadFilter();u.type='lowpass';u.frequency.value=o.lp;s.connect(u)}u.connect(g);sai(g,o.lado,o.wet);s.start(t);s.stop(t+(o.a||.006)+d+.05)};
    const ruido=(t,d,v,tipo,f,q=1,lado=0)=>{const s=c.createBufferSource(),b=c.createBiquadFilter(),g=env(t,.002,d,v);s.buffer=rb;b.type=tipo;b.frequency.value=f;b.Q.value=q;s.connect(b);b.connect(g);sai(g,lado,.05);s.start(t,Math.random()*.8);s.stop(t+d+.05)};
    return {tom,ruido,
      violao(f,t,v,lado){let b=cordas[f];if(!b){const L=c.sampleRate*1.5|0,N=Math.round(c.sampleRate/f-.5);b=cordas[f]=c.createBuffer(1,L,c.sampleRate);const y=b.getChannelData(0);let p=0;for(let i=0;i<=N;i++){p=p*.72+(Math.random()*2-1)*.28;y[i]=p*2}for(let i=N+1;i<L;i++)y[i]=.4975*(y[i-N]+y[i-N-1]);for(let i=0;i<L;i++)y[i]*=Math.min(1,(L-i)/(L*.3))}
        const s=c.createBufferSource(),l=c.createBiquadFilter(),g=c.createGain();s.buffer=b;s.playbackRate.value=f*(Math.round(c.sampleRate/f-.5)+.5)/c.sampleRate;l.type='lowpass';l.frequency.value=2300;g.gain.value=v;s.connect(l);l.connect(g);sai(g,lado,.16);s.start(t)},
      vibra(f,t,d,v,lado){tom(f,t,d,v,{lado,wet:.45,a:.008});tom(f*4,t,.18,v*.16,{lado});tom(f*2,t,d*.5,v*.12,{lado})},
      caixinha(f,t,v,lado){tom(f,t,1.1,v,{lado,wet:.5});tom(f*3.01,t,.35,v*.3,{lado,wet:.4});tom(f*5.4,t,.05,v*.25,{lado})},
      marimba(f,t,v,lado){tom(f,t,.34,v,{lado,wet:.2,a:.003});tom(f*3.95,t,.07,v*.35,{lado})},
      baixo(f,t,d,v){tom(f,t,d,v,{a:.012});tom(f*2,t,d*.6,v*.28,{tipo:'triangle',lp:700,a:.01})},
      almofada(fs,t,d,v){fs.forEach((f,i)=>[-6,6].forEach(des=>{const s=c.createOscillator(),l=c.createBiquadFilter(),g=c.createGain();s.type='triangle';s.frequency.value=f;s.detune.value=des;l.type='lowpass';l.frequency.value=1100;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+d*.3);g.gain.setValueAtTime(v,t+d*.7);g.gain.linearRampToValueAtTime(0,t+d*1.15);s.connect(l);l.connect(g);sai(g,(i%2?.35:-.35),.3);s.start(t);s.stop(t+d*1.15+.05)}))},
      pulso(f,t,d,v,lado,lp=2600){tom(f,t,d,v,{tipo:'square',lp,lado,wet:.12,a:.004})},
      bumbo(t,v){tom(118,t,.2,v,{f2:46,fd:.1,a:.002})},
      chocalho(t,v){ruido(t,.055,v,'highpass',6200,.7,.3)},
      estalo(t,v){ruido(t,.1,v,'bandpass',1900,1.6,-.15);ruido(t+.012,.06,v*.6,'bandpass',2600,1.4,.15)},
      pizz(f,t,v,lado){tom(f,t,.2,v,{tipo:'triangle',lp:1800,lado,wet:.22,a:.003});tom(f*2,t,.09,v*.3,{lado})},
      tuba(f,t,d,v){tom(f,t,d,v,{tipo:'sawtooth',lp:330,a:.018});tom(f,t,d,v*.7,{a:.018})},
      assobio(f,t,d,v){const s=c.createOscillator(),vb=c.createOscillator(),vg=c.createGain(),g=c.createGain();s.type='sine';s.frequency.setValueAtTime(f*.96,t);s.frequency.exponentialRampToValueAtTime(f,t+.05);vb.frequency.value=5.4;vg.gain.setValueAtTime(0,t);vg.gain.linearRampToValueAtTime(f*.011,t+Math.min(.35,d));vb.connect(vg);vg.connect(s.frequency);
        g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+.045);g.gain.setValueAtTime(v,t+Math.max(.05,d-.09));g.gain.linearRampToValueAtTime(0,t+d);s.connect(g);sai(g,.1,.4);s.start(t);vb.start(t);s.stop(t+d+.05);vb.stop(t+d+.05)},
      sanfona(f,t,d,v,lado){[-9,0,8].forEach((des,i)=>{const s=c.createOscillator(),l=c.createBiquadFilter(),g=c.createGain();s.type='sawtooth';s.frequency.value=f*(i===2?2:1);s.detune.value=des;l.type='lowpass';l.frequency.value=1900;const q=v*(i===2?.25:.6);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(q,t+.03);g.gain.setValueAtTime(q,t+Math.max(.04,d-.05));g.gain.linearRampToValueAtTime(0,t+d);s.connect(l);l.connect(g);sai(g,lado,.14);s.start(t);s.stop(t+d+.05)})},
      eletrico(f,t,d,v,lado){const s=c.createOscillator(),m=c.createOscillator(),mg=c.createGain(),g=env(t,.008,d,v);s.frequency.value=f;m.frequency.value=f;mg.gain.setValueAtTime(f*1.3,t);mg.gain.exponentialRampToValueAtTime(f*.05,t+d*.6);m.connect(mg);mg.connect(s.frequency);s.connect(g);sai(g,lado,.28);s.start(t);m.start(t);s.stop(t+d+.05);m.stop(t+d+.05)},
      triangulo(t,v,aberto){tom(4180,t,aberto?.34:.05,v,{lado:.35,a:.001,wet:aberto?.2:0});tom(6270,t,aberto?.26:.04,v*.6,{lado:.35,a:.001})},
      surdo(t,v,f=62){tom(f*1.5,t,.34,v,{f2:f,fd:.07,a:.003})},
      corda(f,t,d,v,lado){[-7,7].forEach(des=>tom(f,t,d,v*.5,{tipo:'sawtooth',lp:1300,des,lado,wet:.35,a:.03}))},
      clave(t,v){tom(1650,t,.045,v,{tipo:'triangle',lado:-.3,wet:.2,a:.001})}};
  }
  // ---------- as músicas. O tempo é em colcheias (8 por compasso); s(compasso, colcheia) dá os segundos
  const NOTAS={
    tarde:{bpm:104,comp:16,toca(p,s){
      const A={C:[[52,59,62,67],36,43],C6:[[52,57,62,67],36,43],Dm:[[53,60,64,69],38,45],G:[[53,59,64,69],43,38],Em:[[55,59,62,67],40,47],A:[[55,61,64,69],45,40],F:[[57,60,64,67],41,48],Fm:[[56,60,62,65],41,48]};
      const H=['C','C6','Dm','G','Em','A','Dm','G','F','Fm','Em','A','Dm','G','C','G'],BAT=[[0,3,6],[2,5]];
      H.forEach((k,b)=>{const [ac,r,q]=A[k];BAT[b%2].forEach(e=>ac.forEach((m,i)=>p.violao(hz(m),s(b,e)+i*.009,.085-.008*i,-.25+i*.12)));
        [[0,r,1.1],[3,r,.4],[4,q,1.1],[7,q,.4]].forEach(([e,m,d],i)=>p.baixo(hz(m),s(b,e),d,i%2?.11:.19));
        for(let e=0;e<8;e++)p.chocalho(s(b,e),e%2?.012:.022);BAT[b%2].forEach(e=>p.clave(s(b,e),.022))});
      [[0,0,76],[0,3,79],[0,6,83],[1,4,81],[1,6,79],[2,0,81],[2,3,77],[2,6,76],[3,4,74],[4,0,79],[4,3,83],[4,6,86],[5,0,85],[5,3,81],[5,6,79],[6,0,77],[6,3,81],[6,6,84],[7,0,83],[7,4,76],
       [8,0,81],[8,3,84],[8,6,88],[9,0,86],[9,3,84],[9,6,80],[10,0,79],[10,4,83],[11,0,81],[11,3,85],[11,6,88],[12,0,86],[12,3,84],[12,6,81],[13,0,83],[13,3,81],[13,6,77],[14,0,76],[14,6,79],[15,2,74]]
       .forEach(([b,e,m],i,L)=>{const pr=L[i+1],d=Math.min(2.4,Math.max(.7,(pr?s(pr[0],pr[1]):s(16,0))-s(b,e)+.5));p.vibra(hz(m),s(b,e),d,.1,.18)})}},
    palco:{bpm:122,comp:16,suingue:.62,toca(p,s){
      const V={F:[57,60,62,65],D:[54,60,64],Gm:[53,58,62],C:[52,58,62],Bb:[56,62,65],Bo:[56,59,62,65],FC:[57,60,65]};
      const H=['F','D','Gm','C','F','D','Gm','F','Bb','Bo','FC','D','Gm','C','F','C'];
      const B=[[41,45,48,50],[38,42,45,44],[43,46,50,49],[48,46,43,40],[41,45,48,45],[38,42,45,42],[43,46,48,40],[41,48,45,41],[46,50,53,46],[47,50,53,47],[48,45,41,48],[38,42,45,42],[43,46,50,46],[48,43,40,36],[41,45,48,50],[48,46,43,40]];
      H.forEach((k,b)=>{B[b].forEach((m,i)=>p.baixo(hz(m),s(b,i*2),.42,.17));[[0,.05],[3,.042]].forEach(([e,v])=>V[k].forEach((m,i)=>p.vibra(hz(m),s(b,e),.35,v,-.35+i*.1)));
        [2,6].forEach(e=>p.estalo(s(b,e),.1));for(let e=0;e<8;e++)if(e%2===0||e%4===3)p.chocalho(s(b,e),e%4===2?.024:.013);p.bumbo(s(b,0),.13);p.bumbo(s(b,4),.1)});
      [[0,0,72],[0,1,74],[0,3,77],[1,0,72],[1,3,69],[1,6,66],[2,0,70],[2,1,74],[2,3,77],[3,0,76],[3,3,72],[3,6,70],[4,0,72],[4,1,74],[4,3,77],[4,6,81],[5,2,81],[5,3,78],[5,6,74],[6,0,79],[6,3,77],[6,6,74],[7,0,72],[7,3,77],
       [8,0,74],[8,1,77],[8,3,80],[8,6,77],[9,0,80],[9,3,77],[9,6,74],[10,0,72],[10,2,77],[10,4,81],[11,0,84],[11,3,81],[11,6,78],[12,0,82],[12,1,81],[12,3,79],[12,6,74],[13,0,76],[13,1,79],[13,3,82],[13,6,79],[14,0,81],[14,3,77],[15,4,72],[15,5,74],[15,7,76]]
       .forEach(([b,e,m])=>{p.marimba(hz(m),s(b,e),.13,.22);p.marimba(hz(m-12),s(b,e),.05,.22)})}},
    noite:{bpm:76,comp:12,toca(p,s){
      const A={Am:[[57,60,64,71],33],F:[[53,57,60,67],41],C:[[52,55,59,62],36],G:[[50,55,59,64],43],Dm:[[53,57,60,64],38],Em:[[52,55,59,62],40]};
      ['Am','F','C','G','Am','F','C','G','Dm','Em','F','G'].forEach((k,b)=>{const [ac,r]=A[k];p.almofada(ac.map(hz),s(b,0),s(1,0),.018);p.baixo(hz(r),s(b,0),2.4,.13);p.baixo(hz(r+(k==='G'?-5:7)),s(b,5),1,.06);
        [0,1,2,3,2,1,3,2].forEach((i,e)=>p.caixinha(hz(ac[i]+24),s(b,e),e%4?.03:.042,e%2?.3:-.3))});
      [[0,0,76],[0,6,74],[1,0,72],[1,4,69],[2,0,71],[2,4,74],[2,6,76],[3,0,74],[4,0,76],[4,4,79],[4,6,81],[5,0,79],[5,4,76],[6,0,74],[6,4,71],[7,0,67],[7,4,71],[8,0,72],[8,4,77],[8,6,76],[9,0,74],[9,4,71],[10,0,69],[10,4,72],[10,6,76],[11,0,74]]
       .forEach(([b,e,m])=>p.vibra(hz(m),s(b,e),2.2,.075,.1))}},
    fliper:{bpm:128,comp:16,toca(p,s){
      const A={G:[67,71,74],D:[66,69,74],Em:[67,71,76],C:[67,72,76],Bm:[66,71,74]},R={G:43,D:38,Em:40,C:36,Bm:47};
      ['G','D','Em','C','G','D','C','D','C','D','Bm','Em','C','D','G','D'].forEach((k,b)=>{for(let x=0;x<16;x++)p.pulso(hz(A[k][[0,1,2,1][x%4]]),s(b,x/2),.09,x%4?.022:.03,x%2?.4:-.4,1900);
        for(let e=0;e<8;e++){p.tom(hz(R[k]+(e%2?12:0)),s(b,e),.17,.13,{tipo:'triangle'});if(e%2)p.chocalho(s(b,e),.02)}p.bumbo(s(b,0),.16);p.bumbo(s(b,4),.16);p.estalo(s(b,2),.05);p.estalo(s(b,6),.05)});
      [[0,0,79],[0,3,83],[0,6,86],[1,0,81],[1,3,78],[1,6,74],[2,0,76],[2,2,79],[2,4,83],[3,0,84],[3,3,83],[3,6,79],[4,0,79],[4,3,83],[4,6,86],[5,0,90],[5,3,88],[5,6,86],[6,0,84],[6,4,79],[7,0,81],[7,4,78],
       [8,0,79],[8,2,84],[8,4,88],[9,0,86],[9,3,81],[9,6,78],[10,0,78],[10,2,83],[10,4,86],[11,0,83],[11,4,79],[12,0,76],[12,2,79],[12,4,84],[13,0,81],[13,3,78],[13,6,74],[14,0,79],[14,4,83],[15,0,81],[15,4,78]]
       .forEach(([b,e,m])=>{p.pulso(hz(m),s(b,e),.3,.07,.12);p.pulso(hz(m),s(b,e)+.18,.22,.02,-.3)})}},
    sapeca:{bpm:116,comp:16,toca(p,s){
      const A={C:[[60,64,67],36,43],F:[[60,65,69],41,36],G:[[59,62,67],43,38],Am:[[60,64,69],45,40],Dm:[[62,65,69],38,45],E:[[59,62,68],40,47]};
      ['C','C','F','G','C','Am','Dm','G','C','E','Am','F','C','G','C','G'].forEach((k,b)=>{const [ac,r,q]=A[k];p.tuba(hz(r),s(b,0),.34,.12);p.tuba(hz(q),s(b,4),.34,.1);[2,6].forEach(e=>ac.forEach((m,i)=>p.pizz(hz(m),s(b,e),.075,-.3+i*.3)));p.pizz(hz(ac[2]),s(b,7),.03,.3);
        [2,6].forEach(e=>p.estalo(s(b,e),.035));for(let e=1;e<8;e+=2)p.chocalho(s(b,e),.014)});
      [[0,0,76],[0,2,79],[0,3,79],[0,4,81],[0,6,79],[1,0,76],[1,2,72],[1,4,74],[1,6,76],[2,0,77],[2,2,81],[2,3,81],[2,4,84],[2,6,81],[3,0,79],[3,2,74],[3,4,71],[3,6,74],[4,0,76],[4,2,79],[4,3,79],[4,4,84],[4,6,79],[5,0,81],[5,2,84],[5,4,76],
       [6,0,77],[6,2,81],[6,3,81],[6,4,86],[6,6,81],[7,0,83],[7,2,79],[7,4,74],[12,0,79],[12,2,76],[12,4,79],[12,6,84],[13,0,83],[13,2,79],[13,4,74],[14,0,76],[14,2,79],[14,4,84],[15,4,79],[15,5,81],[15,6,83]].forEach(([b,e,m])=>{p.marimba(hz(m),s(b,e),.12,.15);p.marimba(hz(m+12),s(b,e),.035,.15)});
      [[8,0,84,3.6],[8,4,79,3.6],[9,0,80,3.6],[9,4,83,3.6],[10,0,84,1.8],[10,2,83,1.8],[10,4,81,3.6],[11,0,81,3.6],[11,4,77,3.4]].forEach(([b,e,m,d])=>p.assobio(hz(m),s(b,e),s(0,d)-s(0,0),.075))}},
    lofi:{bpm:78,comp:12,suingue:.58,toca(p,s){
      const A={F:[[57,60,64,67],41],E:[[55,59,62,67],40],D:[[53,57,60,64],38],C:[[52,55,59,62],36],A:[[55,60,64,67],45],G:[[53,59,62,64],43]};
      ['F','E','D','C','F','E','A','G','D','E','F','G'].forEach((k,b)=>{const [ac,r]=A[k];[[0,1.9,.05],[3,.5,.028],[5,1.2,.036]].forEach(([e,d,v])=>ac.forEach((m,i)=>p.eletrico(hz(m),s(b,e)+i*.012,d,v,-.3+i*.2)));p.baixo(hz(r),s(b,0),1.1,.18);p.baixo(hz(r),s(b,3),.4,.1);p.baixo(hz(r+7),s(b,5),.8,.13);
        p.bumbo(s(b,0),.26);p.bumbo(s(b,5),.2);[2,6].forEach(e=>p.estalo(s(b,e),.12));for(let e=0;e<8;e++)p.chocalho(s(b,e),e%2?.014:.022);for(let x=0;x<9;x++)p.ruido(s(b,Math.random()*7.9),.012,.006+Math.random()*.012,'highpass',3000)});
      [[0,4,76],[0,6,79],[1,0,81],[1,3,79],[2,2,77],[2,4,76],[2,6,72],[3,0,74],[4,4,76],[4,6,79],[5,0,83],[5,4,79],[6,0,81],[6,3,79],[6,6,76],[7,0,74],[8,2,77],[8,4,81],[9,0,79],[9,4,74],[10,0,76],[10,4,72],[11,0,71],[11,4,74]].forEach(([b,e,m])=>p.vibra(hz(m),s(b,e),1.5,.075,.2))}},
    samba:{bpm:96,comp:16,toca(p,s){
      const A={G:[[67,71,74,76],43,50],E:[[68,71,74,76],40,47],Am:[[67,69,72,76],45,40],D:[[66,69,72,74],38,45],C:[[67,72,76,79],48,43],Cm:[[67,69,72,75],48,43],Bm:[[66,69,71,74],47,42]};
      ['G','E','Am','D','G','E','Am','D','C','Cm','Bm','E','Am','D','G','D'].forEach((k,b)=>{const [ac,r,q]=A[k];[[0,1],[1.5,.6],[2.5,1],[4,.7],[5,1],[6.5,.7],[7.5,.8]].forEach(([e,v])=>ac.forEach((m,i)=>p.violao(hz(m),s(b,e)+i*.006,.05*v,.35)));
        [[0,r,.3],[1.5,r,.2],[2,q,.4],[4,r,.3],[5.5,r,.2],[6,q,.4]].forEach(([e,m,d])=>p.baixo(hz(m),s(b,e),d,.13));p.surdo(s(b,0),.1,82);p.surdo(s(b,2),.24);p.surdo(s(b,4),.1,82);p.surdo(s(b,6),.24);
        for(let x=0;x<16;x++)p.chocalho(s(b,x/2),[.03,.01,.013,.022][x%4]);[0,1.5,3,4.5,5.5,7].forEach(e=>p.clave(s(b,e),.022))});
      [[0,0,79,2],[0,3,83,1],[0,4,86,2.4],[1,0,83,2],[1,3,80,1],[1,4,76,2.6],[2,0,81,1.5],[2,2,79,1],[2,3,76,1],[2,4,72,2.6],[3,0,78,2],[3,3,74,1],[3,4,81,2.8],[4,0,83,2],[4,3,79,1],[4,4,74,2.4],[5,0,80,1.5],[5,2,83,1],[5,3,86,1],[5,4,88,2.6],[6,0,84,2],[6,3,81,1],[6,4,76,2.4],[7,0,78,2],[7,4,74,2.4],
       [8,0,84,3],[8,4,79,2.6],[9,0,84,2],[9,3,81,1],[9,4,75,2.6],[10,0,86,2],[10,3,83,1],[10,4,78,2.6],[11,0,80,2],[11,4,83,2.6],[12,0,84,1.5],[12,2,81,1],[12,3,76,1],[12,4,72,2.4],[13,0,74,1.5],[13,2,78,1],[13,4,81,2.6],[14,0,79,5]].forEach(([b,e,m,d])=>p.assobio(hz(m),s(b,e),(s(0,d)-s(0,0))*.94,.07))}},
    baiao:{bpm:108,comp:16,toca(p,s){
      const A={G:[[59,62,67],43],F:[[57,60,65],41],C:[[60,64,67],48],D:[[57,62,66],38],Em:[[59,64,67],40]};
      ['G','G','F','G','G','G','F','G','C','G','F','C','C','G','D','G'].forEach((k,b)=>{const [ac,r]=A[k];[0,3,4,7].forEach((e,i)=>p.baixo(hz(e===7?r+7:r),s(b,e),.3,i%2?.12:.18));[0,3,4,7].forEach((e,i)=>p.surdo(s(b,e),i%2?.12:.2,58));[2,6].forEach(e=>p.estalo(s(b,e),.06));
        [1.5,3,5.5,7].forEach(e=>ac.forEach((m,i)=>p.sanfona(hz(m),s(b,e),.13,.022,-.3)));for(let x=0;x<16;x++)p.triangulo(s(b,x/2),x%4===2?.02:.009,x%4===2)});
      [[0,0,74,1],[0,1,79,1],[0,2,81,1],[0,3,83,2],[0,5,81,1],[0,6,79,2],[1,0,83,1],[1,1,86,2],[1,3,83,1],[1,4,79,3],[2,0,77,1],[2,1,81,1],[2,2,84,1],[2,3,81,2],[2,5,77,1],[2,6,76,1],[2,7,77,1],[3,0,79,2],[3,3,74,1],[3,4,79,3],[4,0,74,1],[4,1,79,1],[4,2,81,1],[4,3,83,2],[4,5,81,1],[4,6,83,2],[5,0,86,2],[5,3,83,1],[5,4,79,3],
       [6,0,84,1],[6,1,81,1],[6,2,77,1],[6,3,81,2],[6,5,77,1],[6,6,74,2],[7,0,79,5],[8,0,84,1],[8,1,88,2],[8,3,84,1],[8,4,79,3],[9,0,83,1],[9,1,86,2],[9,3,83,1],[9,4,79,3],[10,0,81,1],[10,1,84,2],[10,3,81,1],[10,4,77,3],[11,0,79,2],[11,3,76,1],[11,4,72,3],[12,0,84,1],[12,1,88,2],[12,3,86,1],[12,4,84,3],[13,0,83,1],[13,1,86,2],[13,3,83,1],[13,4,79,3],[14,0,81,1],[14,1,78,1],[14,2,74,1],[14,3,78,2],[14,5,81,1],[14,6,78,1],[14,7,74,1],[15,0,79,5]]
       .forEach(([b,e,m,d])=>p.sanfona(hz(m),s(b,e),(s(0,d)-s(0,0))*.9,.06,.12))}},
    suspense:{bpm:96,comp:12,toca(p,s){
      const A={Dm:[[50,57,62,65],38],C:[[52,55,60,64],36],Bb:[[50,58,62,65],34],A:[[49,57,61,64],33],Gm:[[50,55,58,62],31]};
      ['Dm','Dm','Bb','A','Dm','C','Bb','A','Gm','Dm','Bb','A'].forEach((k,b)=>{const [ac,r]=A[k];p.almofada(ac.map(hz),s(b,0),s(1,0),.02);for(let e=0;e<8;e++)p.tom(hz(r+(e%4===3?12:0)),s(b,e),.24,e%2?.09:.15,{tipo:'sawtooth',lp:420});p.surdo(s(b,0),.26,48);if(b%4===3)[5,6,6.5,7,7.5].forEach((e,i)=>p.surdo(s(b,e),.08+i*.03,54));
        [0,2,4,6].forEach(e=>p.clave(s(b,e),e%4?.018:.03));[1,3,5,7].forEach((e,i)=>p.pizz(hz(ac[1+i%3]+12),s(b,e),.05,i%2?.35:-.35))});
      [[0,0,77,4],[0,4,76,2],[0,6,74,2],[1,0,81,6],[2,0,82,4],[2,4,77,4],[3,0,76,4],[3,4,73,4],[4,0,74,2],[4,2,77,2],[4,4,81,4],[5,0,79,4],[5,4,76,4],[6,0,82,3],[6,3,81,1],[6,4,77,4],[7,0,73,4],[7,4,76,4],[8,0,79,4],[8,4,82,4],[9,0,81,6],[10,0,77,3],[10,3,74,1],[10,4,82,4],[11,0,81,4],[11,4,73,4]].forEach(([b,e,m,d])=>p.corda(hz(m),s(b,e),(s(0,d)-s(0,0))*1.1,.075,.1))}}};
  // ---------- efeitos do jogo (quem chama é o SFX do site): um tema por música, com os instrumentos e o tom dela.
  // r: a nota de base; n: nota; a: acorde; g: batida grave; b: batida clara; q: tique; certo, erro e fim: [semitons acima da base, segundos, duração]
  const metal=(p,fs,t,d,v)=>fs.forEach(f=>[0,5].forEach(des=>p.tom(f,t,d,.05*v,{tipo:'sawtooth',lp:2200,a:.02,wet:.2,des}))),rasga=(p,fs,t,v)=>fs.forEach((f,i)=>p.violao(f,t+i*.022,.24*v,i*.1-.15));
  const TEMAS={
    samba:{r:67,n:(p,f,t,v)=>p.violao(f,t,.42*v,.1),a:(p,fs,t,d,v)=>rasga(p,fs,t,v),g:(p,t,v)=>p.surdo(t,.34*v),b:(p,t,v)=>{p.clave(t,.16*v);p.chocalho(t,.08*v)},q:(p,t,v)=>p.clave(t,.09*v),
      certo:[[4,0],[7,.11],[12,.22],[16,.38]],erro:(p,t)=>{p.tom(470,t,.22,.2,{f2:330,tipo:'triangle'});p.tom(400,t+.2,.5,.22,{f2:205,tipo:'triangle'})}, // cuíca chorando
      fim:[[7,0],[7,.16],[9,.32],[7,.56],[12,.8],[16,1.04]]},
    tarde:{r:72,n:(p,f,t,v)=>p.vibra(f,t,.9,.2*v,0),a:(p,fs,t,d,v)=>rasga(p,fs,t,v),g:(p,t,v)=>p.baixo(131,t,.5,.28*v),b:(p,t,v)=>p.chocalho(t,.2*v),q:(p,t,v)=>p.clave(t,.06*v),
      certo:[[0,0],[4,.09],[7,.18],[12,.27]],erro:[[-3,0],[-7,.2]],fim:[[0,0],[4,.12],[7,.24],[9,.36],[12,.5],[16,.66],[19,.82]]},
    palco:{r:77,n:(p,f,t,v)=>{p.marimba(f,t,.26*v,0);p.marimba(f/2,t,.1*v,0)},a:(p,fs,t,d,v)=>metal(p,fs,t,d,v),g:(p,t,v)=>p.bumbo(t,.4*v),b:(p,t,v)=>p.estalo(t,.3*v),q:(p,t,v)=>p.clave(t,.08*v),
      certo:[[0,0],[4,.08],[7,.16],[12,.24]],erro:(p,t)=>{metal(p,[hz(59)],t,.2,2);metal(p,[hz(54),hz(53)],t+.2,.5,1.6)},fim:[[0,0],[0,.13],[0,.26],[4,.39],[7,.62],[4,.82],[7,.95]]},
    noite:{r:84,n:(p,f,t,v)=>p.caixinha(f,t,.2*v,0),a:(p,fs,t,d,v)=>fs.forEach((f,i)=>p.caixinha(f,t+i*.04,.12*v,i*.2-.3)),g:(p,t,v)=>p.tom(131,t,.9,.2*v,{wet:.3}),b:(p,t,v)=>p.tom(4186,t,.3,.03*v,{wet:.4}),q:(p,t,v)=>p.tom(2093,t,.05,.06*v,{wet:.25}),
      certo:[[0,0],[4,.1],[7,.2],[12,.3],[16,.42]],erro:[[-8,0],[-9,.22],[-12,.44]],fim:[[0,0],[7,.15],[4,.3],[12,.45],[7,.6],[16,.78],[19,.96]]},
    fliper:{r:79,n:(p,f,t,v,d)=>{p.pulso(f,t,Math.min(d,.2)+.04,.12*v,0,3600);p.pulso(f,t+.09,.09,.03*v,.3,3600)},a:(p,fs,t,d,v)=>[0,1,2,3,0,1,2,3].forEach((j,i)=>p.pulso(fs[j]*(i>3?2:1),t+i*.05,.12,.07*v,0,3600)),g:(p,t,v)=>p.tom(190,t,.18,.3*v,{tipo:'triangle',f2:55}),b:(p,t,v)=>p.estalo(t,.22*v),q:(p,t,v)=>p.pulso(1760,t,.03,.05*v,0,5000),
      certo:[[0,0,.05],[4,.055,.05],[7,.11,.05],[12,.165,.05],[16,.22,.05],[19,.275,.2]],erro:(p,t)=>{p.tom(330,t,.16,.11,{tipo:'square',lp:1800,f2:220});p.tom(247,t+.17,.42,.11,{tipo:'square',lp:1500,f2:82})},fim:[[0,0,.08],[0,.1,.08],[0,.2,.08],[4,.3],[7,.5],[4,.65,.08],[7,.8],[12,1]]},
    sapeca:{r:72,n:(p,f,t,v)=>{p.marimba(f,t,.24*v,0);p.marimba(f*2,t,.08*v,0)},a:(p,fs,t,d,v)=>fs.forEach((f,i)=>p.pizz(f,t,.16*v,i*.2-.3)),g:(p,t,v)=>p.tuba(98,t,.28,.26*v),b:(p,t,v)=>p.estalo(t,.22*v),q:(p,t,v)=>p.clave(t,.08*v),
      certo:[[0,0],[2,.07],[4,.14],[7,.21],[12,.3]],erro:(p,t)=>{p.tom(990,t,.55,.12,{f2:300,a:.03,wet:.2});[55,54,53].forEach((m,i)=>p.tuba(hz(m),t+i*.18,i>1?.5:.16,.26))}, // apito caindo e tuba
      fim:[[7,0],[4,.14],[7,.28],[12,.42],[11,.6],[12,.7],[14,.8],[16,.92]]},
    lofi:{r:72,n:(p,f,t,v)=>p.eletrico(f,t,.6,.17*v,0),a:(p,fs,t,d,v)=>fs.forEach((f,i)=>p.eletrico(f,t+i*.015,d,.08*v,i*.2-.3)),g:(p,t,v)=>p.bumbo(t,.42*v),b:(p,t,v)=>p.estalo(t,.34*v),q:(p,t,v)=>p.ruido(t,.03,.1*v,'highpass',4200),
      certo:[[4,0],[7,.1],[11,.2],[12,.32]],erro:[[-2,0],[-6,.22]],fim:[[4,0],[7,.15],[11,.3],[12,.5],[16,.7],[19,.95]]},
    baiao:{r:67,n:(p,f,t,v,d)=>p.sanfona(f,t,d,.24*v,.1),a:(p,fs,t,d,v)=>fs.forEach((f,i)=>p.sanfona(f,t,d,.08*v,i*.2-.3)),g:(p,t,v)=>p.surdo(t,.34*v,58),b:(p,t,v)=>p.triangulo(t,.07*v,true),q:(p,t,v)=>p.triangulo(t,.06*v),
      certo:[[7,0,.08],[9,.09,.08],[12,.18,.08],[16,.28,.3]],erro:[[5,0,.16],[3,.18,.16],[1,.36,.42]],fim:[[7,0,.12],[12,.14,.12],[14,.28,.12],[16,.42,.24],[14,.7,.12],[12,.84,.14],[16,1]]},
    suspense:{r:74,menor:1,n:(p,f,t,v)=>p.pizz(f,t,.32*v,0),a:(p,fs,t,d,v)=>fs.forEach((f,i)=>p.corda(f,t,d,.13*v,i*.2-.3)),g:(p,t,v)=>p.surdo(t,.5*v,52),b:(p,t,v)=>p.clave(t,.14*v),q:(p,t,v)=>p.clave(t,.09*v),
      certo:[[0,0],[7,.09],[12,.18],[16,.27]],erro:(p,t)=>{[50,51,56].forEach(m=>p.corda(hz(m),t,.8,.15,0));p.surdo(t,.45,52)},fim:[[0,0],[0,.18],[0,.27],[7,.45],[8,.68],[10,.84],[12,1]]}};
  let MESA=null; // os instrumentos dos efeitos, feitos uma vez por página
  function efeitos(c,k,fora,seca){
    const X=TEMAS[k];if(!X)return null;const p=MESA||(MESA=pecas(c,comum(c),fora,seca)),H=i=>hz(X.r+i),E=X.menor?[0,3,5,7,10,12,15,17,19,22,24]:[0,2,4,7,9,12,14,16,19,21,24];
    const n=(l,t,v=1)=>l.forEach(([i,e,d=.24])=>X.n(p,H(i),t+e,v,d)),a=(t,d=.9,v=1)=>X.a(p,[-12,-8,-5,0].map(H),t,d,v),g=(t,v=1)=>X.g(p,t,v),b=(t,v=1)=>X.b(p,t,v),q=(t,v=1)=>X.q(p,t,v),ult=l=>l[l.length-1][1];
    const T={tap:t=>q(t),tick:t=>q(t,.7),hurry:t=>{q(t,1.9);q(t+.09,1.5)},pop:t=>{q(t);n([[12,0,.1]],t,.9)},step:(t,i=0)=>n([[E[i%E.length],0,.12]],t,.8),
      chip:t=>n([[7,0,.07],[12,.07,.12]],t,.8),vote:t=>n([[0,0,.07],[4,.07,.1]],t,.7),dobro:t=>n([[7,0,.07],[12,.07,.1],[12,.18,.07],[19,.25,.2]],t,.9),
      whoosh:t=>{p.ruido(t,.3,.12,'bandpass',1400,.8);n([[7,.22]],t,.8)},flip:t=>{b(t,.8);n([[0,0,.1],[7,.12]],t)},magic:t=>[5,6,7,8,9].forEach((e,i)=>n([[E[e],i*.045,.07]],t,.6)),
      correct:t=>{b(t,.8);n(X.certo,t);b(t+ult(X.certo),.8);g(t+ult(X.certo),.7)},wrong:t=>{typeof X.erro==='function'?X.erro(p,t):n(X.erro,t,1.1);g(t+.2,.7)},rasteira:t=>{g(t+.05,1.1);T.wrong(t)},
      impossivel:t=>{T.correct(t);a(t+.5,1.3);T.magic(t+.55)},win:t=>{const f=ult(X.fim)+.26;n(X.fim,t);for(let e=0;e<f;e+=.26)(e/.26&1?b:g)(t+e,.7);a(t+f,1.5,1.2);g(t+f);b(t+f);T.magic(t+f+.08)},
      conta:t=>{n([[0,0]],t);g(t,.8)},start:t=>{a(t);g(t);b(t);n([[7,0,.07],[12,.07,.07],[16,.14,.07],[19,.21,.3]],t,.7)},go:t=>n([[0,0,.08],[7,.08,.16]],t,.8),timeup:t=>{n([[12,0,.16],[7,.18,.16],[0,.36,.5]],t);g(t,.8);g(t+.36)},
      myturn:t=>{b(t,.7);n([[7,0,.1],[12,.1,.1],[16,.2,.3]],t)},turn:t=>n([[12,0]],t,.45),final:t=>{T.flip(t);n([[24,.5,.4]],t,.8)},
      join:t=>{b(t,.7);n([[16,0,.14],[12,.18,.14],[19,.36,.3]],t,.8)},saiu:t=>n([[7,0,.2],[0,.24,.3]],t,.7),fora:t=>n([[0,0,.15]],t,.6),msg:t=>n([[12,0,.06],[19,.06,.1]],t,.55)};
    return T;
  }
  const PRONTAS={},ordem=[];
  // monta uma música: toca tudo fora do ar, junta a sobra do fim com o começo (para repetir sem emenda) e acerta o volume
  const NOMES=['tom','ruido','violao','vibra','caixinha','marimba','baixo','almofada','pulso','bumbo','chocalho','estalo','pizz','tuba','assobio','sanfona','eletrico','triangulo','surdo','corda','clave'],SO_TEMPO=/^(ruido|bumbo|chocalho|estalo|triangulo|surdo|clave)$/; // estes recebem o tempo primeiro; os outros, a nota
  function monta(k){
    if(PRONTAS[k])return PRONTAS[k];const N=NOTAS[k],col=30/N.bpm,L=Math.round(N.comp*8*col*SR),C=window.OfflineAudioContext||window.webkitOfflineAudioContext;if(!N||!C)return Promise.reject(new Error('sem música'));
    ordem.push(k);if(ordem.length>3)delete PRONTAS[ordem.shift()]; // guarda as três últimas
    return PRONTAS[k]=(async()=>{
      // anota quem toca o quê e separa em trechos: com a música inteira de uma vez, o aparelho cuida de milhares de notas paradas e demora
      const su=N.suingue||.5,T=TRECHO*8*col,partes=Array.from({length:Math.ceil(N.comp/TRECHO)},()=>[]),p={};
      for(const i of NOMES)p[i]=(...a)=>{const q=SO_TEMPO.test(i)?0:1,j=Math.min(partes.length-1,a[q]/T|0);a[q]-=Math.round(j*T*SR)/SR;partes[j].push([i,a])};
      N.toca(p,(b,e)=>(b*8+(e%2===1&&su!==.5?e-1+su*2:e))*col+.004);
      let m=null,vez=0,pronto=null,D=null;
      const trecho=async()=>{while(vez<partes.length){
        const j=vez++,ini=Math.round(j*T*SR),c=new C(2,Math.ceil((T+CAUDA)*SR),SR);if(!m){m=comum(c);pronto=c.createBuffer(2,L,SR);D=[pronto.getChannelData(0),pronto.getChannelData(1)]}
        const toca=pecas(c,m);for(const [i,a] of partes[j])toca[i](...a);
        const cru=await new Promise((ok,erro)=>{c.oncomplete=e=>ok(e.renderedBuffer);const r=c.startRendering();if(r&&r.catch)r.catch(erro)});
        D.forEach((x,i)=>{const de=cru.getChannelData(i);for(let n=0,o=ini%L;n<de.length;n++){x[o]+=de[n];if(++o===L)o=0}})}};
      await Promise.all([trecho(),trecho(),trecho()]);let soma=0,pico=0;
      for(const x of D)for(let j=0;j<L;j++){soma+=x[j]*x[j];const a=Math.abs(x[j]);if(a>pico)pico=a}
      const g=Math.min(.1/Math.sqrt(soma/L/2),.8/pico);for(const x of D)for(let j=0;j<L;j++)x[j]*=g;return pronto})().catch(e=>{delete PRONTAS[k];const i=ordem.indexOf(k);if(i>=0)ordem.splice(i,1);throw e});
  }
  // ---------- tocador: uma música de cada vez, sempre entrando e saindo devagar
  let quer='',agora=null,VOL=.5,longe=false;const falhou={};
  const nivel=()=>VOL*VOL*(longe?.6:1.15); // o ouvido não é linear: no meio da barra já é bem baixo
  const ajusta=(ms=.35)=>{if(!agora)return;const t=agora.c.currentTime;agora.g.gain.cancelScheduledValues(t);agora.g.gain.setTargetAtTime(nivel(),t,ms);agora.f.frequency.setTargetAtTime(longe?1300:9000,t,ms)};
  function para(seg=.8){quer='';if(!agora)return;const a=agora;agora=null;const t=a.c.currentTime;a.g.gain.cancelScheduledValues(t);a.g.gain.setTargetAtTime(0,t,seg/4);try{a.s.stop(t+seg*1.5)}catch(e){}}
  async function toca(c,k){
    if(!NOTAS[k])k=PADRAO;if(quer===k||falhou[k])return;para();quer=k;let b;try{b=await monta(k)}catch(e){falhou[k]=1;if(quer===k)quer='';return}
    if(quer!==k||agora)return;const s=c.createBufferSource(),f=c.createBiquadFilter(),g=c.createGain();s.buffer=b;s.loop=true;f.type='lowpass';f.frequency.value=longe?1300:9000;g.gain.value=0;
    s.connect(f);f.connect(g);g.connect(c.destination);s.start();agora={c,s,f,g,k};ajusta(.7)}
  return {LISTA,PADRAO,efeitos,monta,toca,para,volume(v){VOL=v;ajusta(.08)},longe(v){v=!!v;if(v!==longe){longe=v;ajusta()}},get tocando(){return agora?agora.k:''}};
})();
