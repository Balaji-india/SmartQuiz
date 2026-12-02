import { Suspense } from "react";
import { ShellFallback } from "@/components/shell";
import { DocumentView } from "./view";

export default function DocumentPage() {
  return (
    <Suspense fallback={<ShellFallback />}>
      <DocumentView />
    </Suspense>
  );
}
