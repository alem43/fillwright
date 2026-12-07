import type { Field, FillableEl } from "./detect";
import type { Plan } from "./values";

export interface Snapshot {
  el: FillableEl;
  value: string;
  checked: boolean;
}

const valueSetter = (el: FillableEl) => {
  const proto =
    el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : el instanceof HTMLSelectElement
        ? HTMLSelectElement.prototype
        : HTMLInputElement.prototype;
  return Object.getOwnPropertyDescriptor(proto, "value")!.set!;
};

const checkedSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "checked")!.set!;

function fire(el: Element, type: string, init: EventInit = {}) {
  el.dispatchEvent(new Event(type, { bubbles: true, composed: true, ...init }));
}

function focusEvents(el: Element, phase: "in" | "out") {
  const [a, b] = phase === "in" ? ["focus", "focusin"] : ["blur", "focusout"];
  el.dispatchEvent(new FocusEvent(a, { bubbles: false, composed: true }));
  el.dispatchEvent(new FocusEvent(b, { bubbles: true, composed: true }));
}

/**
 * Set a value the way frameworks expect: the prototype setter bypasses React's
 * instance-level tracker, then input/change events let every framework sync state.
 */
export function setValue(el: FillableEl, value: string) {
  focusEvents(el, "in");
  valueSetter(el).call(el, value);
  if (el instanceof HTMLSelectElement) {
    fire(el, "input");
    fire(el, "change");
  } else {
    el.dispatchEvent(
      new InputEvent("input", { bubbles: true, composed: true, inputType: "insertReplacementText", data: value }),
    );
    fire(el, "change");
  }
  focusEvents(el, "out");
}

export function setChecked(el: HTMLInputElement, checked: boolean) {
  if (el.checked === checked) return;
  // A real click keeps controlled components (React, Vue) in sync.
  if (!(el.type === "radio" && !checked)) {
    el.click();
    if (el.checked === checked) return;
  }
  checkedSetter.call(el, checked);
  fire(el, "input");
  fire(el, "change");
}

export function snapshot(el: FillableEl): Snapshot {
  return { el, value: el.value, checked: el instanceof HTMLInputElement ? el.checked : false };
}

export function isEmpty(field: Field): boolean {
  const el = field.el;
  if (field.control === "checkbox") return !(el as HTMLInputElement).checked;
  if (field.control === "radio") return !field.group.some((r) => r.checked);
  if (field.control === "select") {
    const sel = el as HTMLSelectElement;
    const opt = sel.selectedOptions[0];
    return !opt || opt.value === "" || sel.selectedIndex <= 0;
  }
  return el.value === "";
}

/** Apply a plan. Returns true if something changed. Snapshots go into `undo` before changing. */
export function apply(field: Field, plan: Plan, undo: Snapshot[]): boolean {
  switch (plan.type) {
    case "skip":
      return false;
    case "value": {
      if (field.el.value === plan.value) return true;
      undo.push(snapshot(field.el));
      setValue(field.el, plan.value);
      return true;
    }
    case "option": {
      const sel = field.el as HTMLSelectElement;
      if (sel.value === plan.option.value && plan.option.selected) return true;
      undo.push(snapshot(sel));
      setValue(sel, plan.option.value);
      if (!plan.option.selected) {
        // Duplicate option values: select the exact option.
        plan.option.selected = true;
        fire(sel, "change");
      }
      return true;
    }
    case "check": {
      const el = field.el as HTMLInputElement;
      if (el.checked === plan.checked) return true;
      undo.push(snapshot(el));
      setChecked(el, plan.checked);
      return true;
    }
    case "radio": {
      field.group.forEach((r) => undo.push(snapshot(r)));
      if (plan.radio) setChecked(plan.radio, true);
      else field.group.forEach((r) => setChecked(r, false));
      return true;
    }
  }
}

export function restore(snaps: Snapshot[]) {
  // Reverse order so the earliest snapshot of an element wins.
  for (let i = snaps.length - 1; i >= 0; i--) {
    const s = snaps[i];
    if (!s.el.isConnected) continue;
    if (s.el instanceof HTMLInputElement && (s.el.type === "checkbox" || s.el.type === "radio")) {
      if (s.el.checked !== s.checked) setChecked(s.el, s.checked);
    } else if (s.el.value !== s.value) {
      setValue(s.el, s.value);
    }
  }
}
