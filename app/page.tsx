import Link from "next/link";
import { cn } from "@/utils";
import { buttonVariants } from "@/components/ui/button/button-variants";
import {
  Comparison,
  ComparisonHandle,
  ComparisonItem,
  ComparisonLabel,
} from "@/components/ui/comparison";
import { MainNav } from "@/components/main-nav";

const SCREENSHOTS = [
  {
    position: "start",
    label: "Before",
    src: "/changes/before-baseline.png",
    alt: "Saved /before notifications page with the sidebar expanded, All selected, and 2 unread notifications out of 3.",
  },
  {
    position: "end",
    label: "After",
    src: "/changes/after-baseline.png",
    alt: "Saved /after notifications page with the sidebar expanded, All selected, and 2 unread notifications out of 3.",
  },
] as const;

const PAGE_LINKS = [
  { title: "Before", href: "/before" },
  { title: "After", href: "/after" },
  { title: "Changes", href: "/changes" },
] as const;

export default function Home() {
  return (
    <div className="flex h-full flex-col">
      <MainNav />
      <main className="min-h-0 flex-1 overflow-y-auto px-4 pt-18 pb-4 sm:px-8 sm:pt-22 sm:pb-8">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
          {/* Drag the divider to compare the saved before and after pages. The
              wrapper owns the frame's ring and corners. */}
          <div className="ring-boundary overflow-hidden rounded-lg ring-1">
            <Comparison className="aspect-1440/961 w-full">
              {SCREENSHOTS.map((screenshot) => (
                <ComparisonItem
                  key={screenshot.position}
                  position={screenshot.position}
                >
                  <picture>
                    <img
                      src={screenshot.src}
                      alt={screenshot.alt}
                      width={2880}
                      height={1922}
                      loading="eager"
                      draggable={false}
                      className="block size-full object-cover"
                    />
                  </picture>
                </ComparisonItem>
              ))}
              {SCREENSHOTS.map((screenshot) => (
                <ComparisonLabel
                  key={screenshot.position}
                  position={screenshot.position}
                >
                  {screenshot.label}
                </ComparisonLabel>
              ))}
              <ComparisonHandle />
            </Comparison>
          </div>
          <nav className="grid grid-cols-3 gap-4">
            {PAGE_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(
                  buttonVariants({ variant: "outline" }),
                  "w-full py-6"
                )}
              >
                {link.title}
              </Link>
            ))}
          </nav>
        </div>
      </main>
    </div>
  );
}
