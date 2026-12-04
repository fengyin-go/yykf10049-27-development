// Node 环境下的 localStorage 垫片，供本地数据层读写（纯 ESM JavaScript）。
const store = new Map()

globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => {
    store.set(key, String(value))
  },
  removeItem: (key) => {
    store.delete(key)
  },
  clear: () => store.clear(),
  key: (index) => [...store.keys()][index] ?? null,
  get length() {
    return store.size
  },
}

// 本地数据层用 typeof window 判定浏览器环境；Node 下补一个指向同一存储的 window。
globalThis.window = { localStorage: globalThis.localStorage }

