/**
 * The address the checklist last wrote into the bar itself (with
 * history.replaceState, to make it the checklist's own). The view is keyed on
 * the address, and Next reports a replaceState like any other change: without
 * this, writing the address would reopen the checklist, which writes it again.
 */
let own = "";

export const ownAddress = () => own;
export const forgetOwnAddress = () => {
  own = "";
};
export function setOwnAddress(query: string): void {
  own = new URLSearchParams(query).toString();
  window.history.replaceState(null, "", `/checklist?${query}`);
}
