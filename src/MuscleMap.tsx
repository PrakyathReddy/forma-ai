import { useId } from "react";

// Each shape shows the primary target of the logged exercise, never EMG data.
const muscles = [
  "quads",
  "glutes",
  "chest",
  "shoulders",
  "back",
  "biceps",
  "triceps",
  "calves",
  "core",
] as const;
export type Region = (typeof muscles)[number];
type Distribution = Partial<Record<Region, number>>;
const swatches = [...muscles, "rest", "shade"] as const;
type Layer = readonly [(typeof swatches)[number], string];

// Draw one side of each figure, mirrored from the midline. The forearms,
// hamstrings and other untargeted areas intentionally stay neutral.
const outline = `
  M0 28 L7.7 24 Q7.1 33 10 35 L24 40 Q39 39 41.7 54
  C43.1 63 41 66 44.5 76 Q46 81 46 86
  C52 94 51 104 55.8 119 L58 125
  Q62 129 62 133 L63 139 Q62.5 140.6 61 138 L59.5 134
  L60.6 142 L59.5 150 Q57.8 151 57.7 148 L57.7 142
  L56.7 151 Q55 152 54.8 149 L54.7 142 L53.5 149
  Q51.7 149.4 52 147 L52.1 140 L50.7 145 Q49 145.1 49.5 142
  L50 133 L50.4 127 L48.5 119 C44 109 37 103 35.4 91
  C30 84 30 76 27 69 L25.6 76 C24 82 19.7 90 20.4 98
  Q20 105 22.1 113 C26.5 127 27.5 141 25 154
  Q24 164 21.6 172 C20 178 22.7 181 21.3 187
  Q20.1 192 22.5 201 C25.6 213 19.6 231 20.6 241
  L21.6 249 Q24 255.6 29 260 Q30.6 263 27 264 L15.8 264
  Q10.7 263.5 11.4 259 L12.6 251 Q11 247 12.2 242
  Q12.5 234 8.2 220 C4.4 211 4 205 6 195 L6.2 185
  C5.9 179 4.5 176 5.2 171 C1.5 161 2.5 145 0 139 Z`;

const arms: Layer[] = [
  [
    "rest",
    `M36 90 Q40 91 44 85 C50 92 49 105 54.3 119
    C49 111 45.8 98 36 90 Z`,
  ],
  ["shade", "M36 92 Q41 96 49.5 117 Q39 106 36 92 Z"],
  ["rest", "M46 90 Q52 100 55.5 120 Q50 115 46 90 Z"],
];

const front: Layer[] = [
  ["rest", "M7.3 29 L9 36 L21 40 L4 42 Z"],
  ["shade", "M29 65 Q35 53 41.5 61 L44.8 81 Q41 70 29 65 Z"],
  [
    "shoulders",
    `M16 42 C26 39 38 41 40.8 54 L41.6 65
    Q38 60 31 59 C25 58 24 45 16 42 Z`,
  ],
  [
    "chest",
    `M.75 46 Q10.3 41.5 17.6 44 Q23.4 46 28.3 60
    Q25.7 59.2 22 63.5 Q16 69 3.8 67.1
    Q.6 66 .6 61 Z`,
  ],
  [
    "biceps",
    `M30 60 C37 60 42.7 65 43 78 Q43.5 83 41 87
    Q34 84 31.8 76 Q29 68 30 60 Z`,
  ],
  ["rest", "M28 63 Q29 78 37 87 Q29 82 28 63 Z"],
  [
    "rest",
    `M26.3 62 Q25.8 79 19.3 85 L19 80 L15.5 79 L20 76 L16 75
    L21.6 70.5 L18.4 69.5 Z`,
  ],
  [
    "core",
    `M1 69 Q9 69 14 71.5 Q14 75 11.9 78 L.8 76.7 Z
    M.8 78 L11.4 79.4 L10.6 88.6 L.8 87.8 Z
    M.8 89 L10.1 90.1 L9.5 99.4 L.8 99.8 Z
    M.8 101 L9.1 101 Q8.2 115 3 124 L.8 124 Z`,
  ],
  [
    "core",
    `M14.6 77 Q17.1 85 21.4 83 C17.8 96 20 103 19.7 107
    Q16 111 8.1 118 C13.1 102 10.4 91 14.6 77 Z`,
  ],
  ["shade", "M.5 126 L4.3 126 L18 111 Q8 129 .5 137 Z"],
  ["rest", `M2 137 L17.2 114 Q10.5 139 4.2 157 Z`],
  [
    "quads",
    `M20 113 C26.8 133 27.8 154 19.9 172
    L17.8 174 C23 153 22 140 20 113 Z`,
  ],
  [
    "quads",
    `M18.6 117 Q24.9 148 13.9 170
    C7.8 157 11 138 18.6 117 Z`,
  ],
  [
    "quads",
    `M8.9 144 Q9 163 13.4 173 L10.3 178
    C3.1 176 4.6 157 8.9 144 Z`,
  ],
  ["rest", "M9 180 Q14 176 19 179 Q19 187 14 191 Q9 190 9 180 Z"],
  [
    "rest",
    `M17 192 C21.4 187 23.6 202 22 214 Q19 231 18.2 241 Z
    M7.4 194 L11.4 198 L12.8 231 Q3.3 210 7.4 194 Z`,
  ],
  ["shade", "M12.2 194 L15.8 193 L16 249 Z"],
  ["rest", "M15.5 248 L19.6 247 Q20.8 255 27.8 261 L14 261 Z"],
];

const rear: Layer[] = [
  [
    "back",
    `M1 29 L7.1 27 Q6.5 35 12.5 37 L27.8 42 L10 50
    L.7 71 Z`,
  ],
  [
    "shoulders",
    `M14.6 49 Q23 39 32 42 Q42.5 46 41 63
    Q38.4 58 32.1 57 C25.3 57 23.8 51 14.6 49 Z`,
  ],
  [
    "triceps",
    `M30.1 58 Q43 55 44.2 82 L41.7 86
    Q41 78 37.6 72 L35.2 85 Q29.1 74 30.1 58 Z`,
  ],
  [
    "back",
    `M10 51 C17.2 49 23.6 56.8 28 58 L25 70
    C21.4 64.6 13.1 66.1 6 62 Z`,
  ],
  [
    "back",
    `M5 63.4 Q14 66 18 67 Q28 69 24.2 79
    C20.1 93.2 12.7 94 3.4 106 L1 75 Z`,
  ],
  ["rest", "M20 90 L19.2 106 L7.1 111 Q9.1 101 20 90 Z"],
  ["shade", "M.8 80 L4 104 L.8 117 Z"],
  ["glutes", "M7 113 L20.6 107 L23.5 124 Q18 116 7 117 Z"],
  [
    "glutes",
    `M.8 122 Q7 115 17 120 Q25 122 23 138
    C20.7 145 9 143 1.2 139 Z`,
  ],
  [
    "rest",
    `M23.8 137 Q26.8 150 20.1 173 L19.2 184
    L12.3 157 L11 144 Q22.3 145 23.8 137 Z`,
  ],
  [
    "rest",
    `M1.8 141 L9.4 144 C15.1 154 9.2 166 7 179
    Q3.7 152 1.8 141 Z`,
  ],
  ["shade", "M11.6 161 L17.6 181 L11 185 L8.3 180 Z"],
  [
    "calves",
    `M12.4 187 Q15 203 13.5 214 Q11.6 223 7.6 214
    Q3 199 12.4 187 Z`,
  ],
  [
    "calves",
    `M14.4 188 C17 183 21.6 191 22.3 203
    Q22 216 15.5 220 Q16.7 204 14.4 188 Z`,
  ],
  ["rest", `M10 219 L15 224 L21.5 215 L16.7 244 L15.2 249 Z`],
  ["rest", "M13.6 249 L18.7 248 L21.7 258 L21.2 262 L13.2 262 Z"],
];

function palette(value: number, max: number) {
  if (!(value > 0)) return ["#87918e", "#586360"];
  const hue = Math.round(174 - 99 * (value / max) ** 1.4);
  return [`hsl(${hue} 92% 80%)`, `hsl(${hue} 85% 57%)`];
}

export function MuscleMap({ values }: { values: Distribution }) {
  const id = useId();
  const max = Math.max(0, ...muscles.map((name) => values[name] ?? 0));
  const paint = (name: string) => `url(#${id}-${name})`;
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 296 270"
      style={{ display: "block", width: "100%", height: "auto" }}
    >
      <defs>
        {swatches.map((name) => {
          const [light, dark] =
            name === "shade"
              ? ["#626c69", "#434c4a"]
              : palette(name === "rest" ? 0 : (values[name] ?? 0), max);
          return (
            <linearGradient
              key={name}
              id={`${id}-${name}`}
              x1="0"
              x2="1"
              y1="0"
              y2=".6"
            >
              <stop stopColor={light} />
              <stop offset="1" stopColor={dark} />
            </linearGradient>
          );
        })}
      </defs>
      {[front, rear].map((surface, index) => (
        <g key={index} transform={`translate(${74 + index * 148}, 1)`}>
          <g id={`${id}-side${index}`}>
            <path fill={paint("shade")} d={outline} />
            <g stroke="#1c2524" strokeWidth=".86" strokeLinejoin="round">
              {[...arms, ...surface].map(([region, shape], n) => (
                <path key={n} fill={paint(region)} d={shape} />
              ))}
            </g>
          </g>
          <use href={`#${id}-side${index}`} transform="scale(-1 1)" />
          <path
            fill={paint("rest")}
            d={`M-11 15 C-12 6 -8 2 0 2 S12 6 11 15 Q14 13 12.1 20
              L10.1 21 Q9.6 29 0 ${index ? 29 : 33} Q-9.6 29 -10.1 21
              L-12.1 20 Q-14 13 -11 15 Z`}
          />
        </g>
      ))}
    </svg>
  );
}
