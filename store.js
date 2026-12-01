/* store.js — persistence for the All documents reader.
 *
 * The app keeps all state in memory (files, DOCS, cats, nid, mode, tsize,
 * fontSet). Without persistence, every imported document vanishes on restart.
 * This module:
 *   1. Loads the saved state on boot (before the splash ends).
 *   2. Wraps render() so any state change triggers a debounced save — no need
 *      to sprinkle save() calls across every action.
 *
 * Storage priority: IndexedDB (large quotas, structured) — then localStorage as
 * a fallback for restricted WebViews that disable IndexedDB but still allow
 * localStorage. If neither is available (very locked-down environments), load()
 * resolves with null and save() is a no-op, so the app still works, just
 * non-persistent. Nothing here throws into the app.
 *
 * NOTE on size: PDF/DOCX/etc. parsed text can be large. localStorage has a ~5MB
 * per-origin cap on most browsers, so heavy users will outgrow it — IndexedDB
 * (hundreds of MB) is preferred whenever it exists.
 */
(function(){
  var DB_NAME='fwd', STORE_NAME='kv', KEY='appstate', timer=null;
  var useIDB = (typeof indexedDB!=='undefined') && !!indexedDB;
  var useLS = !useIDB && (typeof localStorage!=='undefined') && !!localStorage;

  function readKey(){
    if(useIDB){
      return new Promise(function(res){
        try{
          var req=indexedDB.open(DB_NAME,1);
          req.onupgradeneeded=function(){ try{ req.result.createObjectStore(STORE_NAME); }catch(e){} };
          req.onsuccess=function(){
            var d=req.result;
            try{
              var tx=d.transaction(STORE_NAME,'readonly');
              var g=tx.objectStore(STORE_NAME).get(KEY);
              g.onsuccess=function(){ res(g.result||null); };
              g.onerror=function(){ res(null); };
            }catch(e){ res(null); }
          };
          req.onerror=function(){ res(null); };
        }catch(e){ res(null); }
      });
    }
    // localStorage fallback
    return new Promise(function(res){
      try{ var v=localStorage.getItem('fwd.'+KEY); res(v||null); }
      catch(e){ res(null); }
    });
  }

  function writeKey(v){
    if(useIDB){
      return new Promise(function(res){
        try{
          var req=indexedDB.open(DB_NAME,1);
          req.onupgradeneeded=function(){ try{ req.result.createObjectStore(STORE_NAME); }catch(e){} };
          req.onsuccess=function(){
            var d=req.result;
            try{
              var tx=d.transaction(STORE_NAME,'readwrite');
              tx.objectStore(STORE_NAME).put(v,KEY);
              tx.oncomplete=function(){ res(true); };
              tx.onerror=function(){ res(false); };
              tx.onabort=function(){ res(false); };
            }catch(e){ res(false); }
          };
          req.onerror=function(){ res(false); };
        }catch(e){ res(false); }
      });
    }
    return new Promise(function(res){
      try{ localStorage.setItem('fwd.'+KEY, v); res(true); }
      catch(e){ res(false); } // quota exceeded etc.
    });
  }

  // Build a serializable snapshot of all app state.
  function snapshot(){
    return {
      files: (typeof files!=='undefined')?files:[],
      DOCS: (typeof DOCS!=='undefined')?DOCS:{},
      cats: (typeof cats!=='undefined')?cats:[],
      nid: (typeof nid!=='number'?0:nid),
      mode: (typeof mode!=='undefined')?mode:'system',
      tsize: (typeof tsize!=='undefined')?tsize:15,
      fontSet: (typeof fontSet!=='undefined')?fontSet:'editorial'
    };
  }

  // Apply a loaded snapshot to the live globals.
  function apply(s){
    if(!s) return false;
    try{
      if(s.files && s.files.length) files=s.files;
      if(s.DOCS && typeof s.DOCS==='object') DOCS=s.DOCS;
      if(s.cats && s.cats.length) cats=s.cats;
      if(typeof s.nid==='number' && s.nid>nid) nid=s.nid;
      if(s.mode) mode=s.mode;
      if(s.tsize) tsize=s.tsize;
      if(s.fontSet) fontSet=s.fontSet;
      // Make sure every classification still has its default 'General' folder.
      if(typeof ensureDef==='function') cats.forEach(ensureDef);
      return true;
    }catch(e){ return false; }
  }

  // Debounced save. Coalesces rapid renders (typing, scrolling) into one write.
  // Suppressed until the initial load() has completed, so the boot render (which
  // shows empty state before restoration) doesn't overwrite the saved snapshot.
  var ready=false;
  function save(){
    if(!ready) return;
    clearTimeout(timer);
    timer=setTimeout(function(){
      try{ writeKey(JSON.stringify(snapshot())); }catch(e){}
    },600);
  }

  var Store={ snapshot:snapshot, apply:apply, save:save,
    load:function(){ return readKey().then(function(raw){
      var s=null;
      if(typeof raw==='string'){ try{ s=JSON.parse(raw); }catch(e){ s=null; } }
      else if(raw && typeof raw==='object'){ s=raw; }
      apply(s);
      ready=true; // allow subsequent saves
      return s;
    }).catch(function(){ ready=true; return null; }); },
    // Mark ready without loading (for environments with no storage at all).
    markReady:function(){ ready=true; }
  };
  window.Store=Store;

  // Wrap render so every state change persists. render is defined in app.js
  // (a hoisted function declaration), so it exists by the time this runs.
  if(typeof render==='function' && !render._wrapped){
    var _render=render;
    var wrapped=function(keep){ _render(keep); Store.save(); };
    wrapped._wrapped=true;
    // Preserve across any later references: reassign the global.
    /* jshint ignore:start */
    render=wrapped;
    /* jshint ignore:end */
  }
})();
