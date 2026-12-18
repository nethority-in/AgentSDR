"use client";

import { useState } from "react";

/** A what-if on the visitor's own numbers: ad spend × return, with a change they choose. Arithmetic only. */
export function ProposalCalculator({ currency }: { currency: string }) {
  const [spend, setSpend] = useState(100000);
  const [roas, setRoas] = useState(3);
  const [lift, setLift] = useState(10);
  const now = spend * roas;
  const after = now * (1 + lift / 100);
  const fmt = (n: number) => `${currency}${Math.round(n).toLocaleString("en-IN")}`;
  return (
    <div className="pp-calc">
      <label>Monthly ad spend<input type="number" min={0} step={1000} value={spend} onChange={(e) => setSpend(Math.max(0, Number(e.target.value) || 0))} /></label>
      <label>Sales per {currency}1 of ads today<input type="number" min={0} step={0.1} value={roas} onChange={(e) => setRoas(Math.max(0, Number(e.target.value) || 0))} /></label>
      <label>If that improved by {lift}%<input type="range" min={0} max={50} value={lift} onChange={(e) => setLift(Number(e.target.value))} /></label>
      <div className="pp-calc-out">
        <span>Sales from ads now<b>{fmt(now)}</b></span>
        <span>With a {lift}% better return<b>{fmt(after)}</b></span>
        <span>Difference a month<b>{fmt(after - now)}</b></span>
      </div>
    </div>
  );
}
