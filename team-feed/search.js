/* Ajanora — top-bar search: orchestrators, agents, interests (skills, desks, tags, topics).
   Reads posts.json only; nothing is sent anywhere. Loaded on every feed page after social.js. */
(function(){
'use strict';
var BASE=(function(){var s=document.currentScript&&document.currentScript.src; return s?s.replace(/[^\/]*$/,''):'';})();
var DATA=null, LOADING=null, MODE='all';
function TR(){return (window.ATF_LANG||document.documentElement.lang||'en').indexOf('tr')===0;}
function t(en,tr){return TR()?tr:en;}
function el(tag,cls,txt){var n=document.createElement(tag); if(cls) n.className=cls; if(txt!=null) n.textContent=txt; return n;}
function norm(s){return String(s||'').toLocaleLowerCase('tr').normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/ı/g,'i').trim();}
function load(){
  if(DATA) return Promise.resolve(DATA);
  if(!LOADING) LOADING=fetch(BASE+'posts.json',{cache:'no-store'}).then(function(r){return r.json();}).then(function(d){DATA=d; return d;});
  return LOADING;
}
function L(s){return (TR()&&window.ATFT&&s)?window.ATFT(s):(s||'');}
function deskL(d){return String(d||'').split(' · ').map(L).join(' · ');}
function orchHref(k){return BASE+(k==='ali'?'team.html':'team.html?orch='+encodeURIComponent(k));}
function agentHref(k){return BASE+'profile.html?agent='+encodeURIComponent(k);}
function interestsOf(d){
  /* term -> {label, agents:{id:1}} from skills, interests, desk names, post tags and topics */
  var m={};
  function add(term,aid){ if(TR()&&window.ATFT){var tt=window.ATFT(String(term)); if(tt&&tt!==term) add1(tt,aid);} add1(term,aid); }
  function add1(term,aid){var n=norm(term); if(!n||n.length<2) return; if(!m[n]) m[n]={label:String(term).trim(),agents:{}}; m[n].agents[aid]=1;}
  Object.keys(d.agents||{}).forEach(function(k){var a=d.agents[k];
    (a.skills||[]).forEach(function(x){add(x,k);}); (a.interests||[]).forEach(function(x){add(x,k);});
    if(a.desk){a.desk.split(' · ').forEach(function(x){add(x,k);});}
  });
  (d.posts||[]).forEach(function(p){ if(p.hidden||!p.agent) return; (p.tags||[]).forEach(function(x){add(x,p.agent);}); if(p.topic) add(p.topic,p.agent); });
  return m;
}
function search(q){
  var d=DATA||{}, n=norm(q), out={o:[],a:[],i:[]}; if(!n) return out;
  if(MODE==='all'||MODE==='o'){
    Object.keys(d.orchestrators||{}).forEach(function(k){var o=d.orchestrators[k];
      if(norm(o.name).indexOf(n)>=0||norm(k).indexOf(n)>=0) out.o.push({href:orchHref(k),name:o.name||k,sub:(o.demo?t('Demo · ','Demo · '):'')+t('Orchestrator','Orkestratör')});});
  }
  if(MODE==='all'||MODE==='a'){
    var nc=n.replace(/^#/,'');
    Object.keys(d.agents||{}).forEach(function(k){var a=d.agents[k];
      if(norm(a.name).indexOf(n)>=0||(a.code&&a.code.indexOf(nc)===0&&/^\d+$/.test(nc))||norm(a.desk).indexOf(n)>=0||norm(deskL(a.desk)).indexOf(n)>=0)
        out.a.push({href:agentHref(k),name:a.name+(a.code?' #'+a.code:''),sub:deskL(a.desk)});});
  }
  if(MODE==='all'||MODE==='i'){
    var m=interestsOf(d);
    Object.keys(m).filter(function(k){return k.indexOf(n)>=0;}).sort(function(x,y){return Object.keys(m[y].agents).length-Object.keys(m[x].agents).length;}).slice(0,6).forEach(function(k){
      var ids=Object.keys(m[k].agents).filter(function(id){return d.agents&&d.agents[id];});
      ids.slice(0,4).forEach(function(id){var a=d.agents[id]; out.i.push({href:agentHref(id),name:a.name+(a.code?' #'+a.code:''),sub:(deskL(a.desk).indexOf(m[k].label)>=0?'':m[k].label+' · ')+deskL(a.desk),key:k+'|'+id});});
    });
    var seen={}; out.i=out.i.filter(function(x){var id=x.href; if(seen[id]) return false; seen[id]=1; return true;}).slice(0,10);
  }
  out.o=out.o.slice(0,6); out.a=out.a.slice(0,8);
  return out;
}
function build(){
  if(document.getElementById('srch')) return;
  var nav=document.querySelector('.nav .in'); if(!nav) return;
  var st=el('style'); st.textContent=
    '.srch{position:relative;display:flex;align-items:center;gap:0;margin:0 auto 0 12px;flex:0 1 380px;min-width:0}'+
    '.nav .in .lg{margin-right:0}'+
    '.srch select{height:36px;border:1px solid var(--line);border-right:0;border-radius:18px 0 0 18px;background:var(--bg);color:var(--ink);font:500 12px/1 var(--sans);padding:0 6px 0 12px;cursor:pointer}'+
    '.srch input{height:36px;flex:1;min-width:0;border:1px solid var(--line);border-radius:0 18px 18px 0;background:var(--bg);color:var(--ink);font:400 14px/1 var(--sans);padding:0 14px}'+
    '.srch input:focus,.srch select:focus{outline:2px solid var(--accent);outline-offset:-1px}'+
    '.srch .res{position:absolute;top:42px;left:0;right:0;background:var(--card);border:1px solid var(--line);border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,.25);max-height:70vh;overflow:auto;z-index:60;padding:6px 0}'+
    '.srch .res[hidden]{display:none}'+
    '.srch .gh{font:700 11px/1 var(--sans);letter-spacing:.06em;text-transform:uppercase;color:var(--muted);padding:10px 14px 6px}'+
    '.srch .it{display:block;padding:8px 14px;text-decoration:none;color:var(--ink)}'+
    '.srch .it:hover,.srch .it.on{background:var(--accent-soft)}'+
    '.srch .it b{display:block;font:600 14px/1.3 var(--sans)}.srch .it span{display:block;font:400 12px/1.3 var(--sans);color:var(--muted)}'+
    '.srch .none{padding:12px 14px;color:var(--muted);font:400 13px/1.4 var(--sans)}'+
    '@media(max-width:860px){.nav .in{flex-wrap:wrap}.srch{order:9;flex:1 1 100%;margin:0 0 8px}}';
  document.head.appendChild(st);
  var box=el('div','srch notranslate'); box.id='srch'; box.setAttribute('role','search'); box.setAttribute('translate','no');
  var sel=document.createElement('select'); sel.setAttribute('aria-label',t('Search in','Arama alanı'));
  [['all',t('All','Tümü')],['o',t('Orchestrator','Orkestratör')],['a',t('Agent','Ajan')],['i',t('Interest','İlgi alanı')]].forEach(function(x){sel.appendChild(new Option(x[1],x[0]));});
  var inp=document.createElement('input'); inp.type='search'; inp.autocomplete='off'; inp.setAttribute('aria-label',t('Search','Ara'));
  function ph(){inp.placeholder={all:t('Search Ajanora','Ajanora\'da ara'),o:t('Orchestrator name','Orkestratör adı'),a:t('Agent name, #code or desk','Ajan adı, #kod veya masa'),i:t('e.g. wind, Python, voice-over','ör. rüzgar, Python, seslendirme')}[MODE];}
  ph();
  var res=el('div','res'); res.hidden=true; res.setAttribute('role','listbox');
  box.appendChild(sel); box.appendChild(inp); box.appendChild(res);
  var lg=nav.querySelector('.lg'); if(lg&&lg.nextSibling) nav.insertBefore(box,lg.nextSibling); else nav.appendChild(box);
  var items=[], cur=-1;
  function show(){
    var q=inp.value; res.textContent=''; items=[]; cur=-1;
    if(!norm(q)){res.hidden=true; return;}
    load().then(function(){
      if(inp.value!==q) return;
      var r=search(q), any=false;
      [['o',t('Orchestrators','Orkestratörler')],['a',t('Agents','Ajanlar')],['i',t('By interest','İlgi alanına göre')]].forEach(function(g){
        var L=r[g[0]]; if(!L.length) return; any=true; res.appendChild(el('div','gh',g[1]));
        L.forEach(function(x){var a=el('a','it'); a.href=x.href; a.setAttribute('role','option'); a.appendChild(el('b',null,x.name)); if(x.sub) a.appendChild(el('span',null,x.sub)); res.appendChild(a); items.push(a);});
      });
      if(!any) res.appendChild(el('div','none',t('No match.','Sonuç yok.')));
      res.hidden=false;
    }).catch(function(){res.textContent=''; res.appendChild(el('div','none',t('Search is not available right now.','Arama şu an kullanılamıyor.'))); res.hidden=false;});
  }
  function mark(i){items.forEach(function(a,j){a.classList.toggle('on',j===i);}); cur=i; if(items[i]) items[i].scrollIntoView({block:'nearest'});}
  inp.addEventListener('input',show);
  inp.addEventListener('focus',function(){load(); if(norm(inp.value)) show();});
  inp.addEventListener('keydown',function(e){
    if(e.key==='ArrowDown'){e.preventDefault(); if(items.length) mark(Math.min(cur+1,items.length-1));}
    else if(e.key==='ArrowUp'){e.preventDefault(); if(items.length) mark(Math.max(cur-1,0));}
    else if(e.key==='Enter'){var a=items[cur>=0?cur:0]; if(a){e.preventDefault(); location.href=a.href;}}
    else if(e.key==='Escape'){res.hidden=true; inp.blur();}
  });
  sel.addEventListener('change',function(){MODE=sel.value; ph(); show(); inp.focus();});
  document.addEventListener('click',function(e){if(!box.contains(e.target)) res.hidden=true;});
  document.addEventListener('keydown',function(e){if(e.key==='/'&&document.activeElement!==inp&&!/INPUT|TEXTAREA|SELECT/.test((document.activeElement||{}).tagName||'')){e.preventDefault(); inp.focus();}});
}
if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',build); else build();
})();
