import { useLayoutEffect, useRef } from "react";

const choices = [["all", "All formulae"], ["booklet", "Formula booklet"], ["extras", "Exam extras"]] as const;
export type Collection = (typeof choices)[number][0];

export function CollectionTabs({ value, onChange }: { value: Collection; onChange: (value: Collection) => void }) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const previous = useRef(value);
  const pill = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const from = buttons.current[choices.findIndex(([id]) => id === previous.current)];
    const to = pill.current?.parentElement;
    previous.current = value;
    if (!from || !to || from === to || !to.offsetWidth || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const a = from.getBoundingClientRect();
    const b = to.getBoundingClientRect();
    pill.current?.animate([
      { transform: `translateX(${a.left - b.left}px) scaleX(${a.width / b.width})` },
      { transform: "none" },
    ], { duration: 280, easing: "cubic-bezier(.22,.9,.28,1.06)" });
  }, [value]);

  return <div className="collection-tabs" role="toolbar" aria-label="Formula collection">
    {choices.map(([choice, label], index) => <button type="button" key={choice}
      ref={node => { buttons.current[index] = node; }} aria-pressed={value === choice}
      tabIndex={value === choice ? 0 : -1} onClick={() => onChange(choice)}
      onKeyDown={event => {
        let next: number;
        if (event.key === "ArrowRight") next = (index + 1) % choices.length;
        else if (event.key === "ArrowLeft") next = (index + choices.length - 1) % choices.length;
        else if (event.key === "Home") next = 0;
        else if (event.key === "End") next = choices.length - 1;
        else return;
        event.preventDefault(); event.stopPropagation();
        onChange(choices[next][0]); buttons.current[next]?.focus();
      }}>
      {choice === value && <span ref={pill} className="collection-indicator" aria-hidden />}
      <span className="collection-label">{label}</span>
    </button>)}
  </div>;
}
