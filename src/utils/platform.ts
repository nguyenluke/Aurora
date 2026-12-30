export function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  const uaData = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData;
  if (uaData?.platform) {
    return /mac/i.test(uaData.platform);
  }
  return /mac|iphone|ipad|ipod/i.test(navigator.platform || navigator.userAgent);
}

export function isModKey(e: KeyboardEvent | React.KeyboardEvent): boolean {
  return isMacPlatform() ? e.metaKey : e.ctrlKey;
}

export function isAnyModKey(e: KeyboardEvent | React.KeyboardEvent): boolean {
  return (e.metaKey || e.ctrlKey) && !e.altKey;
}

export function modLabel(): string {
  return isMacPlatform() ? '⌘' : 'Ctrl';
}
