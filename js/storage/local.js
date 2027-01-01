// 이 기기에 저장하는 방법. 같은 모양(load, save)만 지키면 다른 저장소로 바꿀 수 있습니다.
const KEY = 'pg.save.v1';
const memory = new Map();

const read = (k) => { try { return localStorage.getItem(k); } catch { return memory.get(k) ?? null; } };
const write = (k, v) => { try { localStorage.setItem(k, v); return true; } catch { memory.set(k, v); return false; } };
export const erase = (k) => { memory.delete(k); try { localStorage.removeItem(k); } catch { /* 저장 공간을 쓸 수 없는 환경 */ } };

export const json = {
  get(k, d = null) { try { return JSON.parse(read(k)) ?? d; } catch { return d; } },
  set: (k, v) => write(k, JSON.stringify(v)),
};

export class LocalSave {
  load() { return json.get(KEY); }
  save(data) { return json.set(KEY, data); }
}
