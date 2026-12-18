export interface CompassStarLogoProps {
  size?: number;
  className?: string;
  animateRays?: boolean;
  variant?: "filled" | "outline";
  strokeWidth?: number;
}

interface RayConfig {
  id: string;
  angleDeg: number;
  lightFill: string;
  darkFacetFill: string;
  lightClass?: string;
  darkFacetClass?: string;
}

const RAYS: RayConfig[] = [
  // Top (-90°): Calendar / Schedule — Burnt Orange
  { id: "calendar",  angleDeg: -90, lightFill: "#FF5722", darkFacetFill: "#D84315" },
  // Top-Right (-18°): Dumbbell / Fitness — Coastal Teal
  { id: "fitness",   angleDeg: -18, lightFill: "#76ABAE", darkFacetFill: "#56888B" },
  // Bottom-Right (54°): Apple / Nutrition — Deep Slate (Light) / Slate-Blue (Dark)
  {
    id: "nutrition",
    angleDeg: 54,
    lightFill: "#303841",
    darkFacetFill: "#1E252B",
    lightClass: "fill-[#303841] stroke-[#303841] dark:fill-[#4D6D82] dark:stroke-[#4D6D82]",
    darkFacetClass: "fill-[#1E252B] stroke-[#1E252B] dark:fill-[#385263] dark:stroke-[#385263]",
  },
  // Bottom-Left (126°): Target / Goals — Golden Ochre
  { id: "goals",     angleDeg: 126, lightFill: "#D99B43", darkFacetFill: "#B87D28" },
  // Top-Left (198°): Wallet / Budget — Muted Slate-Plum
  { id: "budget",    angleDeg: 198, lightFill: "#7B6D8D", darkFacetFill: "#5E516E" },
];

const CX = 50;
const CY = 50;
// Balanced classic 5-point star silhouette (valley/outer ratio ≈ 0.456)
const OUTER_R = 46;
const INNER_R = 21;
// Hollow negative-space star cutout in the center
const CUTOUT_OUTER_R = 13.5;
const CUTOUT_INNER_R = 6.2;

function polarPoint(angleDeg: number, radius: number): string {
  const rad = (angleDeg * Math.PI) / 180;
  const x = (CX + radius * Math.cos(rad)).toFixed(2);
  const y = (CY + radius * Math.sin(rad)).toFixed(2);
  return `${x},${y}`;
}

const OUTLINE_POINTS = RAYS.flatMap(ray => [
  polarPoint(ray.angleDeg, OUTER_R),
  polarPoint(ray.angleDeg + 36, INNER_R),
]).join(" ");

export function CompassStarLogo({
  size = 32,
  className = "",
  animateRays = false,
  variant = "filled",
  strokeWidth = 1.8,
}: CompassStarLogoProps) {
  if (variant === "outline") {
    // Scale stroke from 24x24 Lucide space into 100x100 viewBox for matching weight
    const scaledStroke = Number(((strokeWidth * 100) / 24).toFixed(2));
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 100 100"
        fill="none"
        stroke="currentColor"
        strokeWidth={scaledStroke}
        strokeLinecap="round"
        strokeLinejoin="round"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className={`shrink-0 ${className}`.trim()}
      >
        <polygon points={OUTLINE_POINTS} />
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="One Stop Planner Compass Star logo"
      className={className}
    >
      {RAYS.map((ray, idx) => {
        const tip = polarPoint(ray.angleDeg, OUTER_R);
        const leftValley = polarPoint(ray.angleDeg - 36, INNER_R);
        const rightValley = polarPoint(ray.angleDeg + 36, INNER_R);

        const cutoutTip = polarPoint(ray.angleDeg, CUTOUT_OUTER_R);
        const cutoutLeftValley = polarPoint(ray.angleDeg - 36, CUTOUT_INNER_R);
        const cutoutRightValley = polarPoint(ray.angleDeg + 36, CUTOUT_INNER_R);

        return (
          <g
            key={ray.id}
            style={
              animateRays
                ? {
                    transformOrigin: "50px 50px",
                    animation: `compassRayExpand 840ms cubic-bezier(0.22, 1, 0.36, 1) ${idx * 40}ms both`,
                  }
                : undefined
            }
          >
            {/* Outer lighter chevron facet */}
            <polygon
              points={`${cutoutLeftValley} ${leftValley} ${tip} ${cutoutTip}`}
              fill={ray.lightClass ? undefined : ray.lightFill}
              stroke={ray.lightClass ? undefined : ray.lightFill}
              strokeWidth={1.4}
              strokeLinejoin="round"
              className={ray.lightClass}
            />
            {/* Inner shaded chevron facet */}
            <polygon
              points={`${cutoutTip} ${tip} ${rightValley} ${cutoutRightValley}`}
              fill={ray.darkFacetClass ? undefined : ray.darkFacetFill}
              stroke={ray.darkFacetClass ? undefined : ray.darkFacetFill}
              strokeWidth={1.4}
              strokeLinejoin="round"
              className={ray.darkFacetClass}
            />
          </g>
        );
      })}
    </svg>
  );
}

export function CompassStarOutlineIcon(props: Omit<CompassStarLogoProps, "variant" | "animateRays">) {
  return <CompassStarLogo variant="outline" {...props} />;
}
