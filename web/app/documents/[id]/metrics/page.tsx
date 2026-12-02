import { Suspense } from "react";
import { ShellFallback } from "@/components/shell";
import { MetricsView } from "./view";

export default function MetricsPage() {
  return (
    <Suspense fallback={<ShellFallback />}>
      <MetricsView />
    </Suspense>
  );
}
