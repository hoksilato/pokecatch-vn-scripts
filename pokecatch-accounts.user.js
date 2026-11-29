// ==UserScript==
// @name         PokéCatch VN – Chuyển tài khoản (thử nghiệm)
// @namespace    https://github.com/hoksilato/pokecatch-vn-scripts
// @version      0.1.1
// @updateURL    https://raw.githubusercontent.com/hoksilato/pokecatch-vn-scripts/main/pokecatch-accounts.meta.js
// @downloadURL  https://raw.githubusercontent.com/hoksilato/pokecatch-vn-scripts/main/pokecatch-accounts.user.js
// @match        https://pokecatchvn.xyz/*
// @run-at       document-start
// @sandbox      raw
// @noframes
// @grant        none
// ==/UserScript==

(() => {
  'use strict';
  const prefix = '__pcvn_accounts_v1:';
  const registry = prefix + 'names';
  const selection = prefix + 'selected';
  const local = window.localStorage;
  const session = window.sessionStorage;
  const accounts = () => JSON.parse(local.getItem(registry) || '[]');
  const id = session.getItem(selection) || '';
  const scope = id ? prefix + id + ':' : '';
  const views = new WeakMap();

  // The original account keeps the game's existing keys. Its clear() must
  // preserve every managed account, including the private selector metadata.
  function storageView(store) {
    const visible = key => scope ? key.startsWith(scope) : !key.startsWith(prefix);
    const keys = () => Object.keys(store).filter(visible).map(key => key.slice(scope.length));
    const methods = {
      key: index => keys()[Number(index)] ?? null,
      getItem: key => visible(scope + key) ? store.getItem(scope + key) : null,
      setItem(key, value) {
        if (visible(scope + key)) store.setItem(scope + key, value);
      },
      removeItem(key) {
        if (visible(scope + key)) store.removeItem(scope + key);
      },
      clear() { keys().forEach(key => store.removeItem(scope + key)); },
    };
    const view = new Proxy(Object.create(Storage.prototype), {
      get(target, key) {
        if (key === 'length') return keys().length;
        if (key in target) return Reflect.get(target, key);
        if (typeof key === 'symbol') return Reflect.get(target, key);
        return methods.getItem(key) ?? undefined;
      },
      set(target, key, value) { methods.setItem(key, value); return true; },
      deleteProperty(target, key) { methods.removeItem(key); return true; },
      ownKeys: keys,
      has(target, key) { return key in target || methods.getItem(key) !== null; },
      getOwnPropertyDescriptor(target, key) {
        const value = typeof key === 'string' ? methods.getItem(key) : null;
        if (value !== null) return { value, enumerable: true, configurable: true, writable: true };
      },
    });
    views.set(view, { methods, keys });
    return view;
  }
  if (document.readyState !== 'loading' || document.querySelector('#trainer-btn')) return;
  if (!id) {
    // Keep Chrome's actual Storage instances and its cross-tab notifications
    // for the original account. A game reset must preserve managed slots.
    const clear = Storage.prototype.clear;
    Storage.prototype.clear = function () {
      if (this !== local && this !== session) return clear.call(this);
      for (const key of Object.keys(this)) {
        if (!key.startsWith(prefix)) this.removeItem(key);
      }
    };
    window.addEventListener('storage', event => {
      if (event.key?.startsWith(prefix)) event.stopImmediatePropagation();
    }, true);
  } else {
    // Forward explicit prototype calls as well as ordinary instance calls.
    // Native Storage methods reject a Proxy as their receiver.
    for (const name of ['key', 'getItem', 'setItem', 'removeItem', 'clear']) {
      const native = Storage.prototype[name];
      Storage.prototype[name] = function (...args) {
        const view = views.get(this);
        return view ? view.methods[name](...args) : native.apply(this, args);
      };
    }
    const length = Object.getOwnPropertyDescriptor(Storage.prototype, 'length');
    Object.defineProperty(Storage.prototype, 'length', {
      ...length, get() {
        const view = views.get(this);
        return view ? view.keys().length : length.get.call(this);
      },
    });
    window.addEventListener('storage', event => event.stopImmediatePropagation(), true);
    for (const [name, store] of [['localStorage', local], ['sessionStorage', session]]) {
      Object.defineProperty(window, name, { value: storageView(store), configurable: true });
    }
  }

  function mount() {
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;bottom:8px;left:8px;z-index:2147483646';
    const root = host.attachShadow({ mode: 'closed' });
    const select = document.createElement('select');
    select.setAttribute('aria-label', 'Chuyển tài khoản PokéCatch');
    select.style.cssText = 'max-width:160px;padding:6px;color:white;background:#202437;border-radius:6px';
    function refresh() {
      select.replaceChildren(new Option('Tài khoản ban đầu', ''));
      for (const entry of accounts()) select.add(new Option(entry.name, entry.id));
      select.add(new Option('+ Thêm tài khoản', '+'));
      select.value = id;
    }
    select.onfocus = refresh;
    select.onchange = () => {
      let next = select.value;
      select.value = id;
      if (!confirm('Chỉ chuyển sau khi game đã báo lưu trực tuyến thành công. Tiếp tục?')) return;
      if (next === '+') {
        const name = prompt('Tên gợi nhớ cho tài khoản mới')?.trim();
        if (!name) return;
        const entries = accounts();
        if (entries.some(entry => entry.name === name)) return alert('Tên này đã được dùng.');
        next = crypto.randomUUID();
        local.setItem(registry, JSON.stringify([...entries, { id: next, name }]));
      }
      // Keep the current document bound to its original scope until unload,
      // including game saves dispatched by pagehide.
      session.setItem(selection, next);
      location.reload();
    };
    refresh();
    root.append(select);
    document.body.append(host);
  }
  document.addEventListener('DOMContentLoaded', mount, { once: true });
})();
