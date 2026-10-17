/**
 * A faint, repeated "Wealthora Pro · member #123" across Pro content, so a screenshot shows whose account it came from. It sits on
 * top but lets every tap through, and is too light to get in the way of reading.
 */
export function ProWatermark({ member }: { member: string }) {
  const text = `Wealthora Pro · member #${member}`;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 select-none overflow-hidden rounded-2xl">
      <div className="absolute -inset-1/2 flex -rotate-[24deg] flex-col justify-center gap-14">
        {Array.from({ length: 14 }, (_, i) => (
          <div key={i} className="whitespace-nowrap text-sm font-bold tracking-wide text-ink opacity-[0.07]" style={{ marginLeft: `${(i % 3) * 80}px` }}>
            {`${text}     `.repeat(6)}
          </div>
        ))}
      </div>
    </div>
  );
}
