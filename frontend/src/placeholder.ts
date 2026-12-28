/** Marks a page that a later task will build. */
export function showPlaceholder(title: string): void {
  const heading = document.createElement("h1");
  heading.textContent = title;
  const note = document.createElement("p");
  note.textContent = "This page is not built yet.";
  document.querySelector("main")?.replaceChildren(heading, note);
}
