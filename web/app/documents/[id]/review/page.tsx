import { Suspense } from "react";
import { ShellFallback } from "@/components/shell";
import { ReviewView } from "./view";

export default function ReviewPage() {
  return (
    <Suspense fallback={<ShellFallback />}>
      <ReviewView />
    </Suspense>
  );
}
