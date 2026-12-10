(() => {
  const area = (store) => ({
    async get(key) {
      const raw = store.getItem('dadeum:' + key);
      return raw === null ? {} : { [key]: JSON.parse(raw) };
    },
    async set(items) {
      for (const [k, v] of Object.entries(items)) store.setItem('dadeum:' + k, JSON.stringify(v));
    },
    async remove(key) {
      store.removeItem('dadeum:' + key);
    },
  });
  globalThis.chrome = {
    storage: { local: area(localStorage), session: area(sessionStorage), onChanged: { addListener() {}, removeListener() {} } },
    windows: { getCurrent: async () => ({ id: 1 }) },
  };
})();
