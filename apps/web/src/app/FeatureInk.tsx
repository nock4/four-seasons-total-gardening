/** Top views in a 100-unit square, centred on the placement handle. */
export function featureInk(id: string, c: string) {
  const disk = <circle r={48} />;
  const frame = <path d="M-49 -48L49 -49 48 49 -49 48Z" />;
  const soil = '#67472e',
    water = '#81b9c6';
  switch (id) {
    case 'pond':
      return (
        <>
          <ellipse rx={49} ry={48} fill="#a49983" />
          <path d="M-40 -6C-33 -51 22 -49 38 -19S20 43 -6 40Q-46 34 -40 -6Z" />
          <path d="M-25 -7q9 -18 26 -19M9 21q11 -3 16 -11" fill="none" stroke="#c4e6df" />
        </>
      );
    case 'pergola':
    case 'garden-arch':
      return (
        <>
          <path d="M-50 -50H50V-22H-50ZM-50 22H50V50H-50Z" />
          {[-46, -40, -23, 0, 23, 40, 46].map((x) => (
            <rect key={x} x={x - 3} y={-49} width={6} height={98} />
          ))}
        </>
      );
    case 'trellis':
      return <path d="M-48 -23H48V22H-48ZM-48 -49V49M-24 -49V49M0 -49V49M24 -49V49M48 -49V49" />;
    case 'bench':
      return (
        <>
          {[-46, -15, 16].map((y) => (
            <rect key={y} x={-49} y={y} width={98} height={26} />
          ))}
        </>
      );
    case 'raised-bed':
    case 'compost-bin':
      return (
        <>
          {frame}
          <path fill={soil} d="M-42 -37H42V37H-42Z" />
          {id === 'compost-bin' && (
            <path d="M-32 -21L32 -20M-33 1H32M-33 20L34 19" stroke="#ba995c" />
          )}
        </>
      );
    case 'gravel-patio':
      return (
        <>
          {frame}
          <rect x={-48} y={-48} width={96} height={96} fill="url(#stipple)" />
        </>
      );
    case 'seat-wall':
      return (
        <>
          {frame}
          <path d="M-28 -48V48M-9 -48V48M11 -48V48M31 -48V48" />
        </>
      );
    case 'boulder-group':
      return (
        <>
          <path d="M-49 -16L-28 -47 -5 -41 6 -13 -14 19 -42 12Z" />
          <path fill="#7f7468" d="M2 -12L29 -22 46 3 34 35 11 41Z" />
          <path fill="#b5a794" d="M-32 28L-15 16 1 26 -7 47 -26 44Z" />
        </>
      );
    case 'birdhouse':
      return (
        <>
          {frame}
          <path d="M0 -47V48" />
          <circle cy={24} r={12} fill={soil} />
        </>
      );
    case 'obelisk':
      return (
        <>
          <rect x={-46} y={-46} width={92} height={92} fill="none" />
          <path d="M-46 -46L46 46M46 -46L-46 46" />
          <circle r={10} fill="#d2ab66" />
        </>
      );
    case 'sundial':
      return (
        <>
          {disk}
          <path d="M-35 0H35M0 -36V35M-26 -23L24 22M23 -26L-21 25" />
          <path d="M-5 4L13 -38 6 4Z" fill={soil} />
        </>
      );
    case 'fire-pit':
      return (
        <>
          {disk}
          <circle r={34} fill="#332d28" />
          <path d="M-17 -16L18 17M-18 16L17 -17" stroke="#d6ab73" />
        </>
      );
    case 'rain-barrel':
    case 'birdbath':
    case 'planter-pot':
    case 'path-light':
      return (
        <>
          {disk}
          <circle
            r={34}
            fill={id === 'planter-pot' ? soil : id === 'path-light' ? '#ffe6a7' : water}
          />
          {id === 'rain-barrel' && <path d="M-16 0H16M0 -16V16" stroke={c} />}
        </>
      );
    default:
      return null;
  }
}
