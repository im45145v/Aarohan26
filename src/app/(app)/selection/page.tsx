import Link from "next/link";
import { SelectionList } from "@/components/events/selection";
export default function SelectionPage() {
  return (
    <div className="mx-auto max-w-[720px]">
      <h2 className="text-xl font-bold">My selection</h2>
      <p className="text-muted mt-2 text-sm">
        Your picks are saved on this device. Open an event to review and register.
      </p>
      <SelectionList />
      <Link
        className="text-accent mt-5 inline-flex min-h-11 items-center font-semibold underline"
        href="/events"
      >
        Browse events
      </Link>
    </div>
  );
}
