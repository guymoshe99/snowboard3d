import { useEffect, useState } from "react";
import { SnowGame } from "@/components/game/SnowGame";

const OPTIONS = [
  { href: "./3d/course.html", emoji: "🎓", title: "הקורס הראשון", text: "6 שיעורים ליום הראשון בשלג. מדריך בקול שרואה את הרגליים, מחליט מתי ממשיכים ומתי חוזרים, עם קול של שלג." },
  { href: "./3d/camera.html", emoji: "📷", title: "גלישה עם מצלמה", text: "בלי קרש ובלי חיישנים: המצלמה עוקבת אחרי הרגליים והגוף, והקרש על המסך זז איתכם." },
  { href: "./3d/?mode=coach", emoji: "🏂", title: "שיעור עם מדריך", text: "מתחילים מהבסיס: עמידה, איזון, קצה עקב, קצה בהונות ועלה נושר. עם קול של מדריך." },
  { href: "./3d/", emoji: "🏔️", title: "גלישה בקולרסקי", text: "המסלול האמיתי בבנסקו בתלת־ממד. שולטים בהטיית הטלפון או על הקרש." },
  { href: "#video", emoji: "🎬", title: "משחק וידאו", text: "גלישה בקליפים מציאותיים. מטים את הטלפון כדי לשמור על איזון." },
];

export function Home() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const on = () => setHash(location.hash);
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  if (hash === "#video") return <SnowGame />;
  return (
    <main dir="rtl" className="min-h-dvh bg-gradient-to-b from-sky-900 via-sky-700 to-slate-100 px-5 py-10 text-white">
      <div className="mx-auto max-w-md">
        <h1 className="text-4xl font-black">קולרסקי, בנסקו</h1>
        <p className="mt-2 text-lg opacity-90">מתאמנים בבית לפני החופשה. מה עושים היום?</p>
        <div className="mt-8 flex flex-col gap-4">
          {OPTIONS.map((o) => (
            <a key={o.href} href={o.href} className="rounded-2xl bg-white/15 p-5 backdrop-blur-md ring-1 ring-white/30 transition active:scale-[.98] hover:bg-white/25">
              <div className="flex items-center gap-3">
                <span className="text-4xl">{o.emoji}</span>
                <span className="text-2xl font-extrabold">{o.title}</span>
              </div>
              <p className="mt-2 text-base opacity-90">{o.text}</p>
            </a>
          ))}
        </div>
        <p className="mt-8 text-sm text-slate-700">לחיישן של הטלפון: מניחים את הטלפון על הקרש, לאורכו.</p>
      </div>
    </main>
  );
}
