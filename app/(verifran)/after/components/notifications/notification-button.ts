// Classes start from the live Verifran page and add the after page's changes.
// Alpha colors use rgb(from ...) instead of Tailwind's /N modifier, which mixes
// in oklab and lands 1/255 off the live page's colors.
// The live page's Tailwind v3 outline-none is a 2px transparent outline, which
// v4 spells outline-2 outline-offset-2 outline-transparent. Each button sets
// its own radius, so Open's rounded-full doesn't compete with rounded-control.
export const notificationButtonBase =
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap border text-sm font-semibold outline-2 outline-offset-2 outline-transparent transition-[color,background-color,border-color,transform] duration-fast ease-standard active:scale-[0.96] motion-reduce:active:scale-100 select-none focus-visible:ring-2 focus-visible:ring-[rgb(from_var(--ring)_r_g_b/0.5)] focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-icon-sm";

export const notificationButtonOutline =
  "border-border bg-card text-foreground hover:bg-muted hover:text-foreground";

export const notificationButtonPressed =
  "border-transparent bg-accent-strong text-primary-foreground hover:bg-accent-strong-hover";
