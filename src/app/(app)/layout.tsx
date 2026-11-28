import { AppHeader } from "@/components/shell/app-header";
import { TabBar } from "@/components/shell/tab-bar";
import { SelectionBar } from "@/components/events/selection";
import { OfflineIdentitySync } from "@/components/shell/offline-identity-sync";

// Persistent shell: header and tab bar live here so tab switches never remount them.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <OfflineIdentitySync />
      <AppHeader />
      <main
        id="main"
        className="mx-auto w-full max-w-[1312px] px-4 pt-[calc(var(--header-h)+env(safe-area-inset-top)+16px)] pb-[calc(var(--tabbar-h)+env(safe-area-inset-bottom)+24px)] lg:px-8 lg:pt-[calc(var(--nav-h)+env(safe-area-inset-top)+32px)] lg:pb-12"
      >
        {children}
      </main>
      <SelectionBar />
      <TabBar />
    </>
  );
}
