export const CRUMB_RESET_EVENT = 'nexus:crumb-reset';
export const CRUMB_DETAIL_EVENT = 'nexus:crumb-detail';

export interface CrumbDetailPayload {
  pathname: string;
  label: string | null;
}

export function dispatchCrumbReset() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(CRUMB_RESET_EVENT));
}

export function emitCrumbDetail(pathname: string, label: string | null) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<CrumbDetailPayload>(CRUMB_DETAIL_EVENT, {
    detail: { pathname, label },
  }));
}
