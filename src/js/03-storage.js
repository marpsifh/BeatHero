/* ============================================================ map storage (IndexedDB) */
const DB = {
  db: null, ready: null,
  open() {
    return new Promise((res) => {
      if (!window.indexedDB) return res(null);
      try {
        const r = indexedDB.open('beatviewer', 3);
        r.onupgradeneeded = () => {
          const d = r.result;
          if (!d.objectStoreNames.contains('maps')) d.createObjectStore('maps');
          if (!d.objectStoreNames.contains('dirs')) d.createObjectStore('dirs', { autoIncrement: true });
          if (!d.objectStoreNames.contains('files')) d.createObjectStore('files');   // copies of loaded files, for browsers that cannot remember folders
        };
        r.onsuccess = () => { this.db = r.result; this.db.onversionchange = () => { this.db.close(); this.db = null; }; this.db.onclose = () => this.reopen(); res(this.db); };   // let a newer tab upgrade
        r.onerror = () => res(null);
        r.onblocked = () => res(null);   // another tab still holds an old version open: carry on without storage instead of waiting forever
      } catch (e) { res(null); }
    });
  },
  reopen() { this.db = null; this.ready = this.open(); },   // the browser closed the connection (it does when site data is cleared)
  async all() {
    if (!this.db && this.ready) await this.ready;
    return new Promise((res) => {
      if (!this.db) return res({});
      const out = {}; let q; try { q = this.db.transaction('maps').objectStore('maps').openCursor(); } catch (e) { this.reopen(); res(out); return; }
      q.onsuccess = () => { const c = q.result; if (c) { out[c.key] = c.value; c.continue(); } else res(out); };
      q.onerror = () => res(out);
    });
  },
  async maps(again) {   // every song and clip map; null when they could not be read (which is not the same as having none)
    if (!this.db && this.ready) await this.ready;
    return new Promise((res) => {
      if (!this.db) return res(null);
      const out = {}; let tx; try { tx = this.db.transaction('maps'); } catch (e) { this.reopen(); res(again ? null : this.maps(true)); return; }
      for (const pre of ['song|', 'video|']) tx.objectStore('maps').openCursor(IDBKeyRange.bound(pre, pre + '\uffff')).onsuccess = (e) => { const c = e.target.result; if (c) { out[c.key] = c.value; c.continue(); } };
      tx.oncomplete = () => res(out); tx.onerror = tx.onabort = () => res(null);
    });
  },
  async list(pre) {   // {key: value} of the entries whose key starts with `pre`
    if (!this.db && this.ready) await this.ready;
    return new Promise((res) => {
      const out = {}; if (!this.db) return res(out);
      let q; try { q = this.db.transaction('maps').objectStore('maps').openCursor(IDBKeyRange.bound(pre, pre + '\uffff')); } catch (e) { this.reopen(); return res(out); }
      q.onsuccess = () => { const c = q.result; if (c) { out[c.key] = c.value; c.continue(); } else res(out); };
      q.onerror = () => res(out);
    });
  },
  async prefix(pre, del) {   // {n, bytes} of the entries whose key starts with `pre`; they are deleted when `del`
    if (!this.db && this.ready) await this.ready;
    return new Promise((res) => {
      const out = { n: 0, bytes: 0 };
      if (!this.db) return res(out);
      try {
        const tx = this.db.transaction('maps', del ? 'readwrite' : 'readonly'), q = tx.objectStore('maps').openCursor();
        q.onsuccess = () => { const c = q.result; if (!c) return; if (typeof c.key === 'string' && c.key.startsWith(pre)) { out.n++; out.bytes += (c.value && c.value.blob && c.value.blob.size) || 0; if (del) c.delete(); } c.continue(); };
        tx.oncomplete = () => res(out); tx.onerror = tx.onabort = () => res(out);
      } catch (e) { res(out); }
    });
  },
  async get(k, again) {
    if (!this.db && this.ready) await this.ready;
    return new Promise((res) => {
      if (!this.db) return res(null);
      let q; try { q = this.db.transaction('maps').objectStore('maps').get(k); } catch (e) { this.reopen(); res(again ? null : this.get(k, true)); return; }
      q.onsuccess = () => res(q.result || null); q.onerror = () => res(null);
    });
  },
  async put(k, v, again) {
    if (!this.db && this.ready) await this.ready;
    return new Promise((res) => {
      if (!this.db) return res(false);
      try { const tx = this.db.transaction('maps', 'readwrite'); tx.objectStore('maps').put(v, k); if (tx.commit) tx.commit();   // commit: without it a save made while the page is being left is dropped
        tx.oncomplete = () => res(true); tx.onerror = tx.onabort = () => res(false); } catch (e) { if (e.name === 'InvalidStateError' && !again) { this.reopen(); res(this.put(k, v, true)); } else res(false); }
    });
  },
  async dirs() {   // remembered folder handles: [{key, kind, handle}]
    if (!this.db && this.ready) await this.ready;
    return new Promise((res) => {
      if (!this.db || !this.db.objectStoreNames.contains('dirs')) return res([]);
      const out = []; let q; try { q = this.db.transaction('dirs').objectStore('dirs').openCursor(); } catch (e) { this.reopen(); res(out); return; }
      q.onsuccess = () => { const c = q.result; if (c) { out.push({ key: c.key, kind: c.value.kind, handle: c.value.handle, use: c.value.use }); c.continue(); } else res(out); };
      q.onerror = () => res(out);
    });
  },
  async addHandles(list) {   // [{kind, handle, use}] -> keys   (use: 'music' or 'clips', the button a folder was added with) (an already remembered handle keeps its key); null where nothing could be stored
    if (!this.db && this.ready) await this.ready;
    if (!this.db || !this.db.objectStoreNames.contains('dirs')) return list.map(() => null);
    const have = await this.dirs(), keys = list.map(() => null), fresh = [], again = [];
    for (let i = 0; i < list.length; i++) {
      const h = list[i].handle; let key = null;
      for (const d of have) { try { if (d.handle.kind === h.kind && d.handle.name === h.name && await d.handle.isSameEntry(h)) { key = d.key; const u = list[i].use; if (u && u !== d.use && (u === 'clips' || !d.use)) again.push({ key, value: { kind: d.kind, handle: d.handle, use: u } }); break; } } catch (e) {} }
      if (key == null) fresh.push(i); else keys[i] = key;
    }
    if (fresh.length || again.length) await new Promise((res) => {
      const tx = this.db.transaction('dirs', 'readwrite'), st = tx.objectStore('dirs'), rq = fresh.map((i) => st.add({ kind: list[i].kind, handle: list[i].handle, use: list[i].use }));
      for (const a of again) st.put(a.value, a.key);
      tx.oncomplete = () => { fresh.forEach((i, j) => { keys[i] = rq[j].result; }); res(); }; tx.onerror = tx.onabort = () => res();
    });
    return keys;
  },
  async addDir(kind, handle) { return (await this.addHandles([{ kind, handle }]))[0]; },
  async delDir(key) {
    if (!this.db && this.ready) await this.ready;
    return new Promise((res) => {
      if (!this.db) return res(false);
      const tx = this.db.transaction('dirs', 'readwrite'); tx.objectStore('dirs').delete(key);
      tx.oncomplete = () => res(true); tx.onerror = () => res(false);
    });
  },
  async putFile(k, v) {   // keep a copy of a loaded file; false when the browser refuses (storage full, private window)
    if (!this.db && this.ready) await this.ready;
    return new Promise((res) => {
      if (!this.db || !this.db.objectStoreNames.contains('files')) return res(false);
      try { const tx = this.db.transaction('files', 'readwrite'); tx.objectStore('files').put(v, k); tx.oncomplete = () => res(true); tx.onerror = tx.onabort = () => res(false); } catch (e) { res(false); }
    });
  },
  async allFiles() {
    if (!this.db && this.ready) await this.ready;
    return new Promise((res) => {
      if (!this.db || !this.db.objectStoreNames.contains('files')) return res([]);
      const out = [], q = this.db.transaction('files').objectStore('files').openCursor();
      q.onsuccess = () => { const c = q.result; if (c) { out.push(c.value); c.continue(); } else res(out); };
      q.onerror = () => res(out);
    });
  },
  async delFile(k) {
    if (!this.db && this.ready) await this.ready;
    return new Promise((res) => {
      if (!this.db || !this.db.objectStoreNames.contains('files')) return res(false);
      try { const tx = this.db.transaction('files', 'readwrite'); tx.objectStore('files').delete(k); tx.oncomplete = () => res(true); tx.onerror = tx.onabort = () => res(false); } catch (e) { res(false); }
    });
  },
  async del(k) {
    if (!this.db && this.ready) await this.ready;
    return new Promise((res) => {
      if (!this.db) return res(false);
      try { const tx = this.db.transaction('maps', 'readwrite'); tx.objectStore('maps').delete(k); if (tx.commit) tx.commit();
        tx.oncomplete = () => res(true); tx.onerror = tx.onabort = () => res(false); } catch (e) { res(false); }
    });
  },
};
const mapKey = (f) => 'song|' + f.name + '|' + f.size;

