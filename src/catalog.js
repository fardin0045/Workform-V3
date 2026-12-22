// Prices in BDT. Day prices are totals for consecutive calendar days.
export const rooms = {
  desk: {
    name: 'Shared desk',
    label: 'Shared desks',
    units: Array.from(
      { length: 12 },
      (_, i) => 'D' + String(i + 1).padStart(2, '0'),
    ),
    capacity: 1,
    rates: { 1: 650, 3: 1800, 7: 3750, 30: 10500 },
    description:
      'A dedicated spot in the open workspace, with power and an ergonomic chair.',
  },
  office: {
    name: 'Private office',
    units: ['O01'],
    capacity: 4,
    rates: { 1: 3200, 3: 9000, 7: 18900, 30: 58000 },
    description:
      'A glass-enclosed office with four workstations. The whole room is yours.',
  },
  meeting: {
    name: 'Meeting room',
    units: ['M01'],
    capacity: 10,
    hourly: 1200,
    description:
      'A ten-seat boardroom with a presentation screen and whiteboard.',
  },
  pod: {
    name: 'Focus pod',
    label: 'Focus pods',
    units: ['P01', 'P02'],
    capacity: 1,
    hourly: 300,
    description: 'A quiet booth for solo work, calls or a video interview.',
  },
  lounge: {
    name: 'Lounge',
    description:
      'Take a break or catch up with a colleague. Soft seating is shared with other guests.',
  },
  cafe: {
    name: 'Café',
    description:
      'Enjoy coffee, tea and filtered water at the counter. Bar seating is first come, first served.',
  },
}
export const open = 8,
  close = 20
export const pad = (n) => String(n).padStart(2, '0')
export const money = (n) => '৳' + n.toLocaleString('en-US')
export const time = (h) => (h % 12 || 12) + (h < 12 ? ' AM' : ' PM')
export const day = (date, n = 0) =>
  new Date(Date.parse(date + 'T00:00:00Z') + 86400000 * n)
    .toISOString()
    .slice(0, 10)
export const now = () => new Date(Date.now() + 6 * 3600000).toISOString() // Dhaka UTC+6
export const dateLabel = (d) =>
  new Date(d + 'T00:00Z').toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
export const when = (b) =>
  dateLabel(b.date) +
  (rooms[b.kind].hourly
    ? ' · ' + time(b.hour) + ' – ' + time(b.hour + b.duration)
    : b.duration > 1
      ? ' – ' + dateLabel(day(b.date, b.duration - 1))
      : ' · Day pass')
export const price = (kind, duration) =>
  rooms[kind].hourly
    ? rooms[kind].hourly * duration
    : rooms[kind].rates[duration]
