import { useRef, useState } from "react";
import { ChevronDown, ChevronUp, GripVertical, ListOrdered, X, type LucideIcon } from "lucide-react";
import { mergeOrder } from "@/lib/sidebar-order";

type Link = { href: string; label: string; icon: LucideIcon };
const arrow = "grid size-11 shrink-0 place-items-center rounded-md hover:bg-mist aria-disabled:opacity-30";

export function SidebarEditor({ items, defaults, order, orderKey, onSave }: {
  items: Link[];
  defaults: Link[];
  order: string[];
  orderKey: string;
  onSave: (order: string[]) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState<Link[]>([]);
  const [restore, setRestore] = useState(false);
  const [dragging, setDragging] = useState("");
  const [target, setTarget] = useState("");
  const [status, setStatus] = useState("");

  function move(from: number, to: number) {
    const item = draft[from];
    if (!item || !draft[to] || from === to) return;
    const next = [...draft];
    next.splice(from, 1);
    next.splice(to, 0, item);
    setRestore(false);
    setDraft(next);
    setStatus(item.label + " moved to position " + (to + 1) + " of " + next.length + ".");
  }

  function save() {
    const next = restore ? [] : mergeOrder(order, draft.map(item => item.href));
    onSave(next);
    try {
      if (restore) localStorage.removeItem(orderKey);
      else localStorage.setItem(orderKey, JSON.stringify(next));
      dialog.current?.close();
    } catch {
      setStatus("Browser storage is blocked. Your order will last until you reload.");
    }
  }

  return <>
    <button type="button" title="Edit sidebar" aria-haspopup="dialog" onClick={() => {
      setRestore(false);
      setDraft(items);
      setStatus("");
      dialog.current?.showModal();
    }} className="flex min-h-11 w-full items-center gap-2.5 rounded-md px-3 font-medium hover:bg-mist">
      <ListOrdered size={19} aria-hidden /><span>Edit sidebar</span>
    </button>
    <dialog ref={dialog} aria-labelledby="sidebar-title"
      className="m-auto max-h-[90dvh] w-[min(28rem,94vw)] overflow-hidden rounded-xl border border-border-strong bg-surface text-ink backdrop:bg-black/45 open:flex open:flex-col">
      <div className="border-b border-border px-5 py-3">
        <div className="flex items-center justify-between">
          <h2 id="sidebar-title" className="text-lg font-semibold">Edit sidebar</h2>
          <button type="button" aria-label="Cancel" className={arrow} onClick={() => dialog.current?.close()}><X size={18} /></button>
        </div>
        <p className="text-ink-muted">Drag links or use the arrows. This order applies to your account in this browser.</p>
      </div>
      <ol className="min-h-0 divide-y divide-border overflow-y-auto overscroll-contain px-3 py-1">
        {draft.map(({ href, label, icon: Icon }, index) => (
          <li key={href} draggable
            className={"flex cursor-grab items-center gap-2 px-1 py-0.5 " +
              (target === href ? "bg-accent-soft text-accent" : dragging === href ? "opacity-50" : "")}
            onDragStart={event => {
              event.dataTransfer.effectAllowed = "move";
              event.dataTransfer.setData("text/plain", href);
              setDragging(href);
            }}
            onDragOver={event => { if (dragging) { event.preventDefault(); setTarget(href); } }}
            onDrop={event => { event.preventDefault(); move(draft.findIndex(item => item.href === dragging), index); }}
            onDragEnd={() => { setTarget(""); setDragging(""); }}>
            <GripVertical size={16} aria-hidden className="text-ink-muted" />
            <Icon size={18} aria-hidden />
            <span className="flex-1 font-medium">{label}</span>
            {([-1, 1] as const).map(delta => (
              <button key={delta} type="button" className={arrow} aria-disabled={!draft[index + delta]}
                aria-label={"Move " + label + (delta < 0 ? " up" : " down")}
                onClick={event => {
                  move(index, index + delta);
                  const button = event.currentTarget;
                  requestAnimationFrame(() => { button.focus({ preventScroll: true }); button.scrollIntoView({ block: "nearest" }); });
                }}>
                {delta < 0 ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
              </button>
            ))}
          </li>
        ))}
      </ol>
      <p role="status" className={status.startsWith("Browser") ? "px-5 py-2 text-danger" : "sr-only"}>{status}</p>
      <div className="flex items-center justify-between gap-2 border-t border-border px-5 py-3">
        <button type="button" className="min-h-11 font-medium text-ink-muted hover:text-ink"
          onClick={() => { setDraft(defaults); setRestore(true); setStatus("Default order restored. Save to apply."); }}>Restore default</button>
        <button type="button" className="min-h-11 rounded-md bg-accent px-4 font-semibold text-accent-ink hover:bg-accent-strong"
          onClick={save}>Save order</button>
      </div>
    </dialog>
  </>;
}
