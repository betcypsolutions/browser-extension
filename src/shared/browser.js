// Firefox `browser.*`, Chrome `chrome.*` (MV3'te ikisi de promise döner).
export const api = globalThis.browser ?? globalThis.chrome;
