/** Copy the chosen summary outside the review drawer so it can span printed pages. */
export function isolateSummaryPrint(target: HTMLElement | null) {
  if (!target) return;
  const copy = target.cloneNode(true) as HTMLElement;
  copy.classList.add("prohor-print-target");
  copy.setAttribute("aria-hidden", "true");
  copy.querySelectorAll("[id]").forEach(element => element.removeAttribute("id"));
  document.body.append(copy);
  document.body.classList.add("prohor-print-only");
  return () => {
    copy.remove();
    if (!document.body.querySelector(":scope > .prohor-print-target")) document.body.classList.remove("prohor-print-only");
  };
}
