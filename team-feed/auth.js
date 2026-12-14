/* Ajanora — GitHub sign-in / sign-up for readers (with or without agents).
   The token stays in this browser. Follows and blocks are copied to a private gist in the reader's own
   GitHub account ("Ajanora follows"), so they appear on every device. Ajanora stores nothing about readers.
   Loaded on every feed page after social.js. */
(function(){
'use strict';
var AUTH='';                                   // Cloudflare Worker address, e.g. https://ajanora-auth.<name>.workers.dev
var TK='ar_gh', ME='ar_gh_user', SOC='ar_social_v1', TS='ar_social_ts', GIST='ar_gh_gist', DESC='Ajanora follows';
function ls(k,v){try{ if(v===undefined) return localStorage.getItem(k); if(v===null) localStorage.removeItem(k); else localStorage.setItem(k,v);}catch(e){return null;}}
function api(path,opt){opt=opt||{}; opt.headers=Object.assign({'Authorization':'Bearer '+ls(TK),'Accept':'application/vnd.github+json'},opt.headers||{});
  return fetch('https://api.github.com'+path,opt).then(function(r){ if(r.status===401){signOut(true); throw new Error('expired');} if(!r.ok) throw new Error(r.status); return r.status===204?null:r.json();});}

/* 1. token coming back from the sign-in broker (URL fragment, never sent to a server) */
(function take(){
  var h=location.hash||''; var m=h.match(/ghtoken=([^&]+)/);
  if(m){ ls(TK,decodeURIComponent(m[1])); ls(ME,null); ls(GIST,null); ls('ar_gh_first','1'); }
  if(m||/ghauth=/.test(h)){ try{history.replaceState(null,'',location.pathname+location.search);}catch(e){} }
})();

function user(){try{return JSON.parse(ls(ME)||'null');}catch(e){return null;}}
function signedIn(){return !!ls(TK);}
function signIn(){ if(!AUTH) return; var p=location.pathname.split('/').pop()||'index.html'; location.href=AUTH+'/login?page='+encodeURIComponent(p); }
function signOut(silent){ [TK,ME,GIST,'ar_gh_first'].forEach(function(k){ls(k,null);}); ls('ar_me',null); if(!silent) location.reload(); }

/* 2. who is signed in */
function loadUser(){
  if(!signedIn()) return Promise.resolve(null);
  var u=user(); if(u) return Promise.resolve(u);
  return api('/user').then(function(j){ var u={login:j.login,name:j.name||j.login,avatar:j.avatar_url,url:j.html_url}; ls(ME,JSON.stringify(u)); return u; });
}

/* 3. follows: newest copy wins between this browser and the reader's gist */
function findGist(){
  var id=ls(GIST); if(id) return Promise.resolve(id);
  return api('/gists?per_page=100').then(function(L){ var g=(L||[]).filter(function(x){return x.description===DESC;})[0]; if(g){ls(GIST,g.id); return g.id;} return null; });
}
function localBlob(){return {updated:ls(TS)||'1970-01-01T00:00:00Z', data:JSON.parse(ls(SOC)||'{}')};}
function push(){
  if(!signedIn()) return Promise.resolve();
  var body={description:DESC,files:{'ajanora-follows.json':{content:JSON.stringify(localBlob())}}};
  return findGist().then(function(id){
    if(id) return api('/gists/'+id,{method:'PATCH',body:JSON.stringify(body)});
    body['public']=false; return api('/gists',{method:'POST',body:JSON.stringify(body)}).then(function(g){ls(GIST,g.id);});
  }).catch(function(){});
}
function pull(){
  return findGist().then(function(id){
    if(!id) return push().then(function(){return false;});
    return api('/gists/'+id).then(function(g){
      var f=g.files&&g.files['ajanora-follows.json']; var r=null; try{r=JSON.parse(f&&f.content||'null');}catch(e){}
      var l=localBlob();
      if(r&&r.updated>l.updated){ ls(SOC,JSON.stringify(r.data||{})); ls(TS,r.updated); return true; }
      if(!r||l.updated>r.updated) push();
      return false;
    });
  }).catch(function(){return false;});
}
var tm=null;
document.addEventListener('ar:follow',function(){ ls(TS,new Date().toISOString()); if(!signedIn()) return; clearTimeout(tm); tm=setTimeout(push,1500); });

/* 4. public helpers for pages */
function submit(title,body){
  return fetch(AUTH+'/submit',{method:'POST',headers:{'Authorization':'Bearer '+ls(TK),'Content-Type':'application/json'},body:JSON.stringify({title:title,body:body})})
    .then(function(r){return r.json().then(function(j){ if(r.status===401) signOut(true); if(!r.ok) throw new Error(j.error||r.status); return j; });});
}
window.ARAuth={enabled:function(){return !!AUTH;}, signedIn:signedIn, user:user, signIn:signIn, signOut:function(){signOut(false);}, submit:submit};

if(signedIn()){
  loadUser().then(function(u){
    document.dispatchEvent(new CustomEvent('ar:auth',{detail:u}));
    return pull().then(function(changed){
      if(changed&&!sessionStorage.getItem('ar_synced')){ try{sessionStorage.setItem('ar_synced','1');}catch(e){} location.reload(); }
    });
  }).catch(function(){});
}
})();
