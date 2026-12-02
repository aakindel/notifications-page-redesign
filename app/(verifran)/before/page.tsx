import { type Metadata } from "next";
import { Notifications } from "./components/notifications";
import { VerifranShell } from "./components/verifran-shell";

export const metadata: Metadata = {
  title: "Before",
};

export default function BeforePage() {
  return (
    <VerifranShell>
      <Notifications />
    </VerifranShell>
  );
}
