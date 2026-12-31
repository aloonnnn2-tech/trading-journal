import Link from "next/link";

export function ClosingCTA() {
  return (
    <section className="bg-main px-6 py-14 text-main-ink sm:px-10 sm:py-16">
      <div className="mx-auto flex max-w-6xl flex-col items-start gap-6 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 className="text-3xl font-bold tracking-heading sm:text-4xl lg:text-h2">
            Your next ten trades can show you what works.
          </h2>
          <p className="mt-3 max-w-md">
            Log them free, and see your best setup and your most costly mistake.
          </p>
        </div>
        <Link
          href="/sign-up"
          className="shrink-0 rounded-lg bg-main-ink px-6 py-3 font-medium text-main hover:opacity-85"
        >
          Find my winning patterns
        </Link>
      </div>
    </section>
  );
}
