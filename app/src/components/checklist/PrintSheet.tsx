"use client";

/** The checklist as it prints: a paper list to tick with a pen. */
import { displayName, type ChecklistSpecies } from "@/lib/checklist/checklist";

/**
 * The paper copy: what's on screen, grouped (birds, mammals…), two columns of
 * empty boxes to tick with a pen. Only in the printout — see globals.css.
 */
export function PrintSheet({
  title,
  where,
  count,
  sections,
  map,
  link,
}: {
  title: string;
  where: string;
  count: number;
  sections: { name: string; common: string | null; rows: ChecklistSpecies[] }[];
  /** The map as it was framed on screen, when it was showing. */
  map: string | null;
  link: string;
}) {
  return (
    <div className="checklist-print">
      <h1>{title}</h1>
      <p className="print-meta">
        {where} · {count.toLocaleString()} species · printed{" "}
        {new Date().toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}
      </p>
      {map && <img src={map} alt="" className="print-map" />}
      {sections.map((sec) => (
        <section key={sec.name} className="print-group">
          <h3>
            {sec.name}
            {sec.common && <span className="print-common"> · {sec.common}</span>} <span>{sec.rows.length.toLocaleString()}</span>
          </h3>
          <ul>
            {sec.rows.map((s) => (
              <li key={s.key}>
                <span className="print-box" />
                <span>
                  {displayName(s)}
                  {s.common && <i> {s.name}</i>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="print-meta print-link">{link}</p>
    </div>
  );
}
