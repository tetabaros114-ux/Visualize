"use client";

import { useSyncExternalStore } from "react";

/* Preferințe mici ale ecranului, ținute în localStorage și sincronizate între filele deschise
   (meniul strâns, sunetul la alerte, varianta culorilor de stare). Fără date de la engine. */

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function subscribe(l: () => void) {
  listeners.add(l);
  const onStorage = (e: StorageEvent) => e.key?.startsWith("vz-") && l();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", onStorage);
  };
}

function read(key: string, fallback: string) {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

export function setPref(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* fără localStorage (mod privat): rămâne doar pentru pagina asta */
  }
  emit();
}

/** [valoare, setter]; pe server și la prima randare: `fallback`. */
export function usePref(key: string, fallback: string): [string, (v: string) => void] {
  const v = useSyncExternalStore(
    subscribe,
    () => read(key, fallback),
    () => fallback,
  );
  return [v, (nv: string) => setPref(key, nv)];
}

export const PREF = {
  collapsed: "vz-ops-collapsed", // „1” = meniul din stânga strâns
  sound: "vz-ops-sound", // „1” = sunet la alertele noi
  status: "vz-ops-status", // „blue” = culorile de stare doar din albastrurile paletei
} as const;
