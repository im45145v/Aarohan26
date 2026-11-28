import { InstallNudge } from "@/components/home/install-nudge";
import { PhaseHero } from "@/components/home/phase-hero";
import { getFestWindow } from "@/lib/clock";
import { getServerEnv } from "@/lib/env";

export default function HomePage() {
  const env = getServerEnv();
  return (
    <div className="mx-auto flex max-w-[720px] flex-col gap-6">
      <p className="text-accent text-[32px] leading-[1.5] font-extrabold tracking-[-1px]">
        {env.FEST_NAME}
      </p>
      <PhaseHero
        festName={env.FEST_NAME}
        window={getFestWindow()}
        allowMockNow={env.ALLOW_MOCK_NOW}
      />
      <InstallNudge />
    </div>
  );
}
