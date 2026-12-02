import Image from "next/image";
import Link from "next/link";
import abstractGreen from "../../../assets/abstract-green.webp";
import monitor from "../../../assets/desktop-monitor.svg";

// Classes and inline styles copy the live Verifran small-screen notice. The
// back link keeps the browser's focus ring, as it does on the live page.
export function SmallScreenNotice() {
  return (
    <main
      className="relative isolate flex min-h-screen flex-col items-center justify-center px-6 py-16 text-center min-[1180px]:hidden"
      style={{ background: "rgb(4, 24, 15)" }}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div
          className="absolute inset-0"
          style={{ background: "rgb(4, 24, 15)" }}
        />
        <Image
          src={abstractGreen}
          alt=""
          className="absolute inset-x-0 bottom-0 h-[70%] w-full object-cover"
          style={{
            filter: "blur(70px) saturate(1.35)",
            opacity: 0.26,
            transform: "scale(1.25)",
            maskImage:
              "linear-gradient(to top, rgb(0, 0, 0) 0%, rgba(0, 0, 0, 0.75) 42%, transparent 88%)",
          }}
          unoptimized
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(160% 40% at 50% 124%, rgba(17, 112, 68, 0.3), transparent 62%), radial-gradient(80% 24% at 32% 120%, rgba(126, 217, 87, 0.06), transparent 58%), radial-gradient(70em 32em at 84% -10%, rgba(126, 217, 87, 0.043), transparent 66%)",
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(rgba(4, 24, 15, 0.72) 0%, transparent 46%)",
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            backgroundImage:
              "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.75' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")",
            backgroundSize: "160px 160px",
            opacity: 0.16,
          }}
        />
      </div>
      <div className="relative w-full max-w-sm">
        <Image
          src={monitor}
          alt="A desktop monitor"
          className="mx-auto w-44"
          width={176}
          height={132}
          unoptimized
        />
        <h1
          className="mt-10 font-semibold text-balance"
          style={{
            fontSize: 26,
            letterSpacing: "-0.02em",
            color: "rgb(242, 251, 244)",
          }}
        >
          The demo needs a bigger screen
        </h1>
        <p
          className="mt-3 text-[15px] leading-relaxed"
          style={{ color: "rgba(226, 242, 229, 0.72)" }}
        >
          It runs the real Verifran dashboard, franchisee list, filters and
          intelligence panel all at once. That needs a laptop or desktop, so
          open this link again on one.
        </p>
        <div
          className="mt-8 rounded-2xl px-4 py-3 text-[13px]"
          style={{
            background: "rgba(126, 217, 87, 0.12)",
            border: "1px solid rgba(126, 217, 87, 0.3)",
            color: "rgb(126, 217, 87)",
          }}
        >
          Minimum width 1180px, which is any 13-inch laptop or larger.
        </div>
        <Link
          href="/"
          className="duration-fast ease-standard mt-6 inline-flex items-center justify-center rounded-full px-5 py-2.5 text-[14px] font-medium no-underline transition-colors focus-visible:[box-shadow:none] focus-visible:[outline:auto_1px_-webkit-focus-ring-color] focus-visible:outline-offset-1 motion-reduce:transition-none"
          style={{ background: "rgb(126, 217, 87)", color: "rgb(4, 34, 15)" }}
        >
          Back to verifran.com
        </Link>
      </div>
    </main>
  );
}
