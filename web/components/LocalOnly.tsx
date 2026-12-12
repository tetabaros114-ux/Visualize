"use client";

import { useSyncExternalStore } from "react";

/* Unele pagini (/camere, /tools) merg doar de pe calculatorul VISUALIZE sau din rețeaua lui, nu și
   prin link-ul public (vezi proxy.ts). Linkurile spre ele se arată doar când site-ul e deschis
   local, ca juriul să nu dea peste o pagină refuzată. Pe server și la primul desen: ascuns. */
const LOCAL_HOST = /^(localhost|127(\.\d{1,3}){3}|\[::1\]|10(\.\d{1,3}){3}|192\.168(\.\d{1,3}){2}|172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2}|.+\.local)$/;
const subscribe = () => () => {};

export function useLocalSite(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => LOCAL_HOST.test(window.location.hostname),
    () => false,
  );
}

export default function LocalOnly({ children }: { children: React.ReactNode }) {
  return useLocalSite() ? <>{children}</> : null;
}
