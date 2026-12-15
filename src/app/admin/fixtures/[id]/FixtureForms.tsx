"use client";
import { useActionState, useState } from "react";
import { recordResult, setVoid, updateFixture } from "../../actions";
import { FormMessage } from "@/components/FormMessage";
import { SubmitButton } from "@/components/SubmitButton";

export function ScheduleForm(props: {
  fixtureId: string;
  scheduledAt: string;
  venue: string;
  mode: string;
  status: string;
}) {
  const [state, action] = useActionState(updateFixture, undefined);
  const editableStatus = props.status === "scheduled" || props.status === "in_progress";
  return (
    <form action={action} className="card p-4 space-y-3">
      <h2 className="font-bold">Schedule</h2>
      <input type="hidden" name="fixture_id" value={props.fixtureId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="scheduled_at">Date &amp; time (MVT)</label>
          <input id="scheduled_at" name="scheduled_at" type="datetime-local" className="input" defaultValue={props.scheduledAt} />
        </div>
        <div>
          <label className="label" htmlFor="venue">Venue / table</label>
          <input id="venue" name="venue" className="input" defaultValue={props.venue} placeholder="e.g. Table 2" />
        </div>
        <div>
          <label className="label" htmlFor="mode">Played</label>
          <select id="mode" name="mode" className="input" defaultValue={props.mode}>
            <option value="in_person">In person (scores entered here)</option>
            <option value="online">Online (played at an app table)</option>
          </select>
        </div>
        {editableStatus && (
          <div>
            <label className="label" htmlFor="status">Status</label>
            <select id="status" name="status" className="input" defaultValue={props.status}>
              <option value="scheduled">Scheduled</option>
              <option value="in_progress">Live now</option>
            </select>
          </div>
        )}
      </div>
      <FormMessage state={state} />
      <SubmitButton>Save schedule</SubmitButton>
    </form>
  );
}

export function ResultForm(props: {
  fixtureId: string;
  rounds: number;
  homeName: string;
  awayName: string;
  existing: { round_no: number; home_points: number; away_points: number }[];
  completed: boolean;
}) {
  const [state, action] = useActionState(recordResult, undefined);
  const init = (r: number, side: "home" | "away") => {
    const row = props.existing.find((x) => x.round_no === r);
    return row ? String(side === "home" ? row.home_points : row.away_points) : "";
  };
  const [vals, setVals] = useState(() =>
    Object.fromEntries(
      Array.from({ length: props.rounds }, (_, i) => i + 1).flatMap((r) => [
        [`home_${r}`, init(r, "home")],
        [`away_${r}`, init(r, "away")],
      ]),
    ) as Record<string, string>,
  );
  const sum = (side: "home" | "away") =>
    Array.from({ length: props.rounds }, (_, i) => Number(vals[`${side}_${i + 1}`]) || 0).reduce((a, b) => a + b, 0);
  const h = sum("home");
  const a = sum("away");

  return (
    <form action={action} className="card p-4 space-y-3">
      <h2 className="font-bold">{props.completed ? "Correct result" : "Enter result"}</h2>
      <p className="text-sm opacity-70">Combined points for each pair, per round. Negative numbers are allowed.</p>
      <input type="hidden" name="fixture_id" value={props.fixtureId} />
      <input type="hidden" name="rounds_count" value={props.rounds} />
      <div className="grid grid-cols-[auto_1fr_1fr] gap-2 items-center">
        <span />
        <span className="label truncate">{props.homeName}</span>
        <span className="label truncate">{props.awayName}</span>
        {Array.from({ length: props.rounds }, (_, i) => i + 1).map((r) => (
          <div key={r} className="contents">
            <span className="text-sm font-semibold pr-1">R{r}</span>
            {(["home", "away"] as const).map((side) => (
              <input
                key={side}
                name={`${side}_${r}`}
                className="input text-center tabular-nums"
                inputMode="numeric"
                pattern="-?\d{1,4}"
                required
                value={vals[`${side}_${r}`]}
                onChange={(e) => setVals((v) => ({ ...v, [`${side}_${r}`]: e.target.value }))}
              />
            ))}
          </div>
        ))}
        <span className="text-sm font-black">Total</span>
        <span className={`text-center text-lg font-black tabular-nums ${h > a ? "text-lagoon-700" : ""}`}>{h}</span>
        <span className={`text-center text-lg font-black tabular-nums ${a > h ? "text-lagoon-700" : ""}`}>{a}</span>
      </div>
      <p className="text-sm font-semibold">
        {h === a ? "Draw — 1 league point each" : `${h > a ? props.homeName : props.awayName} win — 2 league points`}
      </p>
      {props.completed && (
        <div>
          <label className="label" htmlFor="reason">Reason for the correction</label>
          <input id="reason" name="reason" className="input" required placeholder="e.g. Round 2 entered the wrong way round" />
        </div>
      )}
      <FormMessage state={state} />
      <SubmitButton className="btn-coral">{props.completed ? "Save correction" : "Save result"}</SubmitButton>
    </form>
  );
}

export function VoidForm({ fixtureId, isVoid }: { fixtureId: string; isVoid: boolean }) {
  const [state, action] = useActionState(setVoid, undefined);
  return (
    <details className="card p-4">
      <summary className="cursor-pointer font-bold">{isVoid ? "Restore fixture" : "Void fixture"}</summary>
      <form action={action} className="mt-3 space-y-3">
        <p className="text-sm opacity-70">
          {isVoid
            ? "Puts the fixture back to Scheduled so a result can be entered."
            : "Removes any result. Voided matches don't count in the table."}
        </p>
        <input type="hidden" name="fixture_id" value={fixtureId} />
        <input type="hidden" name="void" value={String(!isVoid)} />
        <input name="reason" className="input" required placeholder="Reason" />
        <FormMessage state={state} />
        <SubmitButton className={isVoid ? "btn-primary" : "btn-ghost"}>{isVoid ? "Restore" : "Void match"}</SubmitButton>
      </form>
    </details>
  );
}
