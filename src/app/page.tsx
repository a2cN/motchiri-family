import { DigestWarning } from "@/components/digest-warning";
import { ModuleLink } from "@/components/module-link";
import { PortalHeader, Main } from "@/components/site-header";
import { ThemeSwitch } from "@/components/theme-switch";
import { NextIcon, Pic } from "@/components/stock/icons";
import { portalModules } from "@/modules/registry";

export default function Home() {
  return (
    <div data-surface="grouped" className="flex min-h-dvh flex-1 flex-col bg-grouped">
      <PortalHeader />
      <Main>
        <DigestWarning />
        <ul className="grid gap-3">
          {portalModules.map((m) => (
            <li key={m.id}>
              <ModuleLink
                href={m.href}
                className="press flex min-h-21 items-center gap-3.5 rounded-lg bg-card px-4 text-foreground no-underline"
              >
                <Pic size="xl">{m.pic}</Pic>
                <span className="flex-1 text-lg font-strong">{m.name}</span>
                <NextIcon className="text-muted-foreground" />
              </ModuleLink>
            </li>
          ))}
        </ul>
        <ThemeSwitch />
      </Main>
    </div>
  );
}
