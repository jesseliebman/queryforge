/* ---------- tiny DOM helper: text is always set via textContent, never innerHTML ---------- */
export type Child = Node | string | null | undefined | false;
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, string | boolean | ((e: Event) => void)> = {}, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (typeof v === "function") node.addEventListener(k.replace(/^on/, ""), v);
    else if (typeof v === "boolean") (node as unknown as Record<string, unknown>)[k] = v;
    else node.setAttribute(k, v);
  }
  for (const kid of kids) if (kid !== null && kid !== undefined && kid !== false) node.append(kid);
  return node;
}

/** Wide tables scroll sideways on a phone. Focusable and named, so the keyboard can scroll them in every browser. */
export const scroller = (label: string) => ({ class: "table-wrap", tabindex: "0", role: "region", "aria-label": label });
