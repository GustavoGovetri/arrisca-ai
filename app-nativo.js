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
    if(CHAT_OPEN)return chatFecha();
    if(aberto('bugbox'))return bugFecha();
    if(ESC||MENU_P||MAIS||SALAS_ABERTO||INFO||CRIAR.aberto||document.getElementById('modalfundo').style.display==='block'){
      document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));return}
    if(typeof VERTAB!=='undefined'&&VERTAB)return verTab(false);
    if(TAB==='hist')return setTab('jogo');
    // 2) sai de onde está; no meio do jogo, só no segundo toque
    if(CONVITE)return conviteSai();
    if(TN.on)return ['pergunta','envia','falhou','resposta'].includes(TN.fase)?duasVezes('Toque em voltar de novo para sair do treino.',tnSai):tnSai();
    if(online()&&ROOM)return duasVezes('Toque em voltar de novo para sair da sala.',leaveRoom);
    if(MODE!=null)return goHome();
    // 3) na tela inicial, o app vai para trás dos outros (continua aberto)
    nativo('App','minimizeApp').catch(()=>{});
  }
  C.addListener('App','backButton',()=>{try{volta()}catch(e){console.warn(e);nativo('App','minimizeApp').catch(()=>{})}});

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
    if(!/^(arrisca-ai|palpitao-jogo)\.vercel\.app$/.test(u.hostname))return;
    if(u.pathname+u.search===location.pathname+location.search)return; // o app abriu já nesta página
    const sala=sSala(u.searchParams.get('sala')||'');if(sala&&sala===ROOM)return;
    const vai=()=>{location.href=location.origin+u.pathname+u.search};
    if(online()&&ROOM){if(!confirm('Sair desta sala e abrir o convite?'))return;leaveRoom();vai();return}
    vai();
  });

  // ----- abertura: some assim que o jogo aparece -----
  requestAnimationFrame(()=>setTimeout(()=>nativo('SplashScreen','hide',{fadeOutDuration:200}).catch(()=>{}),60));
})();
