import { splitDecimals, toneOf, TONE_CLASS } from "@/lib/format/figure";

// Every figure on screen goes through here: monospace, tabular digits, and
// decimals drawn lighter than the whole part. Takes text that is already
// formatted (formatMoney, formatR), so it can't change a value. Words stay in
// the sans: text with no digits ("Not recorded"), text that starts with a word
// ("Dec 2026"), and the words after a figure ("324 closed", "2 days").
//
// `signed` colours it by its own sign -- green above zero, red below, plain
// at zero. That is the only way a figure gets a colour.
export function Num({
  children,
  signed = false,
  className = "",
}: {
  children: string | number;
  signed?: boolean;
  className?: string;
}) {
  const text = String(children);
  if (!/\d/.test(text) || /^[A-Za-z]{2}/.test(text)) return className ? <span className={className}>{text}</span> : text;
  const [, figure, words] = text.match(/^(.*?\d\S*)(\s[A-Za-z]{3,}.*)?$/) ?? [text, text, undefined];
  return (
    <span className={`tnum font-mono ${signed ? TONE_CLASS[toneOf(text)] : ""} ${className}`}>
      {splitDecimals(figure).map((part, i) =>
        part.decimal ? (
          <span key={i} className="font-normal opacity-75">
            {part.text}
          </span>
        ) : (
          part.text
        ),
      )}
      {words && <span className="font-sans">{words}</span>}
    </span>
  );
}
