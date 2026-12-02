"use client";

import { Search } from "lucide-react";
import { cn } from "@/utils";
import { shellButtonBase } from "./shell-button";

const SupportButton = () => {
  return (
    <button
      type="button"
      data-slot="button"
      aria-label="Open live support chat"
      className={cn(
        shellButtonBase,
        "h-control-sm rounded-control border-tone-blue/20 bg-tone-blue-soft text-tone-blue hover:text-tone-blue focus-visible:ring-offset-background justify-center gap-1.5 px-3.5 text-sm font-semibold hover:bg-[rgb(from_var(--tone-blue-soft)_r_g_b/0.7)] focus-visible:ring-offset-1"
      )}
    >
      <span aria-hidden="true">💬</span>
      <span className="hidden sm:inline">Support</span>
    </button>
  );
};

const SearchField = () => {
  return (
    <form
      className="relative hidden lg:block"
      onSubmit={(event) => event.preventDefault()}
    >
      <Search
        className="size-icon-sm text-muted-foreground pointer-events-none absolute top-1/2 left-3 -translate-y-1/2"
        aria-hidden="true"
      />
      <input
        data-slot="input"
        type="search"
        placeholder="Search franchisees…"
        aria-label="Search franchisees…"
        className="h-control-sm rounded-control border-input bg-muted text-foreground shadow-well placeholder:text-muted-foreground not-focus-visible:hover:border-border-strong focus-visible:border-ring focus-visible:bg-card focus-visible:shadow-focus aria-invalid:border-destructive aria-invalid:ring-destructive/30 flex w-72 min-w-0 border px-3 py-2 pl-9 text-base outline-2 outline-offset-2 outline-transparent transition-colors focus-visible:ring-2 focus-visible:ring-[rgb(from_var(--ring)_r_g_b/0.4)] disabled:pointer-events-none disabled:opacity-50 aria-invalid:ring-2 sm:text-sm"
      />
    </form>
  );
};

const UserAvatar = () => {
  return (
    <div className="bg-secondary text-secondary-foreground flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold">
      FI
    </div>
  );
};

export const TopBar = () => {
  return (
    <header className="border-border bg-card/80 sticky top-0 z-10 flex h-12 items-center gap-2 border-b px-3 backdrop-blur-sm md:static md:h-14 md:shrink-0 md:justify-end md:border-b-0 md:bg-transparent md:px-6 md:pt-2 md:backdrop-blur-none">
      <div className="ml-auto flex items-center gap-1.5 md:ml-0 md:gap-3">
        <SupportButton />
        <SearchField />
        <div className="hidden md:block">
          <UserAvatar />
        </div>
      </div>
    </header>
  );
};
