/**
 * Updating panels that redraw while the Day plays.
 *
 * Replacing a panel's innerHTML swaps every element in it. A click whose press and release land on different
 * copies of a button never fires, and keyboard focus is lost, so panels that redraw every game minute (several
 * times a second) use `patchHtml` instead: it keeps each element and changes only what differs.
 */

const lastHtml = new WeakMap<Element, string>();

/** What identifies an element across redraws: its `data-id` or `data-action`, else its position. */
const keyOf = (el: Element, index: number) => {
  const id = el.getAttribute('data-id') ?? el.getAttribute('data-action');
  return id !== null ? `${el.tagName}#${id}` : `${el.tagName}@${index}`;
};

function syncAttributes(target: Element, source: Element): void {
  for (const { name } of [...target.attributes]) if (!source.hasAttribute(name)) target.removeAttribute(name);
  for (const { name, value } of [...source.attributes])
    if (target.getAttribute(name) !== value) target.setAttribute(name, value);
}

/**
 * Sets `container`'s content to `html`, reusing its existing child elements: a child with the same key keeps its
 * identity (and focus) and gets the new attributes and content; others are added, moved or removed.
 */
export function patchHtml(container: Element, html: string): void {
  if (lastHtml.get(container) === html) return;
  lastHtml.set(container, html);
  const template = document.createElement('template');
  template.innerHTML = html;
  const next = [...template.content.children];
  const old = new Map<string, Element>();
  for (const [i, el] of [...container.children].entries()) old.set(keyOf(el, i), el);
  const kept: Element[] = next.map((fresh, i) => {
    const el = old.get(keyOf(fresh, i));
    if (!el) return fresh;
    old.delete(keyOf(fresh, i));
    syncAttributes(el, fresh);
    if (el.innerHTML !== fresh.innerHTML) el.innerHTML = fresh.innerHTML;
    return el;
  });
  for (const el of old.values()) el.remove();
  // only elements are patched: text between them (e.g. whitespace) is dropped
  for (const node of [...container.childNodes]) if (node.nodeType !== Node.ELEMENT_NODE) node.remove();
  // put the children in order, moving only those out of place
  kept.forEach((el, i) => {
    if (container.children[i] !== el) container.insertBefore(el, container.children[i] ?? null);
  });
}
