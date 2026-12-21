import { stages, type Idea } from "./data";
import {
  Bookmark,
  Check,
  Circle,
  CircleCheck,
  Clock3,
  Minus,
  Search,
} from "lucide-react";
export { Mark } from "../shared/mark";
export function Illustration({ id }: { id: string }) {
  return (
    <svg
      className="art"
      viewBox="0 0 120 118"
      aria-hidden="true"
      fill="none"
      stroke="#26233c"
      strokeWidth="2"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <ellipse
        cx="60"
        cy="99"
        rx="40"
        ry="7"
        stroke="none"
        fill="currentColor"
        opacity=".16"
      />
      {id === "ledger" ? (
        <g transform="rotate(-13 60 60)">
          <path
            d="M31 25h56v69H31Q20 94 20 85V35Q20 25 31 25Z"
            fill="#46379c"
          />
          <path d="M30 78h57v12H30q-11-6 0-12Z" fill="#fffdf3" />
          <path d="m86 84-54 0" strokeWidth="1" />
          <path d="M20 85V29Q20 19 30 19H87V77H30q-10 0-10 8Z" fill="#9381f8" />
          <path d="M32 20v56M42 84v17l6-5 6 5V84" fill="#fcb068" />
          <rect x="44" y="32" width="31" height="17" rx="2" fill="#fffdf3" />
          <path d="M50 38h19m-19 5h11" />
          <g transform="rotate(26 83 70)">
            <ellipse cx="84" cy="73" rx="17" ry="19" fill="#ef9845" />
            <ellipse cx="88" cy="73" rx="16" ry="19" fill="#ffdb7b" />
            <path d="M91 64q-10-2-9 5t8 4q6 7-5 8M88 61v24" />
          </g>
        </g>
      ) : id === "logs" ? (
        <g transform="rotate(9 60 60)">
          <rect x="15" y="26" width="84" height="65" rx="8" fill="#1e6e5f" />
          <rect x="20" y="21" width="84" height="65" rx="7" fill="#f7fffa" />
          <path d="M21 36h82v43q0 6-7 6H28q-7 0-7-6Z" fill="#99e0cc" />
          <path d="m32 51 9 7-9 7m13 1h13" strokeWidth="3" />
          <path d="M29 29h1m6 0h1m6 0h1" strokeWidth="3" />
          <path d="m81 51 20 9v14q0 12-20 24-19-9-19-24V60Z" fill="#fffde8" />
          <path d="m73 73 6 7 11-13" stroke="#217658" strokeWidth="4" />
        </g>
      ) : (
        <g transform="rotate(14 60 61)">
          <path d="M55 15h10v20H55ZM80 38l9-10 9 8-7 10" fill="#ffd7a8" />
          <rect x="48" y="9" width="24" height="12" rx="3" fill="#fc9057" />
          <circle cx="56" cy="65" r="37" fill="#d55c35" />
          <circle cx="61" cy="62" r="37" fill="#ffab70" />
          <circle cx="61" cy="62" r="29" fill="#fff9ee" />
          <path
            d="M61 36a26 26 0 0 1 24 35L61 62Z"
            stroke="none"
            fill="#ffcb8d"
          />
          <path
            d="M61 37v4m25 21h-4M61 87v-4M36 62h4M61 62l13-16"
            strokeWidth="3"
          />
          <circle cx="61" cy="62" r="4" fill="#27233c" />
        </g>
      )}
      <path d="m13 28-4-6m0 14-7-1m97 47 7 4M98 17v12m-6-6h12" />
    </svg>
  );
}
export function Mock({ index }: { index: number }) {
  return (
    <div className={"mock " + (index % 2 ? "paper" : "")}>
      <div>
        <i /> <i /> <i /> <span>log scrubber</span>
      </div>
      {index % 2 ? (
        <>
          <b>3 fields redacted</b>
          <div>✓ Email　 ✓ IP　 ✓ Token</div>
          <hr />
          Ready to share
        </>
      ) : (
        <>
          <b>$ scrub access.json</b>
          <div>user　 ██████</div>
          <div>token　████████</div>
          <strong>✓ 2 fields protected</strong>
        </>
      )}
    </div>
  );
}

export function Status({ i }: { i: Idea }) {
  const Icon = [Circle, Search, Bookmark, Check, CircleCheck, Clock3, Minus][
    stages.indexOf(i.status)
  ];
  return (
    <span className={"stage " + i.status}>
      <Icon />
      {i.status}
    </span>
  );
}
