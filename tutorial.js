// Tutorial do Pisca: a tela escurece, uma coisa por vez fica acesa e ele explica. "Pular tutorial" fica sempre no topo.
// Duas partes, cada uma aparece uma vez só: o início (para quem está chegando) e a primeira sala de espera. Dá para ver de novo em Como jogar.
// O jogo (index.html) funciona sem este arquivo. No modo solo do app o tutorial é outro: arrisca-ai-app/solo/guia.js.
(()=>{
  const CH='arrisca-tutorial',lido=()=>{try{return JSON.parse(localStorage.getItem(CH)||'{}')||{}}catch(e){return {}}},marca=o=>{try{localStorage.setItem(CH,JSON.stringify(Object.assign(lido(),o)))}catch(e){}};
  const pc=()=>HM_PCL.matches,vis=e=>e&&e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden',acha=q=>q?[...document.querySelectorAll(q)].filter(vis):[];
  // os quatro jogos: tocar num deles conta como se joga
  const JOGOS=[['tab','Tabuleiro','Na sua vez, aposte uma ficha: o número dela é quanto você anda se acertar. Depois responda à pergunta do tema da sua casa. Ganha quem chegar ao fim e acertar a última.'],
    ['sv','Sobrevivência','Todo mundo responde à mesma pergunta ao mesmo tempo. Errou, perde uma vida, e quem sobrar ganha. No jeito Todos juntos ninguém sai: vale quem fizer mais pontos.'],
    ['pi','Pirâmide','Acertou, sobe um degrau. Errou, desce um. Ganha quem acertar a pergunta do topo. Você tem 50/50, Universitários e Pular, uma vez cada.'],
    ['qe','Quem sou eu?','Tem alguém atrás da cortina, e aparecem cinco pistas, da mais difícil para a mais fácil. Quem descobre antes ganha mais pontos.']];
  const jogosHtml=()=>`<div class="gjogos">${JOGOS.map(([k,n],i)=>`<button type="button" class="eb" data-j="${i}" aria-pressed="false">${salaSvg(k)}<b>${n}</b></button>`).join('')}</div>`;
  // [o que fica aceso, o que ele diz, mais opções]
  const COD=['.hm .joinrow','Mandaram um código para você? Digite aqui e toque em Entrar.'],DES=['#dsfcartao','Todo dia tem um desafio novo: 10 perguntas, as mesmas para todo mundo. Dá para comparar com os amigos.'];
  const PARTES={
    inicio:()=>[[null,'Oi, eu sou o Pisca! Em um minuto eu mostro como tudo funciona aqui.',{feliz:1}],
      [null,'São quatro jogos de perguntas. Toque em um para saber como se joga.',{html:jogosHtml}],
      ['.hm-jogar:not(.celsalas):not(.celsolo)',!homeCel()?'Quer jogar agora? Aqui você cria a sua sala e manda o link para os amigos, entra numa aberta ou duela com alguém.':'Quer jogar agora? Aqui você entra numa sala aberta, duela com um amigo ou faz o desafio do dia.',{feliz:1}],
      ['.celsalas','Em Salas você cria a sua, entra com o código de um amigo ou escolhe uma que já está aberta.'],['body.inicel #abas .nvaba:nth-child(2)',DES[1]],
      ...(pc()?[COD,DES]:[DES,COD]), // na ordem em que aparecem na tela, para ela não subir e descer
      ['.celsolo',SOLO_AP?'No Modo solo estão as minhas histórias, fase por fase. Funciona até sem internet!':'No Modo solo você joga o primeiro capítulo da minha história, fase por fase.',{feliz:1}],
      ['.solocar',SOLO_AP?'Jogar sozinho tem as minhas histórias, fase por fase. Funciona até sem internet!':'Em Jogar sozinho está o primeiro capítulo da minha história, fase por fase.',{feliz:1}],
      [pc()?'#rankbtn,#contabtn,#amigosbtn':'#abas','Com uma conta, seus pontos entram no Ranking e você acha os amigos para chamar.'],
      [pc()?'#cfgbtn':'#abas .nvaba:last-child',pc()?'E aqui ficam as configurações: a música, os sons e a cara do site. Pronto, agora é com você!':'Em Mais ficam o Como jogar e as configurações, com a música e os sons. Pronto, agora é com você!',{feliz:1}]],
    sala:()=>[['.sg-cod .lobacoes','Esta é a sala de espera. Chame a turma por aqui: mande o link, ou diga o código.',{feliz:1}],
      ...(amHost()?[['.sg-jogo','Aqui você escolhe o jogo, os temas e as regras. Toque numa linha para mudar.'],['.sg-go .primary','Quando todo mundo estiver pronto, este botão começa a partida.',{feliz:1}]]
        :[['.sg-jogo','Aqui você vê o que vai ser jogado. Quem criou a sala é que escolhe.'],['.sg-go .pronto','Quando estiver pronto para jogar, toque aqui. A partida só começa quando todo mundo confirmar.',{feliz:1}]])]};
  let el=null,L=[],n=0,parte='',volta=null,base='',limpa=false; // limpa: a tela já esteve sem janela por cima desde que o tutorial abriu
  function fecha(visto=true){if(!el)return;if(visto)marca({[parte]:1});el.remove();el=null;document.documentElement.classList.remove('comguia');if(volta&&volta.isConnected)volta.focus({preventScroll:true})}
  function abre(p){
    if(el)fecha();L=PARTES[p]().filter(([q])=>!q||acha(q).length);if(!L.length)return;parte=p;n=0;volta=document.activeElement;
    el=document.createElement('div');el.id='guia';el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');el.setAttribute('aria-label','Tutorial');
    el.innerHTML=`<i class="gluz"></i><button type="button" class="eb gpula">Pular tutorial</button><div class="gfala"><span class="mscot" aria-hidden="true">${PISCA.inicio}</span><div class="gbal"><p aria-live="polite"></p><div class="gmais"></div><div class="gpe"><button type="button" class="eb gant" aria-label="Voltar">${TRACO('<path d="M15 6l-6 6 6 6"/>')}</button><span class="gpts" aria-hidden="true">${L.map(()=>'<i></i>').join('')}</span><button type="button" class="eb gprox"></button></div></div></div>`;
    document.body.appendChild(el);document.documentElement.classList.add('comguia');
    el.querySelector('.gpula').onclick=()=>{marca({inicio:1,sala:1});fecha()};el.querySelector('.gprox').onclick=()=>{++n<L.length?mostra():fecha()};el.querySelector('.gant').onclick=()=>{if(n){n--;mostra()}};
    el.onkeydown=e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();fecha()}else if(e.key==='Tab'){const b=[...el.querySelectorAll('button')].filter(vis),i=b.indexOf(document.activeElement);e.preventDefault();b[(i+(e.shiftKey?-1:1)+b.length)%b.length].focus()}};
    base=MODE+'|'+G.phase;limpa=false;mostra();segue();
  }
  function mostra(){
    const [q,tx,o={}]=L[n],bal=el.querySelector('.gbal'),p=bal.querySelector('p'),m=bal.querySelector('.gmais');p.textContent=tx;m.innerHTML=o.html?o.html():'';
    m.querySelectorAll('[data-j]').forEach(b=>b.onclick=()=>{m.querySelectorAll('[data-j]').forEach(x=>x.setAttribute('aria-pressed',x===b));p.textContent=JOGOS[b.dataset.j][2]});
    el.querySelector('.gprox').textContent=n===L.length-1?'Entendi':'Próximo';el.querySelector('.gant').style.visibility=n?'':'hidden';el.querySelectorAll('.gpts i').forEach((e,i)=>e.className=i===n?'on':'');
    el.querySelector('.mscot').classList.toggle('feliz',!!o.feliz);el.classList.toggle('meio',!q);
    const a=acha(q)[0];if(a&&!a.closest('#abas,.toolbar')){const r=a.getBoundingClientRect(),h=el.querySelector('.gfala').getBoundingClientRect().height,ab=acha('#abas')[0],pe=ab?ab.getBoundingClientRect().top:innerHeight;if(r.top<70||r.bottom+h+26>innerHeight&&(r.bottom>pe-8||r.top-h-16<62)){a.style.scrollMarginTop='72px';a.scrollIntoView({block:'start',behavior:REDUZ?'auto':'smooth'})}}
    if(!REDUZ)bal.animate([{transform:'scale(.88)',opacity:0},{transform:'scale(1.03)',opacity:1,offset:.6},{transform:'none',opacity:1}],{duration:260,easing:'ease-out'});
    el.querySelector('.gprox').focus({preventScroll:true});poe();
  }
  // a cada quadro: o que está aceso pode rolar, mudar de tamanho ou sumir (o jogo começou, chegou um convite)
  // uma janela que abre depois (entrar na conta, um convite) fica com a tela: o tutorial sai e volta quando ela fechar
  function segue(){if(!el)return;if(base!==MODE+'|'+G.phase)return fecha();if(!coberta())limpa=true;else if(limpa)return fecha(false);requestAnimationFrame(segue);poe()}
  function poe(){
    const W=innerWidth,H=innerHeight,k=el.offsetWidth/el.getBoundingClientRect().width||1,luz=el.querySelector('.gluz'),fl=el.querySelector('.gfala'),pu=el.querySelector('.gpula'),R=acha(L[n][0]).map(e=>e.getBoundingClientRect()).filter(r=>r.width);
    if(!R.length){luz.style.cssText='left:50%;top:50%;width:0;height:0;outline:0';fl.style.transform=`translate(-50%,${Math.round((H*k-fl.offsetHeight)/2)}px)`;fl.style.left='50%';pu.className='eb gpula';return}
    const f=8,x=Math.max(4,Math.min(...R.map(r=>r.left))-f),y=Math.max(4,Math.min(...R.map(r=>r.top))-f),x2=Math.min(W-4,Math.max(...R.map(r=>r.right))+f),y2=Math.min(H-4,Math.max(...R.map(r=>r.bottom))+f);
    luz.style.cssText=`left:${x*k}px;top:${y*k}px;width:${(x2-x)*k}px;height:${(y2-y)*k}px`;
    const h=fl.offsetHeight/k,w=fl.offsetWidth/k,em=y2+16,ci=y-16-h,cabe=em+h<=H-10||ci>=62,lado=!cabe&&x>=w+26,ty=em+h<=H-10?em:ci>=62?ci:lado?(y+y2-h)/2:H-h-10,tx=lado?x-16-w/2:Math.max(10+w/2,Math.min(W-10-w/2,(x+x2)/2));
    fl.style.left=tx*k+'px';fl.style.transform=`translate(-50%,${Math.round(ty*k)}px)`;
    const pw=pu.offsetWidth/k+24;pu.className='eb gpula'+(y<62&&x2>W-pw?(x<pw?' baixo':' esq'):'');
    const m=el.querySelector('.mscot'),mr=m.getBoundingClientRect(),lim=v=>Math.max(-1,Math.min(1,v));m.style.setProperty('--ox',(lim(((x+x2)/2-mr.left-mr.width/2)/200)*2.2).toFixed(2)+'%');m.style.setProperty('--oy',(lim(((y+y2)/2-mr.top-mr.height/2)/160)*2.3).toFixed(2)+'%');
  }
  // quem está chegando: sem nome, sem conta e sem ter vindo por um link que já leva a algum lugar
  const deLink=[...URLP.keys()].some(k=>!['net','eu','utm_source','utm_medium','utm_campaign','fbclid','gclid'].includes(k));
  const coberta=()=>document.getElementById('modalfundo').style.display==='block'||acha('.escfundo,.dsfluz,#abertura').length>0||['convite','desafiobox','chatbox','bugbox'].some(i=>vis(document.getElementById(i)));
  const livre=()=>!el&&!document.hidden&&(typeof SOLO_ABERTO==='undefined'||!SOLO_ABERTO)&&!coberta();
  const novo=!lido().inicio&&!deLink&&!myName().trim();
  if(!novo&&!lido().inicio&&myName().trim())marca({inicio:1,sala:1}); // já jogava antes de existir tutorial
  const jaJogou=()=>Object.keys(dsfHist()).length>0;
  let calma=0,pintou=false;const quadro=()=>requestAnimationFrame(()=>{pintou=true});quadro(); // pintou: a página está mesmo na tela. No app novo o modo solo abre por cima, e o que está embaixo para de desenhar
  setInterval(()=>{
    if(!pintou)return;pintou=false;quadro();
    if(el||document.body.classList.contains('tv'))return;const v=lido();
    if(!MODE&&!ENTRANDO){if(novo&&!v.inicio&&!CONTA.user&&!jaJogou()&&iniNaTela()&&livre()){if(++calma>2)abre('inicio')}else calma=0}
    else if(MODE==='online'&&G.phase==='setup'&&!v.sala&&livre()&&document.querySelector('.salagrid')&&(LOBBY[MYDEV]||{}).nome){if(++calma>2){if(contaAntiga())marca({sala:1});else abre('sala')}}else calma=0;
  },600);
  const contaAntiga=()=>!!(CONTA.resumo&&+CONTA.resumo.total>0); // quem já tem partidas na conta não precisa da explicação da sala
  window.TUTORIAL={abre(){if(typeof infoFecha==='function')infoFecha();if(MODE==='online'&&G.phase==='setup'&&document.querySelector('.salagrid'))abre('sala');else{scrollTo(0,0);abre('inicio')}},fecha:()=>fecha(),conhece(){marca({inicio:1,sala:1});if(el)fecha()},get aberto(){return !!el}};
})();
