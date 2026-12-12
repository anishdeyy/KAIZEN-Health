import { UserSessionProvider } from "@/components/UserSessionProvider";

export default function AuthenticatedAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <UserSessionProvider>{children}</UserSessionProvider>;
}
