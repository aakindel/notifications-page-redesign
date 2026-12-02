import { type Metadata } from "next";
import { Notifications } from "./components/notifications/notifications";
import { VerifranShell } from "./components/shell/verifran-shell";

export const metadata: Metadata = {
  title: "After",
};

export default function AfterPage() {
  return (
    <VerifranShell>
      <Notifications />
    </VerifranShell>
  );
}
