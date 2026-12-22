import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AdminStatsResponse } from '../../lib/api/types.ts';
import { formatUsd } from '../../lib/format.ts';

export function RevenueChart({ data }: { data: AdminStatsResponse['revenueByHotel'] }) {
  const chartData = data.map((row) => ({
    name: row.hotelName,
    revenue: Math.round(row.revenueCents / 100),
    bookings: row.bookingsCount,
  }));

  return (
    <div className="border border-[#1A1815]/10 bg-white/70 p-6">
      <div className="mb-6 flex items-baseline justify-between gap-4">
        <h2 className="font-serif text-2xl text-[#1A1815]">Confirmed revenue by sanctuary</h2>
        <span className="text-xs text-[#5C564D]">USD</span>
      </div>
      {chartData.length === 0 ? (
        <p className="py-16 text-center text-sm text-[#5C564D]">No revenue data available yet.</p>
      ) : (
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 8, right: 16, left: 8, bottom: 24 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1A181518" vertical={false} />
              <XAxis
                dataKey="name"
                tick={{ fill: '#5C564D', fontSize: 11 }}
                axisLine={{ stroke: '#1A181520' }}
                tickLine={false}
                interval={0}
                angle={-15}
                textAnchor="end"
                height={52}
              />
              <YAxis
                tick={{ fill: '#5C564D', fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v: number) => `$${v.toLocaleString()}`}
              />
              <Tooltip
                formatter={(value: unknown) => [formatUsd(Number(value) * 100), 'Revenue']}
                contentStyle={{
                  backgroundColor: '#F8F6F2',
                  borderColor: '#1A181525',
                  fontSize: '12px',
                }}
              />
              <Bar dataKey="revenue" fill="#8C6D14" maxBarSize={56} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
