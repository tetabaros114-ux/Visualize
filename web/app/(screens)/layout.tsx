import Nav from "@/components/Nav";

/* Ecranele cu meniu (camere, fan, sponsor). Widget-ul /embed/fan stă în afara grupului: fără meniu. */
export default function ScreensLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Nav />
      <div className="flex flex-1 flex-col">{children}</div>
    </>
  );
}
