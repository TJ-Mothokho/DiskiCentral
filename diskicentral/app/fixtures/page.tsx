import { MatchCentreHome } from "@/components/football/Match/MatchCentreHome";
import { currentMatchDate } from "@/lib/match-centre";

export const dynamic = "force-dynamic";

export default function FixturesPage() {
  return <MatchCentreHome initialDate={currentMatchDate()} />;
}
