import { type Metadata } from "next";
import { MainNav } from "@/components/main-nav";
import { ChangesView } from "./changes-view";

export const metadata: Metadata = {
  title: "Changes",
};

export default function ChangesPage() {
  return (
    <div className="flex h-full flex-col">
      <MainNav />
      <main
        data-changes-ui
        className="min-h-0 flex-1 overflow-y-auto px-4 pt-18 pb-16 sm:px-8 sm:pt-22 sm:pb-32"
      >
        <div className="mx-auto flex w-full max-w-400 flex-col gap-10 lg:gap-16">
          <ChangesView />
        </div>
      </main>
    </div>
  );
}
