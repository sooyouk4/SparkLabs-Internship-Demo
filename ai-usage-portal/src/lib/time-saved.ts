
export const TIME_SAVED_KEY = "time_saved_rates";

export type TimeSavedRates = {
  minutesPerPr: number;
  minutesPerChat: number;
  minutesPerCodeSession: number;
  minutesPerCoworkSession: number;
  minutesPerArtifact: number;
};

export const DEFAULT_TIME_SAVED_RATES: TimeSavedRates = {
  minutesPerPr: 150,
  minutesPerChat: 4,
  minutesPerCodeSession: 10,
  minutesPerCoworkSession: 10,
  minutesPerArtifact: 5,
};

export type TimeSavedCounts = {
  prCount: number;
  chatCount: number;
  codeSessionCount: number;
  coworkSessionCount: number;
  artifactCount: number;
};

export type TimeSavedLine = {
  key: keyof TimeSavedCounts;
  rateKey: keyof TimeSavedRates;
  label: string;
  unit: string;
  count: number;
  minutes: number;
};

export function computeTimeSaved(counts: TimeSavedCounts, rates: TimeSavedRates) {
  const lines: TimeSavedLine[] = [
    { key: "prCount", rateKey: "minutesPerPr", label: "PR", unit: "", count: counts.prCount, minutes: rates.minutesPerPr },
    { key: "chatCount", rateKey: "minutesPerChat", label: "Conversations", unit: "", count: counts.chatCount, minutes: rates.minutesPerChat },
    {
      key: "codeSessionCount",
      rateKey: "minutesPerCodeSession",
      label: "Coding sessions",
      unit: "",
      count: counts.codeSessionCount,
      minutes: rates.minutesPerCodeSession,
    },
    {
      key: "coworkSessionCount",
      rateKey: "minutesPerCoworkSession",
      label: "Cowork sessions",
      unit: "",
      count: counts.coworkSessionCount,
      minutes: rates.minutesPerCoworkSession,
    },
    {
      key: "artifactCount",
      rateKey: "minutesPerArtifact",
      label: "Artifacts",
      unit: "",
      count: counts.artifactCount,
      minutes: rates.minutesPerArtifact,
    },
  ];

  const totalMinutes = lines.reduce((sum, l) => sum + l.count * l.minutes, 0);
  return {
    lines,
    totalMinutes,
    totalHours: totalMinutes / 60,
  };
}
