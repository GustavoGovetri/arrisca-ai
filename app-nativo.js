// Só entra dentro do app Arrisca Aí (o index.html carrega este arquivo quando o navegador se apresenta como ArriscaAiApp).
// Liga o jogo ao celular: botão voltar, compartilhar com os outros apps, convite tocado com o app aberto e a tela de abertura.
(function(){
  const C=window.Capacitor;if(!C||!C.nativePromise)return;
  const nativo=(plugin,metodo,o)=>C.nativePromise(plugin,metodo,o||{});

  // ----- botão voltar -----
  let ultimo=0;
  const duasVezes=(msg,faz)=>{if(Date.now()-ultimo<2500){ultimo=0;faz();return}ultimo=Date.now();toast(msg)};
  const aberto=id=>{const e=document.getElementById(id);return !!e&&e.style.display!=='none'&&e.offsetParent!==null};
  function volta(){
    // 1) fecha o que estiver aberto por cima, uma coisa por vez
    if(window.TUTORIAL&&TUTORIAL.aberto)return TUTORIAL.fecha();
    if(typeof RB!=='undefined'&&RB&&RB.presa)return nativo('App','minimizeApp').catch(()=>{});
    if(typeof RB!=='undefined'&&RB)return rbFecha(); // menu, reportar e combinado ficam por cima do chat
    if(CHAT_OPEN)return chatFecha();
    if(aberto('bugbox'))return bugFecha();
    if(ESC||MENU_P||MAIS||SALAS_ABERTO||INFO||CRIAR.aberto||document.getElementById('modalfundo').style.display==='block'){
      document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));return}
    if(typeof VERTAB!=='undefined'&&VERTAB)return verTab(false);
    // 2) sai de onde está; no meio do jogo, só no segundo toque
    if(CONVITE)return conviteSai();
    if(TN.on)return ['pergunta','envia','falhou','resposta'].includes(TN.fase)?duasVezes('Toque em voltar de novo para sair do treino.',tnSai):tnSai();
    if(online()&&ROOM)return duasVezes('Toque em voltar de novo para sair da sala.',leaveRoom);
    if(MODE!=null)return goHome();
    // 3) na tela inicial, o app vai para trás dos outros (continua aberto)
    nativo('App','minimizeApp').catch(()=>{});
  }
  C.addListener('App','backButton',()=>{try{volta()}catch(e){console.warn(e);nativo('App','minimizeApp').catch(()=>{})}});

  // ----- as faixas do relógio e dos botões do Android acompanham o estilo (app 1.14 em diante) -----
  if(C.isPluginAvailable('Barras')){
    const px=document.createElement('canvas').getContext('2d',{willReadFrequently:true});let foi='';
    const lida=v=>{px.fillStyle='#000';px.fillStyle=v;px.fillRect(0,0,1,1);const d=px.getImageData(0,0,1,1).data;return '#'+[d[0],d[1],d[2]].map(x=>x.toString(16).padStart(2,'0')).join('')};
    const pinta=()=>{
      const s=getComputedStyle(document.documentElement),v=k=>s.getPropertyValue(k).trim()||'#2a0410',cima=lida(v('--f2')),baixo=lida(document.body.classList.contains('inicio')&&innerWidth<981?v('--cx'):v('--f4')),k=cima+baixo;
      if(k===foi)return;foi=k;const claro=c=>{const n=parseInt(c.slice(1),16);return (n>>16)*.3+(n>>8&255)*.59+(n&255)*.11>150};
      nativo('Barras','cores',{cima,baixo,cimaClara:claro(cima),baixoClara:claro(baixo)}).catch(()=>{});
    };
    pinta();new MutationObserver(pinta).observe(document.documentElement,{attributes:true,attributeFilter:['data-estilo']});new MutationObserver(pinta).observe(document.body,{attributes:true,attributeFilter:['class']});
  }

  // ----- compartilhar: a janela do próprio celular, com texto e imagem -----
  const b64=f=>new Promise((ok,ruim)=>{const r=new FileReader();r.onload=()=>ok(String(r.result).split(',')[1]);r.onerror=ruim;r.readAsDataURL(f)});
  async function manda(d){
    const o={title:d.title||'Arrisca Aí',dialogTitle:'Mandar para…'};
    if(d.text)o.text=d.text;if(d.url)o.url=d.url;
    if(d.files&&d.files.length){
      o.files=[];
      for(const f of d.files)o.files.push((await nativo('Filesystem','writeFile',{path:'compartilhar/'+f.name.replace(/[^\w.-]/g,''),data:await b64(f),directory:'CACHE',recursive:true})).uri);
    }
    try{await nativo('Share','share',o)}
    catch(e){if(/cancel/i.test(e&&e.message||''))throw new DOMException('Cancelado','AbortError');throw e}
  }
  if(!navigator.share){navigator.share=manda;navigator.canShare=()=>true}
  // "Baixar imagem" não existe dentro do app: abre a mesma janela, que também salva nas fotos
  document.addEventListener('click',async ev=>{
    const a=ev.target&&ev.target.closest&&ev.target.closest('a[download]');if(!a)return;
    ev.preventDefault();
    try{const b=await(await fetch(a.href)).blob();await manda({files:[new File([b],a.download||'arrisca-ai.png',{type:b.type||'image/png'})]})}
    catch(e){if(!e||e.name!=='AbortError')toast('Não consegui mandar a imagem agora.')}
  },true);

  // ----- convite tocado com o app aberto (com o app fechado, ele já abre na página do convite) -----
  C.addListener('App','appUrlOpen',e=>{
    let u;try{u=new URL(e&&e.url)}catch(x){return}
    if(!/^(arriscaai\.com\.br|(arrisca-ai|palpitao-jogo)\.vercel\.app)$/.test(u.hostname))return;
    if(u.pathname.startsWith('/d/'))u=new URL('/?desafio',u); // link do resultado do Desafio: abre o Desafio
    if(u.pathname+u.search===location.pathname+location.search)return; // o app abriu já nesta página
    const sala=sSala(u.searchParams.get('sala')||'');if(sala&&sala===ROOM)return;
    if(!sala&&CONTA.user&&(u.searchParams.has('amigos')||u.searchParams.has('duelo')||u.searchParams.has('painel')||u.searchParams.has('desafio')))return avisoAbre(u.pathname+u.search); // aviso de amigo, duelo ou reporte: sem recarregar
    const vai=()=>{location.href=location.origin+u.pathname+u.search};
    if(online()&&ROOM){if(!confirm('Sair desta sala e abrir o convite?'))return;leaveRoom();vai();return}
    vai();
  });

  // ----- avisos: no app quem recebe é o Android (Avisos.java) -----
  const AP='arrisca-aviso-app',guardado=()=>localStorage.getItem(AP); // o endereço deste aparelho que está na conta
  // saiu da conta sem internet: o celular ainda recebe os avisos dela. Fica anotado e tenta de novo até conseguir
  const FALTA='arrisca-aviso-falta',deve=()=>localStorage.getItem(FALTA)==='1';
  const desliga=async()=>{localStorage.setItem(FALTA,'1');await nativo('Avisos','desliga');localStorage.removeItem(FALTA)};
  const pede=async()=>{if(deve())await desliga();const r=await nativo('Avisos','liga');localStorage.setItem(AP,'app:'+r.aparelho);return {endpoint:'app:'+r.aparelho}};
  if(C.isPluginAvailable('Avisos')){
    NOTIF_AP={
      negado:()=>false,
      pega:async()=>guardado()?{endpoint:guardado()}:null,
      async ativo(s){
        if(!(await nativo('Avisos','estado')).pode)return false;
        // o Android às vezes troca o endereço do aparelho: guarda o novo na conta
        const n=await pede().catch(()=>s);
        if(n.endpoint!==s.endpoint&&CONTA.user){await amigosApi('POST',{acao:'push-liga',inscricao:n});amigosApi('POST',{acao:'push-desliga',endpoint:s.endpoint}).catch(()=>{})}
        return true},
      cria:()=>pede().catch(e=>{console.warn('Avisos:',e&&e.code,e&&e.message);
        throw new Error(e&&e.code==='NEGADO'?'Os avisos estão bloqueados. Libere em Configurações > Apps > Arrisca Aí > Notificações.':'Não deu para ligar os avisos agora. Tente de novo.')}),
      apaga(){localStorage.removeItem(AP);return desliga()}
    };
    const paga=()=>{if(deve()&&!guardado())desliga().catch(()=>{})};
    paga();addEventListener('online',paga);
    NOTIF.ok=true;notifEstado().then(()=>{if(amigosAberto())amigosRender()});
  }

  // ----- modo solo: mora dentro do app (Solo.java); aqui é só o cartão do início -----
  if(C.isPluginAvailable('Solo')){
    const abre=async()=>{SOLO_ABERTO=true;musAnda();await gaveta().catch(e=>console.warn('modo solo:',e&&e.message));return nativo('Solo','abre').catch(e=>{SOLO_ABERTO=false;throw e})},INI='2026-12-25'; // primeiro dia da fase do dia (igual em api/_solo.js)
    const lido=s=>{try{const p=JSON.parse(s);return p&&p.v===1?p:null}catch(e){return null}};
    // cada conta tem o seu progresso neste celular: o que está em uso leva a marca de quem é, o das outras fica guardado (Solo.java, "arquivo")
    const donoDe=async uid=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(uid)))].slice(0,8).map(x=>x.toString(16).padStart(2,'0')).join('');
    const limpo=(p,x)=>Object.assign({v:1,som:p.som,efx:p.efx,mus:p.mus,vib:p.vib,lamp:5,cnt:{}},x); // do começo, com os sons do jeito que estavam
    // vai abrir com o progresso de outra conta no lugar: troca aqui mesmo, sem precisar de internet
    async function gaveta(){
      const u=CONTA.user;if(!u)return;
      const dono=await donoDe(u.uid),r=await nativo('Solo','estado',{conta:dono}),p=lido(r.progresso);
      if(!r.guarda||!p||!p.cnt||!p.conta||p.conta===dono)return;
      const novo=Object.assign(lido(r.arquivo)||limpo(p),{conta:dono});
      if((await nativo('Solo','guarda',{antes:r.progresso,novo:JSON.stringify(novo),arquiva:p.conta})).ok)pinta(novo);
    }
    // a pessoa tocou em "Sair da conta": o progresso fica guardado para ela e o modo solo recomeça do zero para quem ficar. Só aqui:
    // estar sem conta porque a internet caiu ou o app acabou de abrir não mexe em nada
    async function sai(uid){
      const dono=await donoDe(uid);
      for(let i=0;i<3;i++){
        const r=await nativo('Solo','estado',{conta:dono}),p=lido(r.progresso);
        if(!r.guarda||!p||!p.cnt||(!p.conta&&r.arquivo))return false; // os dois ainda não foram juntados: deixa como está, para não perder nenhum
        const novo=limpo(p),ok=await nativo('Solo','guarda',{antes:r.progresso,novo:JSON.stringify(novo),arquiva:p.conta||dono});
        if(ok.ok){pinta(novo);return true}
        if(ok.aberto)return false;
      }
      return false;
    }
    // dias seguidos: vale a fase do dia ou o Desafio; a cada 7, uma lâmpada reserva, que cobre um dia perdido (igual a seguidos() em solo/jogo.js do app)
    const seguidos=(l,hoje)=>{const tem=new Set(l);let seq=0,res=0;if(l.length)for(let t=Date.parse(l[0]);;t+=864e5){const d=new Date(t).toISOString().slice(0,10);if(d>hoje)break;if(tem.has(d)){if(++seq%7===0)res=Math.min(2,res+1)}else if(d<hoje){if(res)res--;else seq=0}}return seq};
    const pinta=p=>{p=p||{};const antes=SOLO_AP&&SOLO_AP.k,dd=p.dd||{},hoje=diaBrasilia(),dias=[...new Set([...Object.keys(dd),...(p.dsf||[])])].sort(),seq=seguidos(dias,hoje),hj=dias.includes(hoje),pr=!!p.pr&&!Object.values(p.ent||{}).includes(hoje),k=JSON.stringify([p.est,p.nc,seq,hj,dd[hoje],!!p.cnt,pr]); // pr: o prêmio de hoje ainda espera (app 1.13 em diante)
      SOLO_AP={est:p.est||[],nc:p.nc||1,dia:!!p.cnt,seq,hj,fez:!!dd[hoje],pr,k,abre,junta,sai};if(!MODE&&k!==antes)render()};
    // junta o progresso daqui com o da conta (api/_solo.js) e devolve ao celular. Sem conta, só conta ao modo solo os dias de Desafio.
    // O app só aceita gravar se nada mudou desde a leitura (a pessoa pode ter jogado enquanto a internet respondia).
    let indo=null;
    const junta=()=>indo||(indo=faz().catch(e=>console.warn('modo solo na conta:',e&&e.message)).finally(()=>{indo=null}));
    async function faz(vez=0){
      const u=CONTA.user,dono=u?await donoDe(u.uid):'';
      const r=await nativo('Solo','estado',{conta:dono}),p=lido(r.progresso);pinta(p);
      if(!r.guarda||(p&&!p.cnt))return; // app antigo, ou progresso antigo que o modo solo ainda vai arrumar quando abrir
      const outra=!!(u&&p&&p.conta&&p.conta!==dono),meu=outra?lido(r.arquivo):p; // o que está aqui é de outra conta: fica guardado para ela
      const gav=u&&p&&!p.conta?lido(r.arquivo):null; // jogou sem conta e voltou para ela: junta também o que estava guardado
      let novo=Object.assign({},p,meu||{});
      if(u){
        let j=await contaApi('POST',{acao:'solo',solo:meu});if(gav)j=await contaApi('POST',{acao:'solo',solo:gav});if(!CONTA.user||CONTA.user.uid!==u.uid)return;
        if(outra&&!meu)novo=limpo(p);
        Object.assign(novo,j.solo,{v:1,conta:dono,dsf:j.dsf,mis:j.mis||[],camp:j.camp||{}}); // camp: pódio do mês, que vale moedas (app 1.18 em diante); mis: dias em que fechou as três missões (app 1.15 em diante)
        if(meu){novo.tem=[...new Set([...(j.solo.tem||[]),...Object.values(meu.tem||{}),...Object.values(gav&&gav.tem||{})])];novo.rosto=j.solo.rosto||meu.rosto||gav&&gav.rosto||''} // visual comprado neste celular não some, mesmo que a conta ainda não saiba das moedas dele
      }else novo=Object.assign({v:1},p,{dsf:[...new Set([...(p&&p.dsf||[]),...Object.keys(dsfHist()).filter(d=>d>=INI)])].sort()});
      const s=JSON.stringify(novo);if(s===r.progresso||(!u&&!p&&!novo.dsf.length))return;
      const ok=await nativo('Solo','guarda',{antes:r.progresso,novo:s,arquiva:outra?p.conta:''});
      if(ok.ok)pinta(novo);else if(vez<2&&!ok.aberto)return faz(vez+1);
    }
    nativo('Solo','estado').then(r=>{pinta(lido(r.progresso));junta()}).catch(()=>{});
    for(const e of ['online','offline'])addEventListener(e,()=>{if(!MODE)render()}); // sem internet, o cartão do modo solo sobe
    C.addListener('Solo','fechou',e=>{SOLO_ABERTO=false;musAnda();junta();if(e&&e.conta){if(window.TUTORIAL)TUTORIAL.conhece();contaAbre()}}); // voltou da fase: o cartão anda e a conta guarda. "Já tenho conta": quem já conhece o jogo não vê o tutorial
  }

  // ----- faixa de idade que a Play Store informa (Idade.java, app 1.20 em diante): só fecha o chat de menor, nunca abre. Quem pede é a sala, onde o chat existe -----
  if(C.isPluginAvailable('Idade'))LOJA_PEDE=()=>nativo('Idade','ve');

  // ----- widget da tela inicial (WidgetDesafio.java, app 1.16 em diante): daqui vão os dias do Desafio; quem conta o dia de hoje é o próprio widget -----
  if(C.isPluginAvailable('Widget')){
    let foi='';
    const ve=async()=>{const r=await nativo('Widget','estado'),novo=r.tem&&!WID_AP.tem&&WID_AP.pediu;WID_AP.tem=r.tem;WID_AP.pode=r.pode;if(novo){WID_AP.pediu=false;if(INFO==='widget')infoFecha();toast('Pronto! O Pisca está na tela do seu celular.')}widPinta()};
    WID_AP={tem:true,pode:false,pediu:false,
      manda(){const dias=Object.keys(dsfHist()).sort().slice(-14),seq=dsfSeq().seq,k=seq+'|'+dias;if(k===foi)return;foi=k;nativo('Widget','guarda',{dias,seq}).catch(()=>{foi=''})},
      // o Android pergunta se pode pôr. Alguns celulares não mostram nada: aí aparece o passo a passo
      async poe(){WID_AP.pediu=true;let r={};try{r=await nativo('Widget','poe')}catch(e){}if(!r.abriu&&!WID_AP.tem)infoAbre('widget')}};
    WID_AP.manda();ve().catch(()=>{});
    C.addListener('Widget','voltou',()=>setTimeout(()=>ve().catch(()=>{}),700));
  }

  // ----- versão nova na Play Store -----
  // nova: a que já está na loja para todo mundo (só mudar DEPOIS de o Google aprovar). Quem tem uma mais velha vê o aviso, uma vez por dia.
  // minima: abaixo dela não dá para jogar sem atualizar. Só subir alguns dias depois de a nova chegar à loja:
  // a Play Store demora a mostrar a atualização em alguns celulares, e quem ainda não a vê ficaria preso.
  const LOJA={nova:'1.16',minima:'1.0',diz:'Ela traz a história inteira do Pisca, com 12 capítulos.'};
  const velha=(a,b)=>{const x=String(a).split('.'),y=b.split('.');for(let i=0;i<3;i++){const d=(+x[i]||0)-(+y[i]||0);if(d)return d<0}return false};
  const livre=()=>MODE==null&&!ROOM&&!CONVITE&&!RB&&!ESC&&!INFO&&!NOMEJ&&!MAIS&&!SALAS_ABERTO&&!CRIAR.aberto&&!(window.TUTORIAL&&TUTORIAL.aberto)&&!document.hidden&&!document.documentElement.classList.contains('escaberta')&&document.getElementById('modalfundo').style.display!=='block';
  (async()=>{
    const v=await appVersao();if(!/^\d/.test(v||'')||!velha(v,LOJA.nova))return;
    const presa=velha(v,LOJA.minima),K='arrisca-versao-aviso',hoje=()=>LOJA.nova+'|'+new Date().toDateString();
    const abre=()=>{
      if(!presa)try{if(localStorage.getItem(K)===hoje())return true}catch(e){}
      if(!livre())return false;
      try{localStorage.setItem(K,hoje())}catch(e){}
      rbAbre({t:'versao',presa,html:()=>`<div class="esccab"><div><h2 id="rbtit">${presa?'Atualize para continuar':'Tem versão nova do app'}</h2><p>${presa?'Esta versão ficou antiga.':LOJA.diz}</p></div></div>
  <div class="escmeio"><p class="rbnota">A atualização é pela Play Store, e o seu progresso continua.${presa?' Se a loja não mostrar o botão Atualizar, tente de novo mais tarde.':''}</p></div>
  <div class="rbpe"><button type="button" class="eb rbok" data-f="ok" onclick="${presa?'':'rbFecha();'}location.href='https://play.google.com/store/apps/details?id=br.com.arriscaai.app'">Atualizar</button>${presa?'':'<button type="button" class="eb rbnao" onclick="rbFecha()">Agora não</button>'}</div>`});
      return true;
    };
    setTimeout(()=>{if(abre())return;const t=setInterval(()=>{if(abre())clearInterval(t)},3000)},2500);
  })();

  // ----- abertura: some assim que o jogo aparece -----
  requestAnimationFrame(()=>setTimeout(()=>nativo('SplashScreen','hide',{fadeOutDuration:200}).catch(()=>{}),60));
})();
