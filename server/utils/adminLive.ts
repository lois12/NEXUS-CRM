type AdminLiveEmit = (event: string, payload: any) => void;
type OnlineIdsGetter = () => string[];

let emitToAdmins: AdminLiveEmit | null = null;
let getOnlineIds: OnlineIdsGetter | null = null;

export function setAdminLiveBridge(emitFn: AdminLiveEmit, onlineFn: OnlineIdsGetter): void {
  emitToAdmins = emitFn;
  getOnlineIds = onlineFn;
}

export function broadcastAdminActivity(activity: Record<string, any>): void {
  try {
    emitToAdmins?.('admin:activity:new', activity);
  } catch { /* never break main flow */ }
}

export function broadcastAdminSessionEvent(payload: Record<string, any>): void {
  try {
    emitToAdmins?.('admin:sessions:changed', payload);
  } catch { /* never break main flow */ }
}

export function getLiveOnlineUserIds(): string[] {
  try {
    return getOnlineIds ? getOnlineIds() : [];
  } catch {
    return [];
  }
}
