let loginTransitionActive = false;

export function setLoginTransitioning(active: boolean): void {
  loginTransitionActive = active;
}

export function isLoginTransitioning(): boolean {
  return loginTransitionActive;
}
