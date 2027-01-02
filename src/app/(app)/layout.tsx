import { UserSessionProvider } from "@/components/UserSessionProvider";
import { LiveWalkProvider } from "@/components/LiveWalkProvider";

export default function AuthenticatedAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <UserSessionProvider>
      <LiveWalkProvider>{children}</LiveWalkProvider>
    </UserSessionProvider>
  );
}
