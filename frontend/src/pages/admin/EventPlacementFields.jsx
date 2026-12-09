const podium = ["1st place", "2nd place", "3rd place"];
const finalists = ["Winner", "Runner-up"];

export default function EventPlacementFields({ scope, value, onChange }) {
  if (scope !== "Intramural") return null;
  const { kind = "", format = "", points = [] } = value || {};
  const labels = format === "podium" ? podium : format === "finalists" ? finalists : [];

  return (
    <fieldset>
      <legend>Intra College event setup</legend>
      <label>
        Event type
        <select className="nec-input" required value={kind}
          onChange={event => onChange({ kind: event.target.value, format: "", points: [] })}>
          <option value="">Select an event type</option>
          <option value="Sports Meet">Sports Meet</option>
          <option value="Other">Other</option>
        </select>
      </label>
      {kind === "Sports Meet" && (
        <>
          <label>
            Placements awarded
            <select className="nec-input" required value={format}
              onChange={event => onChange({ kind, format: event.target.value, points: [] })}>
              <option value="">Select a placement format</option>
              <option value="podium">1st, 2nd, and 3rd place</option>
              <option value="finalists">Winner and runner-up</option>
            </select>
          </label>
          {labels.map((label, index) => (
            <label key={label}>
              {label} points
              <input className="nec-input" type="number" min={0} max={999999} step={1} required
                value={points[index] ?? ""}
                onChange={event => {
                  const updated = [...points];
                  updated[index] = event.target.value === "" ? "" : Number(event.target.value);
                  onChange({ kind, format, points: updated });
                }} />
            </label>
          ))}
        </>
      )}
    </fieldset>
  );
}
