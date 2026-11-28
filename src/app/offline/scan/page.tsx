import { OfflineScannerShell } from "@/components/checkin/offline-scanner-shell";

export const metadata = { title: "Offline check-in scanner" };

export default function OfflineScanPage() {
  return (
    <main className="mx-auto min-h-dvh max-w-[760px] px-4 py-6">
      <h1 className="mb-1 text-xl font-bold">Offline check-in scanner</h1>
      <p className="text-muted mb-4 text-sm">
        This shell contains no attendee data. It reads only the scanner manifest saved on this device.
      </p>
      <OfflineScannerShell />
    </main>
  );
}
