// Classes and data-slot attributes copy the live Verifran shell. Alpha colors
// use rgb(from ...) where Tailwind's /N modifier, which mixes in oklab, lands
// 1/255 off the live page's colors. The live page's Tailwind v3 outline-none
// is a 2px transparent outline, which v4 spells outline-2 outline-offset-2
// outline-transparent. Each button sets its own radius, gap, alignment and
// type, which the live page's cn() merges over its button base.
// Every focusable control in this after copy shows the sidebar group label's
// bright green focus ring. Buttons in the page content keep a 1px offset;
// sidebar controls sit flush.
export const shellButtonBase =
  "inline-flex shrink-0 items-center border whitespace-nowrap outline-2 outline-offset-2 outline-transparent transition-[color,background-color,border-color,transform] duration-fast ease-standard select-none focus-visible:ring-2 focus-visible:ring-sidebar-ring active:scale-[0.96] disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive motion-reduce:active:scale-100 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-icon-sm";
