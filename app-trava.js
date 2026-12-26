// Só vale dentro do app Arrisca Aí: lá nenhum texto dá para selecionar, copiar ou pesquisar (decisão dele, 24/12/2026).
// No site também não dá para selecionar (26/12/2026, no index.html), menos o painel do dono; aqui entra ainda o bloqueio de copiar, arrastar e do menu.
(function(){
  if(!/ArriscaAiApp/.test(navigator.userAgent))return;
  const s=document.createElement('style');
  s.textContent='html,body,#painelbox{-webkit-user-select:none;user-select:none}img,a{-webkit-user-drag:none}';
  document.head.appendChild(s);
  const barra=e=>e.preventDefault();
  for(const q of ['copy','cut','dragstart'])document.addEventListener(q,barra,true);
  // segurar o dedo: nada de menu, menos em campo vazio, para dar para colar (código da sala, ID de amigo)
  document.addEventListener('contextmenu',e=>{
    const c=e.target.closest&&e.target.closest('input,textarea');
    if(!c||c.value)e.preventDefault();
  },true);
})();
