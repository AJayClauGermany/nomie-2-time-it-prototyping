/** How far, in what someone is used to. */
export function length(metres: number, units: 'metric' | 'imperial' = 'metric'): string {
  const n = (x: number) => String(Number(x.toPrecision(2)))
  if (units === 'metric') return metres < 1000 ? `${n(metres)} m` : `${n(metres / 1000)} km`
  const miles = metres / 1609.344
  return miles < 0.2 ? `${n(metres / 0.3048)} ft` : `${n(miles)} mi`
}
