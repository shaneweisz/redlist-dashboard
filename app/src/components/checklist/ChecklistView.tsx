"use client";

/**
 * The client half of /checklist. A checklist lives in localStorage, which the
 * server can't see, so the view is rendered in the browser only — the same
 * arrangement /mapping uses to keep MapLibre off the server.
 *
 * The address is read here too, not on the server: the page is static, so
 * offline the service worker can answer every /checklist address with the one
 * copy of it that it kept.
 */
import { Suspense, useState } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { forgetOwnAddress, ownAddress } from "./own-address";

const ChecklistApp = dynamic(() => import("./ChecklistApp"), { ssr: false });

function Keyed() {
  // Keyed on the address: a link from one checklist to another (or to the
  // list of them) is the same route, and without the key the view would keep
  // what it opened with.
  // The address the checklist wrote for itself is not a new one to open.
  const address = useSearchParams().toString();
  const [key, setKey] = useState(address);
  if (address !== key && address !== ownAddress()) {
    // Somewhere else now: what the last checklist wrote is just an address again (Back to it reopens it).
    forgetOwnAddress();
    setKey(address);
  }
  return <ChecklistApp key={key} address={key} />;
}

export default function ChecklistView() {
  return (
    <Suspense>
      <Keyed />
    </Suspense>
  );
}
