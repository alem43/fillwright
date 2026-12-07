import type { CaptureResult, EngineRequest, FillResult, PresetValue, ProbeResult } from "../shared/types";
import { getCountry } from "../shared/countries";
import { collect, focusedForm, labelOf, type Field } from "./detect";
import { apply, isEmpty, restore, type Snapshot } from "./fill";
import { edgePlan, personalPlan, presetPlan, qaPlan, type Plan } from "./values";
import { flash, inspect, isInspecting, stopInspect, toast } from "./ui";

const undoStack: Snapshot[][] = [];

const SECRET_KINDS = new Set([
  "password", "passwordConfirm", "cardNumber", "cardCvc", "cardExpiry", "cardExpMonth", "cardExpYear", "cardName",
]);

// Fill passwords before confirmations so "confirm" validators see the final value.
const ORDER: Record<string, number> = { passwordConfirm: 1, emailConfirm: 1 };

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function fill(req: Extract<EngineRequest, { action: "fill" }>): FillResult {
  stopInspect();
  const { fields } = collect(req.scope);
  const ordered = [...fields].sort((a, b) => (ORDER[a.kind] ?? 0) - (ORDER[b.kind] ?? 0));
  const snaps: Snapshot[] = [];
  const changed: Field[] = [];
  const reasons = new Map<string, number>();
  let edgeIndex = 0;
  let kept = 0;
  // Confirmation fields must equal what the primary field actually holds (maxlength may have truncated it).
  const primaries = new Map<HTMLFormElement | null, Partial<Record<"password" | "email", string>>>();
  const primaryFor = (f: Field) => {
    const form = "form" in f.el ? f.el.form : null;
    let p = primaries.get(form);
    if (!p) primaries.set(form, (p = {}));
    return p;
  };
  const country = req.mode === "qa" ? getCountry(req.country) : null;

  for (const f of ordered) {
    if (!req.overwrite && !isEmpty(f) && req.mode !== "preset") {
      kept++;
      continue;
    }
    let plan: Plan;
    switch (req.mode) {
      case "qa":
        plan = req.identity
          ? qaPlan(f, { identity: req.identity, country: country!, labelOf })
          : { type: "skip", reason: "no identity" };
        break;
      case "edge":
        plan = edgePlan(f, req.set, edgeIndex);
        if (f.control === "text" || f.control === "textarea") edgeIndex++;
        break;
      case "personal":
        plan = personalPlan(f, req.profile, labelOf);
        break;
      case "preset":
        plan = presetPlan(f, req.preset);
        break;
    }
    const primary = primaryFor(f);
    if (plan.type === "value" && (req.mode === "qa" || req.mode === "personal")) {
      if (f.kind === "passwordConfirm" && primary.password !== undefined) plan = { type: "value", value: primary.password };
      if (f.kind === "emailConfirm" && primary.email !== undefined) plan = { type: "value", value: primary.email };
    }
    if (plan.type === "skip") {
      if (plan.reason !== "optional checkbox" && plan.reason !== "not in preset") {
        reasons.set(plan.reason, (reasons.get(plan.reason) ?? 0) + 1);
      }
      continue;
    }
    if (apply(f, plan, snaps)) {
      changed.push(f);
      if (f.kind === "password" && primary.password === undefined) primary.password = f.el.value;
      if (f.kind === "email" && primary.email === undefined) primary.email = f.el.value;
    }
  }

  if (snaps.length) {
    undoStack.push(snaps);
    if (undoStack.length > 10) undoStack.shift();
  }
  flash(changed);

  const notes: string[] = [];
  if (kept) notes.push(`kept ${plural(kept, "field")} that already had a value`);
  for (const [reason, n] of reasons) notes.push(`${n} skipped: ${reason}`);
  const skippedCount = [...reasons.values()].reduce((a, b) => a + b, 0);
  return { filled: changed.length, skipped: skippedCount, notes };
}

function capture(): CaptureResult {
  const { fields } = collect("focused");
  const values: PresetValue[] = [];
  for (const f of fields) {
    if (SECRET_KINDS.has(f.kind)) continue;
    if (f.control === "checkbox") values.push({ key: f.key, checked: (f.el as HTMLInputElement).checked });
    else if (f.control === "radio") {
      const on = f.group.find((r) => r.checked);
      if (on) values.push({ key: f.key, value: on.value });
    } else values.push({ key: f.key, value: f.el.value });
  }
  return { values };
}

export function run(req: EngineRequest): unknown {
  switch (req.action) {
    case "probe": {
      const res: ProbeResult = {
        focusedForm: focusedForm() !== null,
        activeIsFrame: /^(IFRAME|FRAME)$/.test(document.activeElement?.tagName ?? ""),
        fields: collect("page").fields.length,
        hasUndo: undoStack.length > 0,
      };
      return res;
    }
    case "fill":
      return fill(req);
    case "undo": {
      const snaps = undoStack.pop();
      if (snaps) restore(snaps);
      return { restored: snaps?.length ?? 0 };
    }
    case "inspect": {
      if (isInspecting()) {
        stopInspect();
        return { active: false, count: 0 };
      }
      const { fields, skipped } = collect(req.scope);
      return { active: true, count: inspect(fields, skipped) };
    }
    case "capture":
      return capture();
    case "toast":
      toast(req.message, req.detail, req.tone);
      return true;
  }
}
