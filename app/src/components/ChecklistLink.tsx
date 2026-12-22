import Link from "next/link";
import { LuClipboardCheck } from "react-icons/lu";

/** The way to the checklists from the home page's bar: an icon among its
 *  others, named on hover and to a screen reader. */
export function ChecklistLink() {
  return (
    <Link href="/checklist" title="Checklists" aria-label="Checklists"
      className="shrink-0 p-2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 transition-colors">
      <LuClipboardCheck className="w-5 h-5" aria-hidden />
    </Link>
  );
}
