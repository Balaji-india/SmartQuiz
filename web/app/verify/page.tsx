import { Suspense } from "react";
import { ShellFallback } from "@/components/shell";
import { VerifyView } from "./view";

export default function VerifyPage() {
  return (
    <Suspense fallback={<ShellFallback />}>
      <VerifyView />
    </Suspense>
  );
}
