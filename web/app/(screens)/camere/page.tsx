import { redirect } from "next/navigation";

/* Pagina veche a echipei („Camere”) a fost înlocuită de /ops/camere, în platforma comună (meniul lui
   Flo): grila cu toate camerele, o cameră mare, blurul și repornirea clipului. Adresa veche duce acolo.
   Prin tunel, /camere rămâne refuzată de proxy.ts; în replay, _redirects o trimite la /ops. */
export default function CamerePage() {
  redirect("/ops/camere");
}
