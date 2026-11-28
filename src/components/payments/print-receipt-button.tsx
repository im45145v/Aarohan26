"use client";

import { Button } from "@/components/ui/button";

export function PrintReceiptButton() {
  return (
    <Button className="print:hidden" size="sm" onClick={() => window.print()}>
      Print receipt
    </Button>
  );
}
