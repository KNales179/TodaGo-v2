// The dashboard (spec §15): what needs action first, then today, then right now. Refreshes every 30 s.
import { Link } from 'react-router'
import { useStats } from '../app/Shell.tsx'
import { Card, focusRing, PageHeader, QueryView } from '../components/ui.tsx'
import { peso } from '../lib/format.ts'

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-bg p-4">
      <p className="text-caption text-muted">{label}</p>
      <p className="mt-1 font-display text-heading font-extrabold text-ink">{value}</p>
    </div>
  )
}

export function Dashboard() {
  const q = useStats()
  return (
    <>
      <PageHeader title="Dashboard" sub="Lucena, today" />
      <QueryView q={q}>
        {(s) => {
          const queues = [
            { n: s.needsAction.driverReviews, text: plural(s.needsAction.driverReviews, 'driver verification', 'driver verifications'), to: '/verifications?tab=drivers' },
            { n: s.needsAction.discountReviews, text: plural(s.needsAction.discountReviews, 'discount ID', 'discount IDs'), to: '/verifications?tab=discounts' },
            { n: s.needsAction.openReports, text: plural(s.needsAction.openReports, 'open report', 'open reports'), to: '/reports' },
            { n: s.needsAction.pendingAppeals, text: plural(s.needsAction.pendingAppeals, 'appeal', 'appeals'), to: '/appeals' },
          ].filter((x) => x.n > 0)
          return (
            <div className="flex flex-col gap-6">
              <Card title="Needs action" tour="queues">
                {queues.length ? (
                  <ul className="grid gap-3 sm:grid-cols-2">
                    {queues.map((x) => (
                      <li key={x.to}>
                        <Link
                          to={x.to}
                          className={`flex items-center justify-between rounded-lg border border-line bg-bg p-4 text-body font-semibold text-ink hover:border-primary ${focusRing}`}
                        >
                          <span>{x.text}</span>
                          <span aria-hidden className="text-primary">
                            Review →
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-body text-muted">Nothing waiting. Nice.</p>
                )}
              </Card>
              <Card title="Today">
                <div className="grid gap-3 sm:grid-cols-4">
                  <Stat label="Rides" value={String(s.today.rides)} />
                  <Stat label="Completed" value={String(s.today.completed)} />
                  <Stat label="Cancelled" value={String(s.today.cancelled)} />
                  <Stat label="Fares collected" value={peso(s.today.fareTotal)} />
                </div>
              </Card>
              <Card title="Right now">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Stat label="Drivers online" value={String(s.now.driversOnline)} />
                  <Stat label="Active rides" value={String(s.now.activeRides)} />
                </div>
                <Link to="/live" className={`mt-3 inline-block text-caption font-semibold text-primary ${focusRing}`}>
                  Open the live map
                </Link>
              </Card>
            </div>
          )
        }}
      </QueryView>
    </>
  )
}
