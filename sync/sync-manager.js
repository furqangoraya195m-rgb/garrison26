/* Google Apps Script sync with immediate pending upload and 5-minute downloads. */
(function () {
  'use strict';
  const ENDPOINT = 'https://script.google.com/macros/s/AKfycbywEAuoNOdalhL1zokxahfrm-Y83XYe00n67177P4xhDbmKNNAZcL0M6N_UmG8x77dhSQ/exec';
  const BATCH_SIZE = 300;
  const DOWNLOAD_INTERVAL_MS = 5 * 60 * 1000;
  let sessionToken = '';
  let currentUser = null;
  let autoTimer = null;
  let saveDebounceTimer = null;
  let syncChain = Promise.resolve();

  function notify(message, detail) {
    window.dispatchEvent(new CustomEvent('school-sync:status', {detail:{message, ...(detail||{})}}));
  }
  function endpointReady() {
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/.test(ENDPOINT)) {
      throw new Error('sync/sync-manager.js mein Apps Script Web App URL set karein.');
    }
  }
  function enqueueSync(task) {
    const run = syncChain.then(task, task);
    syncChain = run.catch(() => {});
    return run;
  }
  function parseTime(value) { const n=Date.parse(value||''); return Number.isFinite(n)?n:0; }

  function postAction(payload) {
    return new Promise((resolve, reject) => {
      const token = 'sms_' + Date.now() + '_' + Math.random().toString(36).slice(2);
      const frame = document.createElement('iframe'), form = document.createElement('form');
      frame.name = 'smsAuthFrame_' + token; frame.style.display = 'none';
      form.method = 'POST'; form.action = ENDPOINT; form.target = frame.name; form.style.display = 'none';
      const data = document.createElement('input'); data.type='hidden'; data.name='data'; data.value=JSON.stringify(payload);
      const tokenField = document.createElement('input'); tokenField.type='hidden'; tokenField.name='token'; tokenField.value=token;
      form.append(data, tokenField); document.body.append(frame, form);
      let finished=false; const timer=setTimeout(()=>finish(new Error('Authentication request timed out.')),30000);
      function cleanup(){window.removeEventListener('message',onMessage);clearTimeout(timer);form.remove();frame.remove();}
      function finish(err,result){if(finished)return;finished=true;cleanup();if(err)reject(err);else resolve(result);}
      function onMessage(event){if(!event.data||event.data.type!=='school-sms-sync'||event.data.token!==token)return;const r=event.data.result;if(!r||!r.ok)finish(new Error(r&&r.error||'Request failed.'));else finish(null,r);}
      window.addEventListener('message',onMessage); try{form.submit();}catch(e){finish(e);}
    });
  }

  async function login(username, pin) {
    endpointReady();
    const result = await postAction({action:'login', username, pin});
    sessionToken = result.token;
    currentUser = result;
    applyPermissions();
    startAutoSync();
    // On login, upload anything saved while offline, then refresh permitted data.
    enqueueSync(autoSyncCycle).catch(err=>notify('Automatic sync failed: '+err.message,{error:true}));
    return {username:result.username, role:result.role, permissions:result.permissions, expiresIn:result.expiresIn};
  }
  function stopAutoSync(){
    if(autoTimer){clearInterval(autoTimer);autoTimer=null;}
    if(saveDebounceTimer){clearTimeout(saveDebounceTimer);saveDebounceTimer=null;}
  }
  function logout(){stopAutoSync();sessionToken='';currentUser=null;applyPermissions();}
  function can(store, operation){
    if(!currentUser)return false;
    if(String(currentUser.role||'').toLowerCase()==='admin')return true;
    return !!(currentUser.permissions && currentUser.permissions[store] && currentUser.permissions[store][operation]);
  }
  function applyPermissions(){
    document.querySelectorAll('[data-upload-store]').forEach(b=>{b.hidden=!can(b.dataset.uploadStore,'upload');});
    document.querySelectorAll('[data-download-store]').forEach(b=>{b.hidden=!can(b.dataset.downloadStore,'download');});
  }
  function startAutoSync(){
    stopAutoSync();
    autoTimer=setInterval(()=>{
      if(!sessionToken || !navigator.onLine) return;
      enqueueSync(autoSyncCycle).catch(err=>notify('Automatic sync failed: '+err.message,{error:true}));
    }, DOWNLOAD_INTERVAL_MS);
  }
  async function autoSyncCycle(){
    if(!sessionToken || !navigator.onLine) return {skipped:true};
    const uploaded=await uploadPendingAllInternal();
    const downloaded=await downloadAllInternal();
    notify('Automatic sync complete.',{uploaded,downloaded});
    return {uploaded,downloaded};
  }

  function jsonp(params) {
    return new Promise((resolve, reject) => {
      const callback = 'smsSyncCallback_' + Date.now() + '_' + Math.floor(Math.random() * 1000000);
      const script = document.createElement('script');
      const url = new URL(ENDPOINT);
      Object.entries({...params, token:sessionToken, callback}).forEach(([k, v]) => url.searchParams.set(k, String(v)));
      let timer;
      window[callback] = data => { cleanup(); resolve(data); };
      function cleanup() { clearTimeout(timer); delete window[callback]; script.remove(); }
      script.onerror = () => { cleanup(); reject(new Error('Google Apps Script se connection nahi ho saka. URL/deployment check karein.')); };
      timer = setTimeout(() => { cleanup(); reject(new Error('Download timeout. Internet aur Apps Script deployment check karein.')); }, 45000);
      script.src = url.toString(); document.head.appendChild(script);
    });
  }

  function postBatch(store, records) {
    return new Promise((resolve, reject) => {
      const token = 'sms_' + Date.now() + '_' + Math.random().toString(36).slice(2);
      const frame = document.createElement('iframe'), form = document.createElement('form');
      const data = JSON.stringify({action:'push', store, records, token:sessionToken});
      frame.name = 'smsSyncFrame_' + token; frame.style.display = 'none';
      form.method = 'POST'; form.action = ENDPOINT; form.target = frame.name; form.style.display = 'none';
      const dataField = document.createElement('input'); dataField.type='hidden'; dataField.name='data'; dataField.value=data;
      const tokenField = document.createElement('input'); tokenField.type='hidden'; tokenField.name='token'; tokenField.value=token;
      form.append(dataField, tokenField); document.body.append(frame, form);
      let finished = false;
      const timer = setTimeout(() => finish(new Error('Upload response timeout. Apps Script deployment/permission check karein.')), 60000);
      function cleanup(){window.removeEventListener('message',onMessage);clearTimeout(timer);form.remove();frame.remove();}
      function finish(err,result){if(finished)return;finished=true;cleanup();if(err)reject(err);else resolve(result);}
      function onMessage(event){
        if(!event.data||event.data.type!=='school-sms-sync'||event.data.token!==token)return;
        const result=event.data.result;
        if(!result||!result.ok)finish(new Error((result&&result.error)||'Upload failed.'));
        else finish(null,result);
      }
      window.addEventListener('message',onMessage); try{form.submit();}catch(err){finish(err);}
    });
  }

  async function markSyncedIfUnchanged(store, sentRecords){
    for(const sent of sentRecords){
      const current=await SchoolDB.get(store,String(sent.id));
      // Never mark a newer edit as synced just because an older snapshot uploaded.
      if(current && current.updatedAt===sent.updatedAt && current._syncStatus==='pending'){
        await SchoolDB.bulkPut(store,[{...current,_syncStatus:'synced'}]);
      }
    }
  }
  function toWireRecord(record){
    return {id:String(record.id),createdAt:record.createdAt||new Date().toISOString(),
      updatedAt:record.updatedAt||record.createdAt||new Date().toISOString(),deleted:record._deleted===true,payload:record};
  }
  async function uploadRecords(store, records){
    const summary={store,inserted:0,updated:0,ignored:0,submitted:0};
    for(let i=0;i<records.length;i+=BATCH_SIZE){
      const original=records.slice(i,i+BATCH_SIZE), batch=original.map(toWireRecord);
      if(!batch.length)continue;
      const result=await postBatch(store,batch);
      summary.inserted+=Number(result.inserted||0); summary.updated+=Number(result.updated||0);
      summary.ignored+=Number(result.ignored||0); summary.submitted+=batch.length;
      await markSyncedIfUnchanged(store,original);
    }
    return summary;
  }
  async function uploadStoreInternal(store, pendingOnly){
    if(!can(store,'upload'))throw new Error('Aap ko is sheet ka Upload permission nahi hai.');
    if(!SchoolDB.stores.includes(store))throw new Error('Unknown data list: '+store);
    const all=await SchoolDB.all(store);
    return uploadRecords(store,pendingOnly?all.filter(r=>r._syncStatus==='pending'):all);
  }
  async function uploadStore(store){
    endpointReady(); await SchoolDB.ready();
    return enqueueSync(()=>uploadStoreInternal(store,false));
  }
  async function uploadAllInternal(){
    const total={inserted:0,updated:0,ignored:0,submitted:0};
    for(const store of SchoolDB.stores){
      if(!can(store,'upload'))continue;
      const r=await uploadStoreInternal(store,false);
      for(const k of Object.keys(total))total[k]+=r[k]||0;
    }
    return total;
  }
  async function uploadAll(){endpointReady();await SchoolDB.ready();return enqueueSync(uploadAllInternal);}
  async function uploadPendingAllInternal(){
    const total={inserted:0,updated:0,ignored:0,submitted:0};
    for(const store of SchoolDB.stores){
      if(!can(store,'upload'))continue;
      const r=await uploadStoreInternal(store,true);
      for(const k of Object.keys(total))total[k]+=r[k]||0;
    }
    return total;
  }

  async function downloadStoreInternal(store){
    if(!can(store,'download'))throw new Error('Aap ko is sheet ka Download permission nahi hai.');
    if(!SchoolDB.stores.includes(store))throw new Error('Unknown data list: '+store);
    let received=0,updatedLocal=0,retainedLocal=0,offset=0;
    do{
      const result=await jsonp({action:'pull',store,limit:BATCH_SIZE,offset});
      if(!result||!result.ok)throw new Error((result&&result.error)||'Download failed for '+store);
      const records=result.records||[];
      for(const rec of records){
        const id=String(rec.id),local=await SchoolDB.get(store,id);
        if(rec.deleted){
          const tombstone={...(rec.payload||{}),id,createdAt:rec.createdAt||local?.createdAt,updatedAt:rec.updatedAt,_deleted:true,_syncStatus:'synced'};
          if(local&&local._syncStatus==='pending'&&parseTime(local.updatedAt)>parseTime(rec.updatedAt)){retainedLocal++;}
          else if(!local||parseTime(rec.updatedAt)>=parseTime(local.updatedAt)){await SchoolDB.bulkPut(store,[tombstone]);updatedLocal++;}
          continue;
        }
        if(!rec.payload||typeof rec.payload!=='object')continue;
        const remote={...rec.payload,id,createdAt:rec.createdAt||rec.payload.createdAt,
          updatedAt:rec.updatedAt||rec.payload.updatedAt,_syncStatus:'synced'};
        // Keep unsent local work safe; remote records only replace synced/older local data.
        if(local&&local._syncStatus==='pending'){retainedLocal++;}
        else if(!local||parseTime(remote.updatedAt)>=parseTime(local.updatedAt)){await SchoolDB.bulkPut(store,[remote]);updatedLocal++;}
        else retainedLocal++;
        received++;
      }
      offset=Number(result.nextOffset||(offset+records.length));
      if(!result.hasMore||records.length===0)break;
    }while(true);
    return {store,received,updatedLocal,retainedLocal};
  }
  async function downloadStore(store){endpointReady();await SchoolDB.ready();return enqueueSync(()=>downloadStoreInternal(store));}
  async function downloadAllInternal(){
    const total={received:0,updatedLocal:0,retainedLocal:0};
    for(const store of SchoolDB.stores){
      if(!can(store,'download'))continue;
      const r=await downloadStoreInternal(store);
      total.received+=r.received;total.updatedLocal+=r.updatedLocal;total.retainedLocal+=r.retainedLocal;
    }
    return total;
  }
  async function downloadAll(){endpointReady();await SchoolDB.ready();return enqueueSync(downloadAllInternal);}

  // Every successful SchoolDB.save() emits this event after IndexedDB commits.
  window.addEventListener('schooldb:saved',event=>{
    if(!event.detail||!event.detail.store)return;
    if(saveDebounceTimer)clearTimeout(saveDebounceTimer);
    saveDebounceTimer=setTimeout(()=>{
      saveDebounceTimer=null;
      if(!sessionToken||!navigator.onLine)return;
      enqueueSync(()=>uploadStoreInternal(event.detail.store,true))
        .then(r=>{if(r.submitted)notify('New entry uploaded.',r);})
        .catch(err=>notify('Entry local database mein محفوظ ہے؛ upload baad mein retry hoga: '+err.message,{error:true}));
    },150);
  });
  window.addEventListener('online',()=>{
    if(!sessionToken)return;
    enqueueSync(autoSyncCycle).catch(err=>notify('Connection wapas aaya, lekin sync fail hua: '+err.message,{error:true}));
  });

  window.SchoolCloudSync={login,logout,can,applyPermissions,uploadAll,uploadStore,downloadAll,downloadStore,
    uploadPendingAll:()=>enqueueSync(uploadPendingAllInternal),startAutoSync};
})();
