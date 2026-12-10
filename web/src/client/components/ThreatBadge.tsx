import { ThreatLevel } from "@shared/types";

export function threatBadgeClass(level: ThreatLevel): string {
  switch (level) {
    case "HIGH":
      return "badge badge-high";
    case "MEDIUM":
      return "badge badge-medium";
    case "REVIEW":
      return "badge badge-review";
    case "LOW":
    default:
      return "badge badge-low";
  }
}

export function threatColor(level: ThreatLevel): string {
  switch (level) {
    case "HIGH":
      return "#ef4444";
    case "MEDIUM":
      return "#f59e0b";
    case "REVIEW":
      return "#fb923c";
    case "LOW":
    default:
      return "#10b981";
  }
}

export function ThreatBadge({ level }: { level: ThreatLevel }) {
  return <span className={threatBadgeClass(level)}>{level}</span>;
}
