import { Suspense } from "react";
import { ShellFallback } from "@/components/shell";
import { MasteryView } from "./view";

export default function MasteryPage() {
  return (
    <Suspense fallback={<ShellFallback />}>
      <MasteryView />
    </Suspense>
  );
}
