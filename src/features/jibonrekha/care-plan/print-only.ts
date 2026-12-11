/** Prints just one element: marks it, prints, then removes the marks (afterprint, with a fallback). */
export function printOnly(target: HTMLElement | null) {
  if (!target) return;
  document.body.classList.add("prohor-print-only");
  target.classList.add("prohor-print-target");
  const done = () => { document.body.classList.remove("prohor-print-only"); target.classList.remove("prohor-print-target"); };
  window.addEventListener("afterprint", done, { once: true });
  window.print();
  setTimeout(done, 1000);
}
