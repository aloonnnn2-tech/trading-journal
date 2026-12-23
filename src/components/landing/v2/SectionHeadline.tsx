export function SectionHeadline({ id, children }: { id?: string; children: string }) {
  return (
    <div className="mx-auto w-full max-w-[77rem] px-6 pb-10 sm:px-10">
      <h2
        id={id}
        className="max-w-2xl text-3xl font-bold tracking-heading text-zinc-900 dark:text-zinc-50 sm:text-4xl lg:text-h2"
      >
        {children}
      </h2>
    </div>
  );
}
