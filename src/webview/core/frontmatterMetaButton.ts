/**
 * The "Properties" link in the editor meta bar, shown only when the document
 * has frontmatter. Extracted from editor.ts (spec 235) to keep the entry file
 * within its line budget.
 */
export function updateFrontmatterViewButton(
  metaBar: HTMLElement | null,
  frontmatter: string | null,
  openEditor: () => void | Promise<void>,
): void {
  if (!metaBar) return;
  metaBar.querySelector(".frontmatter-view-btn")?.remove();
  if (!frontmatter || !frontmatter.trim()) return;

  const button = document.createElement("button");
  button.className = "frontmatter-view-btn";
  button.textContent = "Properties";
  button.title = "Click to edit document front matter";
  button.type = "button";
  button.addEventListener("click", async (event) => {
    event.preventDefault();
    event.stopPropagation();
    await openEditor();
  });
  metaBar.appendChild(button);
}
