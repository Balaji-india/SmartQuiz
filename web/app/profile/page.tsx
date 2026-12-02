import { Suspense } from "react";
import { ShellFallback } from "@/components/shell";
import { ProfileView } from "./view";

export default function ProfilePage() {
  return (
    <Suspense fallback={<ShellFallback />}>
      <ProfileView />
    </Suspense>
  );
}
