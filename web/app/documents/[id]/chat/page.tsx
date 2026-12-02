import { Suspense } from "react";
import { ShellFallback } from "@/components/shell";
import { ChatView } from "./view";

export default function ChatPage() {
  return (
    <Suspense fallback={<ShellFallback />}>
      <ChatView />
    </Suspense>
  );
}
