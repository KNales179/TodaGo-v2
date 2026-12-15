// The audit log (spec §15): newest first, 50 a page with "Older", filtered by action; who, what, which record.
import type { AuditOut } from "@todago/contracts";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useApi } from "../app/context.tsx";
import {
  Button,
  Empty,
  ErrorBox,
  Field,
  focusRing,
  PageHeader,
  Spinner,
  Table,
  td,
} from "../components/ui.tsx";
import { when } from "../lib/format.ts";

const PAGE = 50;

/** Plain words for each action the API records. */
export const ACTION: Record<string, string> = {
  "admin.created": "Added an admin",
  "admin.removed": "Removed an admin",
  "account.active": "Reactivated an account",
  "account.suspended": "Suspended an account",
  "account.banned": "Banned an account",
  "driver.approved": "Approved a driver",
  "driver.rejected": "Rejected a driver",
  "discount.approved": "Approved a discount ID",
  "discount.rejected": "Rejected a discount ID",
  "appeal.approved": "Approved an appeal",
  "appeal.rejected": "Rejected an appeal",
  "report.in_progress": "Took up a report",
  "report.resolved": "Resolved a report",
  "report.dismissed": "Dismissed a report",
  "booking.cancelled": "Cancelled a ride",
  "fares.created": "Published fares",
  "schedule.updated": "Changed the schedule",
  "toda.created": "Created a TODA",
  "toda.updated": "Edited a TODA",
  "toda.president": "Appointed a president",
  "toda.invite": "Invited a driver to a TODA",
  "line.created": "Added a TODA line",
  "line.updated": "Edited a TODA line",
  "line.deleted": "Deleted a TODA line",
};

const FILTERS = [
  { value: "", label: "All actions" },
  { value: "account.", label: "Account status" },
  { value: "driver.", label: "Driver verifications" },
  { value: "discount.", label: "Discount IDs" },
  { value: "appeal.", label: "Appeals" },
  { value: "report.", label: "Reports" },
  { value: "booking.", label: "Rides" },
  { value: "fares.", label: "Fares" },
  { value: "schedule.", label: "Schedule" },
  { value: "toda.", label: "TODAs" },
  { value: "line.", label: "TODA lines" },
  { value: "admin.", label: "Admins" },
];

/** The details worth reading in a row (reason, note, email, until); anything bulky like a fare config is skipped. */
function detailText(d: Record<string, unknown>): string {
  return ["reason", "note", "email", "until", "driverAccountId"]
    .filter((k) => typeof d[k] === "string")
    .map((k) =>
      k === "until" ? `until ${when(d[k] as string)}` : String(d[k]),
    )
    .join(" · ");
}

export function Audit() {
  const api = useApi();
  const [action, setAction] = useState("");
  const [actor, setActor] = useState<{ id: string; name: string } | null>(null);
  const q = useInfiniteQuery({
    queryKey: ["audit", action, actor?.id],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) =>
      (
        await api.audit({
          before: pageParam,
          action: action || undefined,
          actorId: actor?.id,
          limit: PAGE,
        })
      ).items,
    getNextPageParam: (last) =>
      last.length === PAGE ? last.at(-1)!.id : undefined,
  });
  const rows: AuditOut[] = q.data?.pages.flat() ?? [];

  return (
    <>
      <PageHeader tour="audit" title="Audit log" sub="Every admin action, newest first." />
      <div className="mb-4 flex flex-wrap items-end gap-4">
        <div className="w-64">
          <Field label="Action">
            {(p) => (
              <select
                {...p}
                value={action}
                onChange={(e) => setAction(e.target.value)}
              >
                {FILTERS.map((f) => (
                  <option key={f.value} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
        {actor ? (
          <p className="flex items-center gap-2 text-caption text-ink">
            Only {actor.name}
            <Button size="sm" variant="ghost" onClick={() => setActor(null)}>
              Show every admin
            </Button>
          </p>
        ) : null}
      </div>
      {q.isPending ? (
        <Spinner label="Loading…" />
      ) : q.isError ? (
        <ErrorBox error={q.error} onRetry={() => void q.refetch()} />
      ) : rows.length === 0 ? (
        <Empty>No matching actions.</Empty>
      ) : (
        <>
          <Table
            caption="Audit log"
            head={["When", "Who", "What", "Record", "Details"]}
          >
            {rows.map((r) => (
              <tr key={r.id}>
                <td className={`${td} whitespace-nowrap`}>{when(r.at)}</td>
                <td className={td}>
                  <button
                    type="button"
                    aria-label={`Only ${r.actor?.name ?? r.actor?.email ?? "this admin"}`}
                    title="Show only this admin's actions"
                    onClick={() =>
                      setActor({
                        id: r.actorId,
                        name: r.actor?.name ?? r.actor?.email ?? "this admin",
                      })
                    }
                    className={`text-left font-semibold text-ink hover:text-primary hover:underline ${focusRing}`}
                  >
                    {r.actor?.name ?? r.actor?.email ?? "Unknown admin"}
                  </button>
                  {r.actor?.name ? (
                    <span className="block text-caption text-muted">
                      {r.actor.email}
                    </span>
                  ) : null}
                </td>
                <td className={td}>{ACTION[r.action] ?? r.action}</td>
                <td className={`${td} font-mono text-caption text-muted`}>
                  {r.targetType} {r.targetId}
                </td>
                <td className={`${td} text-caption`}>
                  {detailText(r.details) || "—"}
                </td>
              </tr>
            ))}
          </Table>
          {q.hasNextPage ? (
            <div className="mt-4 flex justify-center">
              <Button
                variant="secondary"
                loading={q.isFetchingNextPage}
                onClick={() => void q.fetchNextPage()}
              >
                Older
              </Button>
            </div>
          ) : null}
        </>
      )}
    </>
  );
}
