// Só vale dentro do app Arrisca Aí: lá nenhum texto dá para selecionar, copiar ou pesquisar (decisão dele, 24/12/2026).
// No site continua como sempre: só a pergunta e as alternativas não copiam.
(function(){
  if(!/ArriscaAiApp/.test(navigator.userAgent))return;
  const s=document.createElement('style');
  s.textContent='html,body{-webkit-user-select:none;user-select:none}img,a{-webkit-user-drag:none}';
  document.head.appendChild(s);
  const barra=e=>e.preventDefault();
  for(const q of ['copy','cut','dragstart'])document.addEventListener(q,barra,true);
  // segurar o dedo: nada de menu, menos em campo vazio, para dar para colar (código da sala, ID de amigo)
  document.addEventListener('contextmenu',e=>{
    const c=e.target.closest&&e.target.closest('input,textarea');
    if(!c||c.value)e.preventDefault();
  },true);
})();
