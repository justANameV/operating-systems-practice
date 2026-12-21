/* ========================= 存储层（localStorage + IndexedDB） ========================= */
var APP_META_KEY = 'quiz_app_meta_v1';
var IDB_NAME = 'quiz_framework_banks_v1';
var IDB_STORE = 'banks';

function lsGet(key){
  try{
    var raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  }catch(e){
    return null;
  }
}
function lsSet(key, val){
  try{
    localStorage.setItem(key, JSON.stringify(val));
    return true;
  }catch(e){
    return false;
  }
}
function lsRemove(key){
  try{
    localStorage.removeItem(key);
    return true;
  }catch(e){
    return false;
  }
}

var BankStore = (function(){
  var mem = {};
  var persistent = true;
  var dbPromise = null;

  function open(){
    if(dbPromise) return dbPromise;
    dbPromise = new Promise(function(resolve){
      if(typeof indexedDB === 'undefined'){
        persistent = false;
        resolve(null);
        return;
      }
      try{
        var req = indexedDB.open(IDB_NAME, 1);
        req.onupgradeneeded = function(ev){
          var db = ev.target.result;
          if(!db.objectStoreNames.contains(IDB_STORE)){
            db.createObjectStore(IDB_STORE, { keyPath: 'id' });
          }
        };
        req.onsuccess = function(ev){ resolve(ev.target.result); };
        req.onerror = function(){ persistent = false; resolve(null); };
        req.onblocked = function(){ persistent = false; resolve(null); };
      }catch(e){
        persistent = false;
        resolve(null);
      }
    });
    return dbPromise;
  }

  function list(){
    return open().then(function(db){
      if(!db){
        return Object.keys(mem).map(function(k){ return mem[k]; });
      }
      return new Promise(function(resolve){
        try{
          var tx = db.transaction(IDB_STORE, 'readonly');
          var req = tx.objectStore(IDB_STORE).getAll();
          req.onsuccess = function(){
            var items = Array.isArray(req.result) ? req.result : [];
            resolve(items.map(function(r){ return r && r.bundle ? r.bundle : null; }).filter(Boolean));
          };
          req.onerror = function(){ resolve([]); };
        }catch(e){
          resolve([]);
        }
      });
    });
  }

  function put(bundle){
    var id = bundle.config.id;
    mem[id] = bundle;
    return open().then(function(db){
      if(!db) return false;
      return new Promise(function(resolve){
        try{
          var tx = db.transaction(IDB_STORE, 'readwrite');
          tx.objectStore(IDB_STORE).put({ id: id, updatedAt: Date.now(), bundle: bundle });
          tx.oncomplete = function(){ resolve(true); };
          tx.onerror = function(){ persistent = false; resolve(false); };
        }catch(e){
          persistent = false;
          resolve(false);
        }
      });
    });
  }

  function remove(id){
    delete mem[id];
    return open().then(function(db){
      if(!db) return false;
      return new Promise(function(resolve){
        try{
          var tx = db.transaction(IDB_STORE, 'readwrite');
          tx.objectStore(IDB_STORE).delete(id);
          tx.oncomplete = function(){ resolve(true); };
          tx.onerror = function(){ resolve(false); };
        }catch(e){
          resolve(false);
        }
      });
    });
  }

  return {
    list: list,
    put: put,
    remove: remove,
    isPersistent: function(){ return persistent; }
  };
})();
