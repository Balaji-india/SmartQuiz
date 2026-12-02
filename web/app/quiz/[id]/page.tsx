import { Suspense } from "react";
import { ShellFallback } from "@/components/shell";
import { QuizView } from "./view";

export default function QuizPage() {
  return (
    <Suspense fallback={<ShellFallback />}>
      <QuizView />
    </Suspense>
  );
}
