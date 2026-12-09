export const deriveFormatSuggestion = (sportName = "", title = "", participationType = "Team") => {
  const text = `${sportName} ${title}`.toLowerCase();
  if (/\bchess\b/.test(text)) {
    return {
      competitionFormat: "Points-Based Competition",
      formatStage: "Round Robin / League",
      fixtureRequirement: "None",
      maxTeams: 50
    };
  }
  if (/long jump|high jump|triple jump|shot put|discus|javelin|hammer|pole vault|throw|jump/.test(text)) {
    return {
      competitionFormat: "Measured Performance",
      formatStage: "Direct Final",
      fixtureRequirement: "None"
    };
  }
  if (/100m|200m|400m|800m|1500m|relay|sprint|running|hurdle|track/.test(text)) {
    return {
      competitionFormat: "Timed Race / Heats",
      formatStage: "Direct Final",
      fixtureRequirement: "None"
    };
  }
  if (/athletics|cross country|marathon|triathlon|cycling/.test(text)) {
    return {
      competitionFormat: "Timed Race / Heats",
      formatStage: "Direct Final",
      fixtureRequirement: "None"
    };
  }
  if (/weightlifting|powerlifting|archery|shooting/.test(text)) {
    return {
      competitionFormat: "Measured Performance",
      formatStage: "Multiple Attempts",
      fixtureRequirement: "None"
    };
  }
  if (participationType === "Individual" || /badminton|table tennis|tennis|carrom|squash|singles|judo|wrestling|boxing|taekwondo/.test(text)) {
    return {
      competitionFormat: "Individual Head-to-Head",
      formatStage: "Knockout",
      fixtureRequirement: "Required"
    };
  }
  return {
    competitionFormat: "Team Match",
    formatStage: "Knockout",
    fixtureRequirement: "Required"
  };
};

