var HOLD=2000,RING_DELAY=300;
var TY={pdf:['PDF','file-type-pdf','#E24B4A'],doc:['Word','file-type-doc','#378ADD'],xls:['Excel','file-spreadsheet','#1D9E75'],ppt:['Slides','presentation','#D85A30'],txt:['Text','file-text','#888780'],csv:['CSV','file-spreadsheet','#1D9E75']};
var COLORS=[['Sage','#5E7F5A'],['Ocean','#3E6D8F'],['Plum','#7A5575'],['Amber','#9A6A1B'],['Rose','#A34A5C'],['Slate','#5A6270']];
var ICONS=['folder','book','music','plane','camera','code','shopping-cart','palette','barbell','bulb','paw','gift','heart','star','home','car','coffee','world'];
var FT={doc:['Word document','file-type-doc','.docx'],xls:['Spreadsheet','file-spreadsheet','.xlsx'],ppt:['Presentation','presentation','.pptx'],txt:['Text note','file-text','.txt']};
var cats=[{id:'c1',name:'Study',icon:'school',bg:'var(--bg-accent)',fg:'var(--text-accent)',children:[]},{id:'c2',name:'Work',icon:'briefcase',bg:'var(--bg-pro)',fg:'var(--text-pro)',children:[]},{id:'c3',name:'Family',icon:'users',bg:'var(--bg-warning)',fg:'var(--text-warning)',children:[]},{id:'c4',name:'Health',icon:'heartbeat',bg:'var(--bg-danger)',fg:'var(--text-danger)',children:[]},{id:'c5',name:'Finance',icon:'wallet',bg:'var(--bg-success)',fg:'var(--text-success)',children:[]}];
var files=[];
var tab='home',path=[],sel={},selMode=false,sheet=null,hideOrg=false,q='',clip=null,lastTrash=null,drawer=false,impSel={},newName='',ci=0,ni=0,newType='doc',renameId=null,nid=0,aq='';
function mix(h){return h+'38';}
function fileById(id){return files.filter(function(f){return f.id===id;})[0];}
function cur(){return path[path.length-1];}
function selCount(){return Object.keys(sel).length;}
function selecting(){return selMode||selCount()>0;}
function exitSel(){sel={};selMode=false;}
function live(n){return n.children.filter(function(c){return c.type!=='file'||!fileById(c.id).trashed;});}
function dests(){var out=[];function walk(list,prefix,depth,pth){list.forEach(function(n){if(n.type==='file')return;var label=prefix?prefix+' / '+n.name:n.name,p=pth.concat([n]);out.push({node:n,label:label,depth:depth,path:p});walk(n.children,label,depth+1,p);});}walk(cats,'',0,[]);return out;}
function locate(id,arr,parent){arr=arr||cats;for(var i=0;i<arr.length;i++){var n=arr[i];if(n.id===id)return {arr:arr,idx:i,parent:parent||null,node:n};if(n.children){var r=locate(id,n.children,n);if(r)return r;}}return null;}
function fileWhere(id){var l=locate(id);if(!l||!l.parent)return '';var d=dests().filter(function(x){return x.node===l.parent;})[0];return d?d.label:'';}
function inside(node,target){if(node===target)return true;return (node.children||[]).some(function(c){return c.type!=='file'&&inside(c,target);});}
function uniq(dest,name,isFile){var names=live(dest).map(function(c){return c.type==='file'?fileById(c.id).name:c.name;});if(names.indexOf(name)<0)return name;var dot=isFile?name.lastIndexOf('.'):-1,base=dot>0?name.slice(0,dot):name,ext=dot>0?name.slice(dot):'',cand=base+' - Copy'+ext,i=2;while(names.indexOf(cand)>-1){cand=base+' - Copy ('+i+')'+ext;i++;}return cand;}
function newFile(name,t,loc,from){var f={id:'x'+(++nid),name:name,t:t,loc:loc||'Created in app',size:from?from.size:'1 KB',date:'Today'};if(from&&DOCS[from.id])DOCS[f.id]=DOCS[from.id];files.push(f);return f;}
/* Real device file import. Opens the phone/browser file picker, reads each chosen
   file, parses it into the DOCS structure, and adds it to the GLOBAL "All documents"
   pool — NOT to any folder. Files always appear in All documents; organizing them
   into classifications/folders is a separate, optional move action (see transfer()).
   This matches how a real file manager works: importing a file makes it available
   everywhere; filing it is a later choice.

   Supported formats (parsers.js, loaded before org.js):
     .txt .csv .md .json .log  -> parseTextDoc (plain text, inline)
     .pdf                      -> Parsers.parsePdf (pdf.js, real text layer)
     .docx                     -> Parsers.parseDocx (fflate unzip + XML)
     .xlsx                     -> Parsers.parseXlsx
     .pptx                     -> Parsers.parsePptx
   Legacy .doc/.xls/.ppt (pre-2007 binary) fall back to a labeled note. */

// Parse a single File into a DOCS object (Promise). Shared by importRealFiles
// and scanFolder so both code paths stay in sync.
function parseFileIntoDocs(file){
  var name=file.name;
  var ext=name.toLowerCase().split('.').pop();
  if(ext==='txt'||ext==='csv'||ext==='md'||ext==='markdown'||ext==='json'||ext==='log'){
    return new Promise(function(res,rej){
      var r=new FileReader();
      r.onload=function(){ try{ res(parseTextDoc(name,r.result)); }catch(e){ rej(e); } };
      r.onerror=function(){ rej(r.error||new Error('read error')); };
      r.readAsText(file);
    });
  }
  var P=window.Parsers;
  if(!P) return Promise.resolve({noun:'file',units:[{label:name,blocks:[['h',name],['p','Imported from your device ('+realSize(file.size)+').']]}]});
  if(ext==='pdf') return P.parsePdf(file);
  if(ext==='docx') return P.parseDocx(file);
  if(ext==='xlsx') return P.parseXlsx(file);
  if(ext==='pptx') return P.parsePptx(file);
  // Legacy binary office formats (.doc/.xls/.ppt) or unsupported extensions.
  return Promise.resolve(P.failDocs(name,
    'This older '+ext.toUpperCase()+' format is not read in full yet. Save it as .'+(ext==='doc'?'docx':ext==='xls'?'xlsx':'pptx')+' to read its text.'));
}

// Add a parsed File to the global pool (no folder binding). Returns the new file
// record. Used by both the picker import and the folder scan.
function addImportedFile(file){
  var name=file.name;
  var t=detectType(name);
  return newFile(name,t,'Imported',realSize(file.size));
}

function importRealFiles(){
  var inp=document.createElement('input');
  inp.type='file';
  inp.multiple=true;
  inp.accept='.txt,.csv,.md,.markdown,.json,.log,.pdf,.docx,.doc,.xlsx,.xls,.pptx,.ppt,text/plain,text/csv,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.presentationml.presentation';
  inp.onchange=function(){
    var list=[].slice.call(inp.files);
    if(!list.length)return;
    runImport(list, false);
  };
  inp.click();
}

// Scan a whole folder from the device (File System Access API, Chromium 86+).
// Walks every readable file under the picked directory and imports the supported
// ones into the global pool. Falls back to the multi-file picker on browsers that
// don't support showDirectoryPicker (Safari, older WebViews) so the feature still
// works there, just one selection at a time.
function scanFolder(){
  if(!window.showDirectoryPicker){ importRealFiles(); return; }
  window.showDirectoryPicker().then(function(dir){
    var found=[];
    var exts=['txt','csv','md','markdown','json','log','pdf','docx','doc','xlsx','xls','pptx','ppt'];
    function walk(d){
      var vals=[];
      // AsyncIterator shim: some implementations expose values(), others need
      // a for-await-of we can't rely on in older engines. Try .values() first.
      try{
        var it=d.values();
        var p=Promise.resolve();
        var step;
        step=function(){
          return it.next().then(function(r){
            if(r.done) return;
            var handle=r.value;
            vals.push(handle);
            return step();
          });
        };
        return step().then(function(){
          // recurse into subdirectories sequentially
          var chain=Promise.resolve();
          vals.forEach(function(h){
            chain=chain.then(function(){
              if(h.kind==='file'){
                return h.getFile().then(function(f){
                  var e=f.name.toLowerCase().split('.').pop();
                  if(f.size>0 && exts.indexOf(e)>-1) found.push(f);
                }).catch(function(){});
              }else if(h.kind==='directory'){
                return walk(h);
              }
            });
          });
          return chain;
        });
      }catch(e){ return Promise.resolve(); }
    }
    return walk(dir).then(function(){
      if(!found.length){ toast('No readable documents found in that folder.'); return; }
      runImport(found, true);
    });
  }).catch(function(){ /* user cancelled — silent */ });
}

// Shared worker for both import paths: parse a list of File objects, add each to
// the global pool, then render + toast. If fromScan is true, the toast mentions
// the folder scan so the user knows what happened.
function runImport(list, fromScan){
  var done=0, added=[];
  var heavy=list.some(function(f){ return /\.(pdf|docx|xlsx|pptx)$/i.test(f.name); });
  if(heavy || list.length>3) toast(fromScan?('Scanning '+list.length+' documents…'):('Reading '+list.length+' documents…'));
  list.forEach(function(file){
    var f=addImportedFile(file);
    added.push(f);
    parseFileIntoDocs(file).then(function(doc){
      DOCS[f.id]=doc;
      done++;checkAll();
    }).catch(function(){
      DOCS[f.id]=window.Parsers?window.Parsers.failDocs(file.name,'An unexpected error occurred while reading this file.'):
        {noun:'file',units:[{label:file.name,blocks:[['h',file.name],['p','Could not read this file.']]}]};
      done++;checkAll();
    });
  });
  function checkAll(){
    if(done!==list.length)return;
    sheet=null;
    render(true);
    var msg=added.length+' document'+(added.length===1?'':'s')+' imported';
    if(fromScan) msg+=' from your folder';
    toast(msg+'. Find them in All documents.');
  }
}
function detectType(name){
  var e=name.toLowerCase().split('.').pop();
  if(e==='pdf')return 'pdf';
  if(e==='docx'||e==='doc')return 'doc';
  if(e==='xlsx'||e==='xls'||e==='csv')return e==='csv'?'csv':'xls';
  if(e==='pptx'||e==='ppt')return 'ppt';
  return 'txt';
}
function realSize(bytes){
  if(bytes<1024)return bytes+' B';
  if(bytes<1024*1024)return (bytes/1024).toFixed(1)+' KB';
  return (bytes/1024/1024).toFixed(1)+' MB';
}
/* Parse a plain-text file into the DOCS structure the viewer/Dan expect.
   Splits on blank lines into units; each non-empty line becomes a block
   (heading if it is short and has no terminal punctuation, paragraph otherwise). */
function parseTextDoc(name,text){
  var units=[];
  var paras=text.replace(/\r\n/g,'\n').split(/\n\s*\n/);
  paras.forEach(function(p,idx){
    var lines=p.split('\n').filter(function(l){return l.trim().length;});
    if(!lines.length)return;
    var blocks=[];
    var first=lines[0].trim();
    var isHead=first.length<=80&&!/[.;:]$/.test(first)&&(lines.length>1||first.split(/\s+/).length<=12);
    if(isHead)blocks.push(['h',first]),lines=lines.slice(1);
    lines.forEach(function(l){
      var t=l.trim();
      if(!t)return;
      if(/^[•\-*]\s+/.test(t))blocks.push(['l',t.replace(/^[•\-*]\s+/,'')]);
      else blocks.push(['p',t]);
    });
    if(blocks.length)units.push({label:isHead?first:('Section '+(units.length+1)),blocks:blocks});
  });
  if(!units.length)units.push({label:name,blocks:[['p','(This file is empty.)']]});
  return {noun:'section',units:units};
}
function cloneNode(n){var c={type:'folder',id:'n'+(++nid),name:n.name,children:[]};n.children.forEach(function(ch){if(ch.type==='file'){var f=fileById(ch.id);if(f.trashed)return;var nf=newFile(f.name,f.t,f.loc,f);c.children.push({type:'file',id:nf.id});}else c.children.push(cloneNode(ch));});return c;}
function transfer(ids,dest0,m){var n=0,blocked=0;ids.forEach(function(id){var f=fileById(id),loc=locate(id),dest=(f&&cats.indexOf(dest0)>-1)?defFolder(dest0):dest0;
if(f){if(f.trashed)return;if(m==='cut'){if(loc)loc.arr.splice(loc.idx,1);dest.children.push({type:'file',id:id});n++;}else{var nf=newFile(uniq(dest,f.name,true),f.t,f.loc,f);dest.children.push({type:'file',id:nf.id});n++;}}
else if(loc){if(m==='cut'){if(inside(loc.node,dest)){blocked++;return;}loc.arr.splice(loc.idx,1);dest.children.push(loc.node);n++;}else{var c=cloneNode(loc.node);c.name=uniq(dest,loc.node.name,false);dest.children.push(c);n++;}}});return {n:n,blocked:blocked};}
function markTrash(node,rec){node.children.forEach(function(ch){if(ch.type==='file'){var f=fileById(ch.id);if(!f.trashed){f.trashed=true;rec.files.push(ch.id);}}else markTrash(ch,rec);});}
function deleteSel(){var rec={files:[],folders:[]};Object.keys(sel).forEach(function(id){var f=fileById(id);if(f){if(!f.trashed){f.trashed=true;rec.files.push(id);}}else{var l=locate(id);if(l&&!l.node.def){l.arr.splice(l.idx,1);rec.folders.push({node:l.node,arr:l.arr,idx:l.idx});markTrash(l.node,rec);}}});return rec;}
function visibleIds(){if(tab==='home'&&path.length)return live(cur()).map(function(c){return c.id;});if(tab==='all')return allList().map(function(f){return f.id;});if(tab==='favs')return files.filter(function(f){return f.fav&&!f.trashed;}).map(function(f){return f.id;});return [];}
function selMark(on){if(!selecting())return '';return on?'<i class="ti ti-circle-check" style="font-size:22px;color:var(--text-accent);flex-shrink:0;"></i>':'<i class="ti ti-circle" style="font-size:22px;color:var(--text-muted);flex-shrink:0;"></i>';}
function dim(id){return clip&&clip.mode==='cut'&&clip.ids.indexOf(id)>-1?0.45:1;}
function fileRow(f){var on=!!sel[f.id],w=fileWhere(f.id);return '<div data-file="'+f.id+'" style="display:flex;align-items:center;gap:12px;padding:10px 8px;border-radius:12px;background:'+(on?'var(--bg-accent)':'transparent')+';opacity:'+dim(f.id)+';user-select:none;-webkit-user-select:none;cursor:pointer;">'+tile(f.t,40)+'<div style="flex:1;min-width:0;"><div style="font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">'+esc(f.name)+'</div><div style="font-size:12px;color:var(--text-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">'+esc(f.loc)+(w?' <span style="color:var(--text-accent);">· in '+esc(w)+'</span>':'')+'</div></div>'+(f.fav?'<i class="ti ti-star" style="font-size:16px;color:var(--text-warning);"></i>':'')+selMark(on)+'</div>';}
function folderRow(n,cat){var c=live(n).length,on=!!sel[n.id],bg=cat?cat.bg:'var(--bg-accent)',fg=cat?cat.fg:'var(--text-accent)';return '<div data-folder="'+n.id+'" style="display:flex;align-items:center;gap:12px;padding:10px 8px;border-radius:12px;background:'+(on?'var(--bg-accent)':'transparent')+';opacity:'+dim(n.id)+';user-select:none;-webkit-user-select:none;cursor:pointer;"><div style="width:40px;height:40px;border-radius:12px;background:'+bg+';display:flex;align-items:center;justify-content:center;flex-shrink:0;"><i class="ti ti-folder" style="font-size:22px;color:'+fg+';"></i></div><div style="flex:1;min-width:0;"><div style="font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">'+esc(n.name)+'</div><div style="font-size:12px;color:var(--text-secondary);">'+c+' '+(c===1?'item':'items')+'</div></div>'+(selecting()?selMark(on):'<i class="ti ti-chevron-right" style="font-size:18px;color:var(--text-muted);"></i>')+'</div>';}
function emptyBox(icon,t,s){return '<div style="text-align:center;padding:56px 12px 0;"><i class="ti ti-'+icon+'" style="font-size:40px;color:var(--text-muted);"></i><p style="font-size:16px;font-weight:500;margin:12px 0 4px;">'+t+'</p><p style="font-size:13px;color:var(--text-secondary);margin:0;line-height:1.5;">'+s+'</p></div>';}
function hint(){return selecting()?'':'<p style="font-size:12px;color:var(--text-muted);margin:0 8px 6px;">Press and hold for 2 seconds to select, or tap the checkbox icon at the top. Tap a file to open it.</p>';}
function emptyFolderHtml(){return '<div style="text-align:center;padding:48px 8px 0;"><i class="ti ti-file-import" style="font-size:40px;color:var(--text-muted);"></i><p style="font-size:16px;font-weight:500;margin:10px 0 6px;">No documents yet</p><p style="font-size:13px;color:var(--text-secondary);margin:0 0 16px;line-height:1.5;">Import documents into '+esc(cur().name)+'.</p><button data-act="import">Import documents</button></div>';}
function homeHtml(){
if(tab==='home'&&!path.length){var banner='';
return '<div style="padding:4px 14px 90px;">'+banner+'<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;">'+cats.map(function(c,i){return foldCard(c,'data-act="opencat" data-i="'+i+'"',catBadge(c));}).join('')+'<div data-act="newcat" style="border:1px dashed var(--border-strong);border-radius:16px;padding:14px;height:150px;display:flex;flex-direction:column;justify-content:space-between;cursor:pointer;"><i class="ti ti-plus" style="font-size:24px;color:var(--text-secondary);"></i><span style="font-size:15px;color:var(--text-secondary);">Add category</span></div></div></div>';}
if(tab==='home'){var its=live(cur());if(path.length===1)its=its.filter(function(c){return c.type!=='file';});if(!its.length)return emptyFolderHtml();if(path.length===1)return '<div style="padding:4px 14px 90px;">'+hint()+'<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;">'+its.filter(function(c){return c.type!=='file';}).map(function(c){var on=!!sel[c.id];return foldCard(c,'data-folder="'+c.id+'"'+(on?' data-sel="1"':''),catBadge(path[0]),'opacity:'+dim(c.id)+';');}).join('')+'</div></div>';
return '<div style="padding:4px 14px 90px;">'+hint()+its.filter(function(c){return c.type!=='file';}).map(function(c){return folderRow(c,path[0]);}).join('')+its.filter(function(c){return c.type==='file';}).map(function(c){return fileRow(fileById(c.id));}).join('')+'</div>';}
if(tab==='all')return allHtml();
if(tab==='tools')return toolsHtml();
var fv=files.filter(function(f){return f.fav&&!f.trashed;});return '<div style="padding:4px 14px 90px;">'+(fv.length?fv.map(fileRow).join(''):emptyBox('star','Pin what you need','Select a file, tap More, then Add to Favorites.'))+'</div>';}
function orgTop(){var n=selCount(),base='display:flex;align-items:center;gap:12px;padding:18px 16px 8px;',selIcon=ic('checkbox','selmode');
if(selecting())return '<div style="'+base+'">'+ic('x','clear')+'<span style="font-size:18px;font-weight:500;flex:1;margin-left:4px;">'+(n?n+' selected':'Select items')+'</span><span data-act="selall" role="button" style="padding:8px 12px;border-radius:999px;font-size:12px;cursor:pointer;border:0.5px solid var(--border-strong);color:var(--text-secondary);">Select all</span></div>';
if(tab==='home'&&path.length){var crumb=path.length>1?'<div style="font-size:12px;color:var(--text-secondary);">'+esc(path.map(function(p){return p.name;}).join(' / '))+'</div>':'';return '<div style="'+base+'">'+ic('arrow-left','pathback')+'<div style="flex:1;min-width:0;margin-left:4px;"><div style="font-size:18px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">'+esc(cur().name)+'</div>'+crumb+'</div>'+selIcon+'</div>';}
if(tab==='home')return '<div style="'+base+'">'+ic('menu-2','drawer')+'<span style="font-size:18px;font-weight:500;flex:1;text-align:center;">Home</span><span style="width:36px;"></span></div>';
if(tab==='tools')return '<div style="'+base+'"><span style="font-size:18px;font-weight:500;flex:1;">Tools</span></div>';
if(tab==='all')return '<div style="'+base+'"><span style="font-size:18px;font-weight:500;flex:1;">All documents</span><i class="ti ti-folder-search" data-act="scanfolder" role="button" aria-label="Scan a folder" title="Scan a folder" style="font-size:22px;padding:6px;margin:-6px;cursor:pointer;color:var(--text-secondary);"></i><i class="ti ti-upload" data-act="import" role="button" aria-label="Import documents" title="Import documents" style="font-size:22px;padding:6px;margin:-6px;cursor:pointer;color:var(--text-secondary);"></i><span data-act="hide" style="padding:8px 12px;border-radius:999px;font-size:12px;cursor:pointer;border:0.5px solid var(--border-strong);background:'+(hideOrg?'var(--bg-accent)':'transparent')+';color:'+(hideOrg?'var(--text-accent)':'var(--text-secondary)')+';">Hide organized</span>'+selIcon+'</div>';
if(tab==='favs')return '<div style="'+base+'"><span style="font-size:18px;font-weight:500;flex:1;">Favorites</span>'+selIcon+'</div>';
return '<div style="'+base+'"><span style="font-size:18px;font-weight:500;">Search</span></div>';}
function pasteBar(){if(!clip||selecting())return '';var n=clip.ids.length,inF=tab==='home'&&path.length;return '<div style="display:flex;align-items:center;gap:8px;padding:10px 14px;border-top:0.5px solid var(--border);background:var(--bg-accent);"><i class="ti ti-'+(clip.mode==='cut'?'cut':'copy')+'" style="font-size:20px;color:var(--text-accent);"></i><span style="flex:1;font-size:13px;color:var(--text-accent);">'+n+' '+(n===1?'item':'items')+' '+(clip.mode==='cut'?'cut':'copied')+(inF?'':'. Open a folder to paste')+'</span>'+(inF?'<button data-act="paste">Paste here</button>':'')+ic('x','clearclip','color:var(--text-accent);')+'</div>';}
function navItem(a,i,l,on,d){return '<div data-act="'+a+'" '+(d||'')+' role="button" style="flex:1;display:flex;flex-direction:column;align-items:center;gap:2px;padding:8px 0 4px;min-height:44px;cursor:pointer;color:'+on+';"><i class="ti ti-'+i+'" style="font-size:22px;"></i><span style="font-size:11px;">'+l+'</span></div>';}
function orgNav(){var wrap='display:flex;justify-content:space-around;padding:6px 8px 14px;border-top:0.5px solid var(--border);';
if(selCount())return '<div style="'+wrap+'">'+navItem('cut','cut','Cut','var(--text-primary)')+navItem('copy','copy','Copy','var(--text-primary)')+navItem('del','trash','Delete','var(--text-danger)')+navItem('more','dots','More','var(--text-primary)')+'</div>';
var A='var(--text-accent)',B='var(--text-secondary)';return pasteBar()+'<div style="'+wrap+'">'+[['home','home','Home'],['all','files','All documents'],['favs','star','Favorites'],['tools','apps','Tools']].map(function(a){return navItem('tab',a[1],a[2],tab===a[0]?A:B,'data-t="'+a[0]+'"');}).join('')+'</div>';}
function sheetRow(r){return '<div data-act="'+r[2]+'" data-k="'+esc(r[3]||'')+'" role="button" style="display:flex;align-items:center;gap:14px;padding:12px 8px;min-height:44px;cursor:pointer;border-radius:12px;"><i class="ti ti-'+r[0]+'" style="font-size:22px;color:var(--text-secondary);"></i><span style="font-size:15px;">'+r[1]+'</span></div>';}
function importCands(){return files.filter(function(f){return !f.trashed&&((locate(f.id)||{}).parent!==cur());}).sort(function(a,b){return (fileWhere(a.id)?1:0)-(fileWhere(b.id)?1:0);});}
function orgSheet(){var tp='<p style="font-size:16px;font-weight:500;margin:0 0 8px;">',inner=null;
if(sheet==='create')inner=tp+'Create new</p>'+[['folder-plus','Folder','mkfolder',''],['file-type-doc','Word document','mkfile','doc'],['file-spreadsheet','Spreadsheet (Excel)','mkfile','xls'],['presentation','Presentation (PowerPoint)','mkfile','ppt'],['file-text','Text note','mkfile','txt'],['file-import','Import documents','import',''],['folder-search','Scan a folder','scanfolder','']].map(sheetRow).join('');
else if(sheet==='ctx'){var r=[['folder-plus','New folder','mkfolder',''],['file-plus','New document…','plus',''],['file-import','Import documents','import',''],['folder-search','Scan a folder','scanfolder','']];if(clip)r.push(['clipboard','Paste here','paste','']);if(live(cur()).length)r.push(['checks','Select all','selall','']);inner=tp+'Options</p>'+r.map(sheetRow).join('');}
else if(sheet==='ctxroot')inner=tp+'Options</p>'+[['plus','New category','newcat',''],['settings','Settings','gear','']].map(sheetRow).join('');
else if(sheet==='import'){var k=Object.keys(impSel).length;inner=tp+'Import documents</p><p style="font-size:12px;color:var(--text-secondary);margin:0 0 8px;">Importing moves a file into '+esc(cur().name)+'.</p><input id="impq" type="text" placeholder="Search by document name" value="'+esc(iq)+'" style="width:100%;margin:0 0 8px;"><div id="implist">'+impListHtml()+'</div>'+'<div class="stick" style="position:sticky;bottom:0;background:var(--surface-2);padding:12px 0 16px;display:flex;gap:8px;"><button data-act="closesheet" style="flex:1;">Cancel</button><button data-act="doimport" style="flex:1;" '+(k?'':'disabled')+'>'+(k?'Import '+k:'Import')+'</button></div>';}
else if(sheet==='more'){var ids=Object.keys(sel),hasFile=ids.some(function(id){return fileById(id);}),allFav=ids.filter(function(id){return fileById(id);}).every(function(id){return fileById(id).fav;}),rows=[['folder-share','Move to…','move',''],['share','Share…','selshare','']];if(ids.length===1)rows.push(['pencil','Rename','rename','']);if(ids.length===1&&hasFile)rows.push(['file-text','Print','selprint','']);if(hasFile)rows.push(['star',allFav?'Remove from Favorites':'Add to Favorites','fav','']);rows.push(['checks','Select all','selall','']);inner=tp+ids.length+' selected</p>'+rows.map(sheetRow).join('');}
else if(sheet==='move')inner=tp+'Move to…</p>'+dests().map(function(d,i){if(d.path.some(function(p){return sel[p.id];}))return '';return '<div data-act="dest" data-i="'+i+'" style="display:flex;align-items:center;gap:10px;padding:10px 8px 10px '+(8+d.depth*16)+'px;cursor:pointer;border-radius:12px;"><i class="ti ti-folder" style="font-size:20px;color:var(--text-secondary);"></i><span style="font-size:14px;">'+esc(d.node.name)+'</span></div>';}).join('');
else if(sheet==='pick'){var vb=pk.mode==='cut'?'Move':'Copy',pr='display:flex;align-items:center;gap:12px;padding:12px 8px;min-height:44px;cursor:pointer;border-radius:12px;',nn=Object.keys(sel).length;
if(!pk.cat)inner=tp+vb+' '+items(nn).replace('item','document')+' to…</p><p style="font-size:12px;color:var(--text-secondary);margin:0 0 6px;">Choose a category</p>'+cats.map(function(c,i){var fc=c.children.filter(function(x){return x.type!=='file';}).length;return '<div data-act="pickcat" data-i="'+i+'" role="button" style="'+pr+'"><div style="width:36px;height:36px;border-radius:12px;background:'+c.bg+';display:flex;align-items:center;justify-content:center;"><i class="ti ti-'+c.icon+'" style="font-size:20px;color:'+c.fg+';"></i></div><span style="flex:1;font-size:15px;">'+esc(c.name)+'</span><span style="font-size:12px;color:var(--text-secondary);">'+items(fc).replace('item','folder')+'</span><i class="ti ti-chevron-right" style="font-size:16px;color:var(--text-muted);"></i></div>';}).join('');
else inner='<div data-act="pickback" role="button" style="'+pr+'margin-bottom:4px;"><i class="ti ti-arrow-left" style="font-size:20px;"></i><span style="font-size:16px;font-weight:500;">'+esc(pk.cat.name)+'</span></div><p style="font-size:12px;color:var(--text-secondary);margin:0 8px 6px;">'+vb+' into which folder?</p>'+dests().map(function(x,i){if(x.path[0]!==pk.cat||x.node===pk.cat)return '';return '<div data-act="pickdest" data-i="'+i+'" role="button" style="'+pr+'padding-left:'+(8+(x.depth-1)*16)+'px;"><i class="ti ti-folder" style="font-size:20px;color:var(--text-secondary);"></i><span style="font-size:14px;flex:1;">'+esc(x.node.name)+'</span>'+(x.node.def?'<span style="font-size:11px;color:var(--text-muted);">Default</span>':'')+'</div>';}).join('');}
else if(sheet==='newcat'){var hex=COLORS[ci][1],lb='font-size:12px;color:var(--text-secondary);margin:8px 0 6px;';inner=tp+'New category</p><div style="display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:16px;background:'+mix(hex)+';margin-bottom:12px;"><i class="ti ti-'+ICONS[ni]+'" style="font-size:24px;color:'+hex+';"></i><span id="pvName" style="font-size:15px;font-weight:500;color:'+hex+';">'+(esc(newName)||'Category name')+'</span></div><input id="nameInput" type="text" maxlength="30" placeholder="Hobbies" value="'+esc(newName)+'" style="width:100%;"><p id="err" style="font-size:13px;color:var(--text-danger);margin:6px 0 0;min-height:18px;"></p><p style="'+lb+'">Color</p><div style="display:grid;grid-template-columns:repeat(6,1fr);gap:6px;justify-items:center;">'+COLORS.map(function(c,i){return '<div data-act="pickcolor" data-i="'+i+'" role="button" style="width:36px;height:36px;border-radius:50%;background:'+c[1]+';border:2px solid '+(i===ci?'var(--text-primary)':'transparent')+';cursor:pointer;display:flex;align-items:center;justify-content:center;">'+(i===ci?'<i class="ti ti-check" style="font-size:18px;color:#fff;"></i>':'')+'</div>';}).join('')+'</div><p style="'+lb+'">Icon</p><div style="display:grid;grid-template-columns:repeat(6,1fr);gap:6px;">'+ICONS.map(function(n,i){var on=i===ni;return '<div data-act="pickicon" data-i="'+i+'" role="button" style="height:40px;border-radius:12px;background:'+(on?mix(hex):'var(--surface-1)')+';border:1px solid '+(on?hex:'transparent')+';display:flex;align-items:center;justify-content:center;cursor:pointer;"><i class="ti ti-'+n+'" style="font-size:20px;color:'+(on?hex:'var(--text-secondary)')+';"></i></div>';}).join('')+'</div><div class="stick" style="position:sticky;bottom:0;background:var(--surface-2);padding:12px 0 16px;margin-top:8px;display:flex;gap:8px;"><button data-act="closesheet" style="flex:1;">Cancel</button><button data-act="create" style="flex:1;">Create</button></div>';}
else if(sheet==='newfolder'||sheet==='rename'||sheet==='newfile'){var rn=sheet==='rename',nf=sheet==='newfile';inner=tp+(rn?'Rename':(nf?'New '+FT[newType][0]:'New folder'))+'</p><input id="nameInput" type="text" maxlength="60" placeholder="'+(nf?'Untitled':'GST 112')+'" value="'+esc(newName)+'" style="width:100%;"><p id="err" style="font-size:13px;color:var(--text-danger);margin:6px 0 0;min-height:18px;"></p><div style="display:flex;gap:8px;margin-top:8px;"><button data-act="closesheet" style="flex:1;">Cancel</button><button data-act="create" style="flex:1;">'+(rn?'Save':'Create')+'</button></div>';}
return inner;}
function drawerHtml(){if(!drawer)return '';var it=[['settings','Settings','gear'],['flask','Understanding Dan','golab'],['help-circle','Help','gohelp'],['','','div'],['message','Feedback & Suggestions','sfeedback'],['share','Share App','sshareapp'],['star','Rate Us','srate'],['info-circle','Privacy Policy','sprivacy']];return '<div id="dbackdrop" style="position:absolute;left:0;right:0;top:0;bottom:0;background:rgba(0,0,0,0.4);z-index:5;"><div class="sheetpanel" style="width:250px;height:100%;background:var(--surface-2);padding:28px 12px;overflow:auto;box-sizing:border-box;border-right:0.5px solid var(--border-strong);"><p style="font-size:18px;font-weight:500;margin:0 8px 16px;">Files</p>'+it.map(function(a){if(a[2]==='div')return '<div style="height:0.5px;background:var(--border-strong);margin:8px 8px;"></div>';return '<div data-act="'+a[2]+'" data-n="'+a[1]+'" role="button" style="display:flex;align-items:center;gap:14px;padding:12px 8px;border-radius:12px;min-height:44px;cursor:pointer;"><i class="ti ti-'+a[0]+'" style="font-size:22px;color:var(--text-secondary);"></i><span style="font-size:15px;">'+a[1]+'</span></div>';}).join('')+'<p style="text-align:center;font-size:12px;color:var(--text-muted);margin:16px 0 0;">Version 1.0.0</p></div></div>';}
function orgFab(){if(scr!=='home'||selecting()||sheet||drawer)return '';var bt=clip?140:84,dan=danBall(8,bt),plus=(path.length&&tab==='home')?'<div data-act="plus" role="button" aria-label="Create new" style="position:absolute;right:20px;bottom:'+(bt+60)+'px;width:44px;height:44px;border-radius:50%;background:var(--text-accent);color:var(--surface-2);display:flex;align-items:center;justify-content:center;cursor:pointer;z-index:4;"><i class="ti ti-plus" style="font-size:24px;"></i></div>':'';return plus+dan;}
function openSheetFx(t,preset){sheet=t;newName=preset||'';ci=0;ni=0;render(true);if(t==='newcat'||t==='newfolder'||t==='rename'||t==='newfile')setTimeout(function(){var i=$('nameInput');if(i){i.focus();i.select();}},50);}
function items(n){return n+(n===1?' item':' items');}
function orgAct(n,d){
if(n==='tab'){if(d.t==='home'&&tab==='home')path=[];tab=d.t;exitSel();render(false);}
else if(n==='drawer'){drawer=true;render(true);}
else if(n==='gorecent'){tab='all';render(false);}
else if(n==='opencat'){path=[cats[+d.i]];render(false);}
else if(n==='pathback'){path.pop();render(false);}
else if(n==='clear'){exitSel();render(true);}
else if(n==='selmode'){selMode=true;render(true);}
else if(n==='selall'){sheet=null;visibleIds().forEach(function(id){sel[id]=true;});render(true);}
else if(n==='plus'){if(path.length===1&&tab==='home')openSheetFx('newfolder');else{sheet='create';render(true);}}
else if(n==='mkfolder'||n==='newfolder'||n==='newcat'){openSheetFx(n==='mkfolder'?'newfolder':n);}
else if(n==='mkfile'){newType=d.k;openSheetFx('newfile','Untitled');}
else if(n==='import'){importRealFiles();return true;}
else if(n==='scanfolder'){scanFolder();return true;}
else if(n==='impick'){if(impSel[d.id])delete impSel[d.id];else impSel[d.id]=true;renderSheet();}
else if(n==='doimport'){var r=transfer(Object.keys(impSel),cur(),'cut');impSel={};sheet=null;render(true);toast(items(r.n)+' imported into '+cur().name);}
else if(n==='addone'){transfer([d.id],cur(),'cut');render(true);toast('Added to '+cur().name);}
else if(n==='closesheet'){sheet=null;render(true);}
else if(n==='pickcolor'){ci=+d.i;renderSheet();}
else if(n==='pickicon'){ni=+d.i;renderSheet();}
else if(n==='hide'){hideOrg=!hideOrg;render(true);}
else if(n==='cut'||n==='copy'){if(tab==='all'){pk={mode:n,cat:null};sheet='pick';render(true);return true;}var ids=Object.keys(sel);clip={mode:n,ids:ids};exitSel();render(true);toast(items(ids.length)+(n==='cut'?' cut':' copied')+'. Open a folder and tap Paste here');}
else if(n==='paste'){sheet=null;var r2=transfer(clip.ids,cur(),clip.mode),m=clip.mode;if(m==='cut')clip=null;render(true);toast(r2.blocked&&!r2.n?"Can't move a folder into itself":items(r2.n)+(m==='cut'?' moved here':' pasted here'));}
else if(n==='clearclip'){clip=null;render(true);}
else if(n==='more'){sheet='more';render(true);}
else if(n==='move'){sheet='move';render(true);}
else if(n==='rename'){renameId=Object.keys(sel)[0];var f0=fileById(renameId),l0=locate(renameId);openSheetFx('rename',f0?f0.name:(l0?l0.node.name:''));}
else if(n==='pickcat'){pk.cat=cats[+d.i];renderSheet();}
else if(n==='pickback'){pk.cat=null;renderSheet();}
else if(n==='pickdest'){var pt=dests()[+d.i],pr3=transfer(Object.keys(sel),pt.node,pk.mode);exitSel();sheet=null;render(true);toast(items(pr3.n).replace('item','document')+(pk.mode==='cut'?' moved to ':' copied to ')+pt.label);}
else if(n==='dest'){var t=dests()[+d.i],r3=transfer(Object.keys(sel),t.node,'cut');exitSel();sheet=null;render(true);toast(items(r3.n)+' moved to '+t.label);}
else if(n==='fav'){var i2=Object.keys(sel).filter(function(id){return fileById(id);}),all=i2.every(function(id){return fileById(id).fav;});i2.forEach(function(id){fileById(id).fav=!all;});exitSel();sheet=null;render(true);toast(all?'Removed from Favorites':'Added to Favorites');}
else if(n==='del'){lastTrash=deleteSel();exitSel();sheet=null;render(true);toast('Moved to Trash',true);}
else if(n==='undo'){if(lastTrash){lastTrash.files.forEach(function(id){fileById(id).trashed=false;});lastTrash.folders.slice().reverse().forEach(function(x){x.arr.splice(x.idx,0,x.node);});lastTrash=null;}$('toast').innerHTML='';render(true);}
else if(n==='create'){var v=newName.trim();if(!v){$('err').textContent='Enter a name first';return true;}
if(sheet==='rename'){var ff=fileById(renameId);if(ff)ff.name=v;else{var lc=locate(renameId);if(lc)lc.node.name=v;}sheet=null;exitSel();render(true);toast('Renamed');return true;}
if(sheet==='newfile'){var ext=FT[newType][2],nm=v.toLowerCase().slice(-ext.length)===ext?v:v+ext,nf=newFile(uniq(cur(),nm,true),newType,'Created in app');DOCS[nf.id]={noun:'page',units:[{label:'Page 1',blocks:[['h',v],['p','This new document is empty.']]}]};cur().children.push({type:'file',id:nf.id});sheet=null;render(true);toast(nf.name+' created');return true;}
if(sheet==='newcat'){var hx=COLORS[ci][1];cats.push({id:'c'+(++nid),name:v,icon:ICONS[ni],bg:mix(hx),fg:hx,children:[]});ensureDef(cats[cats.length-1]);}else cur().children.push({type:'folder',id:'n'+(++nid),name:v,children:[]});
var what=sheet==='newcat'?'Category':'Folder';sheet=null;render(true);toast(what+' created');}
else return false;
return true;}

function allList(){var s=aq.trim().toLowerCase();return files.filter(function(f){return !f.trashed&&(!hideOrg||!fileWhere(f.id))&&(!s||f.name.toLowerCase().indexOf(s)>-1);});}
function allResHtml(){var l=allList(),s=aq.trim();if(!l.length){
  if(s) return emptyBox('search','No document named “'+esc(s)+'”','Check the spelling or try fewer letters.');
  if(!files.length) return '<div style="text-align:center;padding:56px 12px 0;"><i class="ti ti-file-import" style="font-size:40px;color:var(--text-muted);"></i><p style="font-size:16px;font-weight:500;margin:12px 0 4px;">No documents yet</p><p style="font-size:13px;color:var(--text-secondary);margin:0 0 16px;line-height:1.5;">Import files from your device, or scan a whole folder. Imported documents always appear here in All documents — organize them into classifications later.</p><div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;"><button data-act="import">Import documents</button><button data-act="scanfolder" style="background:transparent;border:0.5px solid var(--border-strong);color:var(--text-primary);">Scan a folder</button></div></div>';
  return emptyBox('checks','All caught up','Every document is organized into a folder.');
}return '<p style="font-size:12px;color:var(--text-secondary);margin:0 8px 6px;">'+(s?items(l.length).replace('item','document')+' found':items(l.length).replace('item','document'))+'</p>'+(s?'':hint())+l.map(fileRow).join('');}
function allHtml(){return '<div style="padding:4px 14px 90px;"><input id="allq" type="text" placeholder="Search by document name" value="'+esc(aq)+'" style="width:100%;margin:4px 0 8px;"><div id="allres">'+allResHtml()+'</div></div>';}

var pk={mode:'copy',cat:null};
function ensureDef(c){if(!c.children.some(function(x){return x.def;}))c.children.unshift({type:'folder',id:'d'+(++nid),name:'General',def:true,children:[]});}
function defFolder(c){ensureDef(c);return c.children.filter(function(x){return x.def;})[0];}
cats.forEach(ensureDef);

var TOOLS=[['repeat','Convert','Word to PDF and other formats','how to convert'],['files','Merge','Combine documents into one','how to merge'],['cut','Split','Cut a document into parts','how to split'],['pencil','Sign','Add your signature','how to sign'],['file-text','Edit text','Change text in any document','how to edit']];
function toolsHtml(){return '<div style="padding:4px 14px 90px;"><p style="font-size:13px;color:var(--text-secondary);margin:4px 4px 12px;line-height:1.5;">Pick a tool. Dan will guide you through it.</p><div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">'+TOOLS.map(function(o){return '<div data-act="tryDan" data-t="'+o[3]+'" role="button" style="padding:14px 12px;border-radius:16px;border:0.5px solid var(--border-strong);cursor:pointer;min-height:96px;"><div style="width:40px;height:40px;border-radius:12px;background:var(--bg-accent);display:flex;align-items:center;justify-content:center;margin-bottom:10px;"><i class="ti ti-'+o[0]+'" style="font-size:22px;color:var(--text-accent);"></i></div><div style="font-size:15px;font-weight:500;">'+o[1]+'</div><div style="font-size:12px;color:var(--text-secondary);margin-top:2px;line-height:1.4;">'+o[2]+'</div></div>';}).join('')+'</div></div>';}

var iq='';
function impListHtml(){var s=iq.trim().toLowerCase(),cand=importCands().filter(function(f){return !s||f.name.toLowerCase().indexOf(s)>-1;});if(!cand.length)return '<p style="font-size:13px;color:var(--text-secondary);text-align:center;padding:24px 8px;">'+(s?'No document named “'+esc(iq.trim())+'”.':'No documents to import.')+'</p>';return cand.map(function(f){var on=!!impSel[f.id],w=fileWhere(f.id);return '<div data-act="impick" data-id="'+f.id+'" role="button" style="display:flex;align-items:center;gap:12px;padding:8px;border-radius:12px;cursor:pointer;background:'+(on?'var(--bg-accent)':'transparent')+';min-height:44px;">'+tile(f.t,32)+'<div style="flex:1;min-width:0;"><div style="font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">'+esc(f.name)+'</div><div style="font-size:12px;color:var(--text-secondary);">'+esc(f.loc)+(w?' · in '+esc(w):'')+'</div></div><i class="ti ti-circle'+(on?'-check':'')+'" style="font-size:22px;color:'+(on?'var(--text-accent)':'var(--text-muted)')+';"></i></div>';}).join('');}

cats.forEach(function(c,i){var h=COLORS[i%COLORS.length][1];c.fg=h;c.bg=mix(h);});

/* Folder cards (Icon Folder skill): classifications and folders show the file types inside, fanned out of the folder */
function nodeFiles(n){var out=[];(n.children||[]).forEach(function(c){if(c.type==='file'){var f=fileById(c.id);if(f&&!f.trashed)out.push(f);}else out=out.concat(nodeFiles(c));});return out;}
function foldCard(n,attrs,badge,style){var fl=nodeFiles(n),ic=fl.slice(0,3).map(function(f){var ty=TY[f.t]||TY.txt;return {label:f.name,html:'<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:'+ty[2]+'2E;color:'+ty[2]+';"><i class="ti ti-'+ty[1]+'" style="font-size:calc(var(--if-tile,48px)*.52);"></i></div>'};});
 return IconFolder.html({title:n.name,meta:fl.length+(fl.length===1?' document':' documents'),icons:ic,attrs:attrs,badge:badge,style:'height:150px;'+(style||'')});}
function catBadge(c){return '<span class="ifold-badge" style="background:'+c.bg+';color:'+c.fg+';"><i class="ti ti-'+c.icon+'" style="font-size:18px;"></i></span>';}
/* Empty by default: the user imports their own documents via the real file picker
   (see importRealFiles). No demo content is shown on first launch. */
