import { useState } from "react";
import { Link, useParams } from "react-router";
import { useStudy, useStudyParticipants } from "../api/hooks";
import type { GroupLabel, ProgressState } from "../api/types";
import { Badge, Facts, Field, ListBoundary, PageHeader, QueryBoundary, ScrollTable } from "../components/ui";
import { progressTone } from "../components/tones";
import { GROUP, PROGRESS, formatNumber } from "../lib/format";
import { formatLabDateTime } from "../lib/time";
import { StudyProgress } from "./Overview";

export function StudyPage() {
  const { code = "" } = useParams();
  const study = useStudy(code);
  const [group, setGroup] = useState<GroupLabel | "">("");
  const [progress, setProgress] = useState<ProgressState | "">("");
  const participants = useStudyParticipants(code, {
    group: group || undefined,
    progress: progress || undefined,
  });

  return (
    <QueryBoundary query={study} what="Loading the study">
      {(s) => (
        <>
          <PageHeader
            title={s.code}
            subtitle={s.title}
            actions={<Link to={`/sessions?study=${s.code}`}>Sessions of this study</Link>}
          />
          <Facts
            items={[
              ["Period", `${s.started_on} to ${s.ended_on ?? "now"}`],
              ["Visits per participant", formatNumber(s.planned_visits)],
              ["Enrolled / planned", `${formatNumber(s.enrolled)} / ${formatNumber(s.target_n)}`],
            ]}
          />
          <StudyProgress study={s} />

          <h2>Participants</h2>
          <div className="filters" role="search" aria-label="Filter the participants">
            <Field id="s-group" label="Group">
              {(control) => (
                <select
                  {...control}
                  value={group}
                  onChange={(e) => setGroup(e.target.value as GroupLabel | "")}
                >
                  <option value="">All</option>
                  {Object.entries(GROUP).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field id="s-progress" label="Progress">
              {(control) => (
                <select
                  {...control}
                  value={progress}
                  onChange={(e) => setProgress(e.target.value as ProgressState | "")}
                >
                  <option value="">All</option>
                  {Object.entries(PROGRESS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </div>
          <ListBoundary list={participants} noun="participants" empty="No participant matches these filters.">
            {(items) => (
              <ScrollTable label="Participants of this study">
                <table className="data">
                  <thead>
                    <tr>
                      <th scope="col">Participant</th>
                      <th scope="col">Group</th>
                      <th scope="col">Enrolled</th>
                      <th scope="col" className="num">
                        Visits done
                      </th>
                      <th scope="col" className="num">
                        Scheduled
                      </th>
                      <th scope="col" className="num">
                        Missed
                      </th>
                      <th scope="col">Last visit</th>
                      <th scope="col">Progress</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((row) => (
                      <tr key={row.participant_code}>
                        <th scope="row">
                          <Link to={`/participants/${row.participant_code}`}>{row.participant_code}</Link>
                        </th>
                        <td>{GROUP[row.group_label]}</td>
                        <td>{row.enrolled_on}</td>
                        <td className="num">
                          {row.completed_visits} / {row.planned_visits}
                        </td>
                        <td className="num">{row.scheduled_visits}</td>
                        <td className="num">{row.missed_visits}</td>
                        <td>{row.last_completed_at ? formatLabDateTime(row.last_completed_at) : "—"}</td>
                        <td>
                          <Badge tone={progressTone(row.progress)}>{PROGRESS[row.progress]}</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollTable>
            )}
          </ListBoundary>
        </>
      )}
    </QueryBoundary>
  );
}
