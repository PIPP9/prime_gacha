// 저장을 한곳에서 맡는 관리자. 게임은 save()만 부르고, 어디에 저장하는지는 모릅니다.
import { LocalSave } from './local.js';
import { repair, fresh } from '../core/store.js';

const DELAY = 4000;

export class Keeper {
  constructor(cloud, { local = new LocalSave(), onconflict = async () => 'account' } = {}) {
    this.local = local;
    this.cloud = cloud;
    this.onconflict = onconflict;
    this.status = 'local';
  }

  load() { return repair(this.local.load()) || fresh(); }

  save(data) {
    this.local.save(data);
    this.latest = data;
    if (!this.linked) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), DELAY);
  }

  /** 로그인한 뒤 이 기기와 계정의 기록을 맞춥니다. 둘 다 있으면 사람에게 고르게 합니다. */
  async link(store) {
    const remote = repair(await this.cloud.pull());
    const here = store.s;
    this.linked = true;
    this.store = store;
    if (!remote) { this.latest = here; await this.flush(); return; }
    if (here.pulls === 0 || (remote.created === here.created && remote.rev >= here.rev)) { store.replace(remote); return; }
    if (remote.created === here.created) { this.latest = here; await this.flush(); return; }
    const pick = await this.onconflict({ device: here, account: remote });
    if (pick === 'account') store.replace(remote); else { this.latest = here; await this.flush(); }
  }

  unlink() { this.linked = false; clearTimeout(this.timer); }

  async flush() {
    if (!this.linked || !this.latest || this.sending) return;
    this.sending = true;
    const data = this.latest;
    try {
      const r = await this.cloud.push(data);
      if (r.conflict) {
        const other = repair(r.conflict);
        const pick = other ? await this.onconflict({ device: data, account: other }) : 'device';
        if (pick === 'account') this.store.replace(other); else await this.cloud.push(data);
      }
      this.status = 'saved';
    } catch { this.status = 'offline'; } finally {
      this.sending = false;
      if (this.latest !== data || this.status === 'offline') { clearTimeout(this.timer); this.timer = setTimeout(() => this.flush(), DELAY * (this.status === 'offline' ? 8 : 1)); }
    }
  }
}
