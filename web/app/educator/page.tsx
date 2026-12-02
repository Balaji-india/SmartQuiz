import { Suspense } from "react";
import { ShellFallback } from "@/components/shell";
import { EducatorView } from "./view";

export default function EducatorPage() {
  return (
    <Suspense fallback={<ShellFallback />}>
      <EducatorView />
    </Suspense>
  );
}
