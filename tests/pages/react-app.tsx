import React, { useState } from "react";
import { createRoot } from "react-dom/client";
function App() {
  const [s, set] = useState({ firstName: "", email: "", password: "", confirm: "", country: "", agree: false, plan: "" });
  const on = (k: string) => (e: any) => set((p) => ({ ...p, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));
  const [touched, setTouched] = useState<string[]>([]);
  const blur = (k: string) => () => setTouched((t) => (t.includes(k) ? t : [...t, k]));
  return (
    <form id="react-form">
      <label>First name <input name="firstName" value={s.firstName} onChange={on("firstName")} onBlur={blur("firstName")} /></label>
      <label>Email <input type="email" name="email" value={s.email} onChange={on("email")} onBlur={blur("email")} /></label>
      <label>Password <input type="password" name="password" value={s.password} onChange={on("password")} /></label>
      <label>Confirm password <input type="password" name="confirm" value={s.confirm} onChange={on("confirm")} /></label>
      <label>Country <select name="country" value={s.country} onChange={on("country")}>
        <option value="">Select</option><option value="US">United States</option><option value="DE">Germany</option><option value="BA">Bosnia and Herzegovina</option>
      </select></label>
      <label><input type="checkbox" name="agree" checked={s.agree} onChange={on("agree")} required /> I accept the terms</label>
      <fieldset><legend>Plan</legend>
        <label><input type="radio" name="plan" value="free" checked={s.plan === "free"} onChange={on("plan")} /> Free</label>
        <label><input type="radio" name="plan" value="pro" checked={s.plan === "pro"} onChange={on("plan")} /> Pro</label>
      </fieldset>
      <pre id="state">{JSON.stringify(s)}</pre>
      <pre id="touched">{JSON.stringify(touched)}</pre>
    </form>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
